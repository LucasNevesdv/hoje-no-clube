SET LOCAL lock_timeout = '5s';

-- AI revenue details are immutable and may only be inserted in the same XID
-- that created their group. Track those inserts on the group row so the
-- statement guard and deferred commit validator do not repeatedly aggregate
-- thousands of just-written detail rows. Historical groups retain NULL and
-- continue to use the existing detail-table fallback in the commit validator.
ALTER TABLE save_finance_ai_revenue_groups
  ADD COLUMN inserted_detail_count bigint,
  ADD COLUMN inserted_detail_amount_cents numeric,
  ADD CONSTRAINT ai_revenue_group_inserted_details_pair_check CHECK (
    (inserted_detail_count IS NULL AND inserted_detail_amount_cents IS NULL) OR
    (inserted_detail_count IS NOT NULL AND inserted_detail_amount_cents IS NOT NULL AND
     inserted_detail_count >= 0 AND inserted_detail_count <= expected_count AND
     inserted_detail_amount_cents >= 0 AND inserted_detail_amount_cents <= expected_amount_cents)
  );

-- Group identity and expected amounts remain immutable. The only permitted
-- update is a monotone, bounded advance of these derived counters from the
-- statement-level detail guard; the application role still has no UPDATE grant.
CREATE OR REPLACE FUNCTION protect_ai_revenue_record() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF (NEW.account_id,NEW.save_id,NEW.group_obligation_id,NEW.source_sha256,NEW.club_id,
        NEW.competence,NEW.due_date,NEW.expected_count,NEW.expected_amount_cents,NEW.created_xid,NEW.control_epoch)
       IS DISTINCT FROM
       (OLD.account_id,OLD.save_id,OLD.group_obligation_id,OLD.source_sha256,OLD.club_id,
        OLD.competence,OLD.due_date,OLD.expected_count,OLD.expected_amount_cents,OLD.created_xid,OLD.control_epoch)
       OR OLD.inserted_detail_count IS NULL OR OLD.inserted_detail_amount_cents IS NULL
       OR NEW.inserted_detail_count IS NULL OR NEW.inserted_detail_amount_cents IS NULL
       OR NEW.inserted_detail_count <= OLD.inserted_detail_count
       OR NEW.inserted_detail_amount_cents <= OLD.inserted_detail_amount_cents
       OR NEW.inserted_detail_count > NEW.expected_count
       OR NEW.inserted_detail_amount_cents > NEW.expected_amount_cents THEN
      RAISE EXCEPTION 'AI revenue audit rows are immutable' USING ERRCODE='55000';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
    RAISE EXCEPTION 'AI revenue audit rows are retained for audit' USING ERRCODE='55000';
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION stamp_ai_revenue_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE controlled_club text; DECLARE epoch_value bigint;
BEGIN
  SELECT s.current_club_id,s.control_epoch INTO controlled_club,epoch_value FROM saves s
   WHERE s.account_id=NEW.account_id AND s.id=NEW.save_id FOR UPDATE;
  IF controlled_club IS NULL OR controlled_club=NEW.club_id THEN
    RAISE EXCEPTION 'AI revenue group must belong to a non-controlled club' USING ERRCODE='23514';
  END IF;
  NEW.control_epoch := epoch_value;
  NEW.created_xid := pg_current_xact_id();
  NEW.inserted_detail_count := 0;
  NEW.inserted_detail_amount_cents := 0;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION check_ai_revenue_detail_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
DECLARE expected_group_count bigint;
DECLARE updated_group_count bigint;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI revenue save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM changed_rows d
    LEFT JOIN LATERAL (
      SELECT g.group_obligation_id,g.created_xid,g.club_id,g.due_date
      FROM save_finance_ai_revenue_groups g
      WHERE g.group_obligation_id=d.group_obligation_id
        AND g.account_id=d.account_id AND g.save_id=d.save_id
      LIMIT 1
    ) g ON true
    WHERE g.group_obligation_id IS NULL OR g.created_xid<>pg_current_xact_id()
      OR g.club_id IS DISTINCT FROM d.club_id OR g.due_date IS DISTINCT FROM d.due_date
  ) THEN
    RAISE EXCEPTION 'AI revenue detail does not belong to a group created in this transaction'
      USING ERRCODE='23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM changed_rows d JOIN save_finance_obligations o
      ON o.account_id=d.account_id AND o.save_id=d.save_id
     AND o.source_type=d.source_type AND o.source_id=d.source_id
     AND o.installment_number=d.installment_number
  ) THEN
    RAISE EXCEPTION 'AI revenue origin already exists as an individual obligation' USING ERRCODE='23505';
  END IF;

  WITH added AS MATERIALIZED (
    SELECT account_id,save_id,group_obligation_id,count(*)::bigint AS added_count,
      sum(amount_cents)::numeric AS added_amount_cents
    FROM changed_rows GROUP BY account_id,save_id,group_obligation_id
  ), updated AS (
    UPDATE save_finance_ai_revenue_groups g
    SET inserted_detail_count=g.inserted_detail_count+a.added_count,
        inserted_detail_amount_cents=g.inserted_detail_amount_cents+a.added_amount_cents
    FROM added a
    WHERE g.account_id=a.account_id AND g.save_id=a.save_id
      AND g.group_obligation_id=a.group_obligation_id
      AND g.inserted_detail_count IS NOT NULL AND g.inserted_detail_amount_cents IS NOT NULL
      AND g.inserted_detail_count+a.added_count <= g.expected_count
      AND g.inserted_detail_amount_cents+a.added_amount_cents <= g.expected_amount_cents::numeric
    RETURNING g.account_id,g.save_id,g.group_obligation_id
  )
  SELECT (SELECT count(*) FROM added),(SELECT count(*) FROM updated)
    INTO expected_group_count,updated_group_count;
  IF updated_group_count IS DISTINCT FROM expected_group_count THEN
    RAISE EXCEPTION 'AI revenue detail count or amount exceeds its group'
      USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION stamp_ai_revenue_group(),check_ai_revenue_detail_insert() FROM PUBLIC,futebas_app;

CREATE OR REPLACE FUNCTION validate_ai_group_batch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp
SET plan_cache_mode=force_custom_plan AS $$
DECLARE bad_kind text;
DECLARE bad_key uuid;
BEGIN
  WITH queued AS MATERIALIZED (
    SELECT kind,account_id,save_id,group_obligation_id
      FROM ai_group_validation_queue WHERE xid=NEW.xid
  ), payroll_details AS MATERIALIZED (
    SELECT d.account_id,d.save_id,d.group_obligation_id,count(*)::int actual_count,
      sum(d.amount_cents)::numeric actual_amount
      FROM save_finance_ai_payroll_details d JOIN queued q
        ON q.kind='payroll_group' AND q.account_id=d.account_id AND q.save_id=d.save_id
        AND q.group_obligation_id=d.group_obligation_id
     GROUP BY d.account_id,d.save_id,d.group_obligation_id
  ), revenue_details AS MATERIALIZED (
    SELECT d.account_id,d.save_id,d.group_obligation_id,count(*)::int actual_count,
      sum(d.amount_cents)::numeric actual_amount
      FROM save_finance_ai_revenue_details d JOIN queued q
        ON q.kind='revenue_group' AND q.account_id=d.account_id AND q.save_id=d.save_id
        AND q.group_obligation_id=d.group_obligation_id
      JOIN save_finance_ai_revenue_groups g
        ON g.account_id=d.account_id AND g.save_id=d.save_id
        AND g.group_obligation_id=d.group_obligation_id AND g.inserted_detail_count IS NULL
     GROUP BY d.account_id,d.save_id,d.group_obligation_id
  ), payroll AS (
    SELECT q.kind,q.group_obligation_id,g.club_id,g.category,g.due_date,g.source_sha256,
      g.expected_amount_cents,g.expected_count,g.details_mode,o.obligation_id,o.source_type,o.direction,o.counterparty_type,
      h.club_id AS controlled_club_id_at_creation,
      o.club_id obligation_club,o.category obligation_category,o.due_date obligation_due_date,
      o.source_sha256 obligation_sha,o.amount_cents obligation_amount,
      coalesce(d.actual_count,0) actual_count,coalesce(d.actual_amount,0) actual_amount
      FROM queued q LEFT JOIN save_finance_ai_payroll_groups g
        ON g.account_id=q.account_id AND g.save_id=q.save_id AND g.group_obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
        AND o.obligation_id=q.group_obligation_id
      LEFT JOIN save_controlled_club_history h ON h.account_id=q.account_id AND h.save_id=q.save_id AND h.epoch=g.control_epoch
      LEFT JOIN payroll_details d ON d.account_id=q.account_id AND d.save_id=q.save_id
        AND d.group_obligation_id=q.group_obligation_id
     WHERE q.kind='payroll_group'
  ), payroll_errors AS (
    SELECT 'payroll'::text kind,group_obligation_id key FROM payroll
     WHERE source_type IS DISTINCT FROM 'salary.ai-payroll-group' OR
       obligation_id IS NULL OR direction IS DISTINCT FROM 'payable'
       OR counterparty_type IS DISTINCT FROM 'organization' OR obligation_club IS DISTINCT FROM club_id
       OR obligation_category IS DISTINCT FROM category OR obligation_due_date IS DISTINCT FROM due_date
       OR obligation_sha IS DISTINCT FROM source_sha256 OR obligation_amount IS DISTINCT FROM expected_amount_cents
       OR club_id IS NOT DISTINCT FROM controlled_club_id_at_creation
       OR (details_mode='individual' AND (actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric))
       OR (details_mode='aggregate' AND actual_count<>0)
  ), revenue AS (
    SELECT q.kind,q.group_obligation_id,g.club_id,g.due_date,g.source_sha256,
      g.expected_amount_cents,g.expected_count,h.club_id AS controlled_club_id_at_creation,o.obligation_id,o.source_type,o.direction,o.counterparty_type,
      o.club_id obligation_club,o.category obligation_category,o.due_date obligation_due_date,
      o.source_sha256 obligation_sha,o.amount_cents obligation_amount,
      coalesce(g.inserted_detail_count,d.actual_count,0) actual_count,
      coalesce(g.inserted_detail_amount_cents,d.actual_amount,0) actual_amount
      FROM queued q LEFT JOIN save_finance_ai_revenue_groups g
        ON g.account_id=q.account_id AND g.save_id=q.save_id AND g.group_obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
        AND o.obligation_id=q.group_obligation_id
      LEFT JOIN save_controlled_club_history h ON h.account_id=q.account_id AND h.save_id=q.save_id AND h.epoch=g.control_epoch
      LEFT JOIN revenue_details d ON d.account_id=q.account_id AND d.save_id=q.save_id
        AND d.group_obligation_id=q.group_obligation_id
     WHERE q.kind='revenue_group'
  ), revenue_errors AS (
    SELECT 'revenue'::text kind,group_obligation_id key FROM revenue
     WHERE source_type IS DISTINCT FROM 'revenue.ai-catalog-group' OR
       obligation_id IS NULL OR direction IS DISTINCT FROM 'receivable'
       OR counterparty_type IS DISTINCT FROM 'organization' OR obligation_club IS DISTINCT FROM club_id
       OR obligation_category IS DISTINCT FROM 'receitas_ia' OR obligation_due_date IS DISTINCT FROM due_date
       OR obligation_sha IS DISTINCT FROM source_sha256 OR obligation_amount IS DISTINCT FROM expected_amount_cents
       OR club_id IS NOT DISTINCT FROM controlled_club_id_at_creation
       OR actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric
  ), missing_group_errors AS (
    SELECT 'obligation'::text kind,q.group_obligation_id key
      FROM queued q JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
        AND o.obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_ai_payroll_groups p ON p.account_id=q.account_id AND p.save_id=q.save_id
        AND p.group_obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_ai_revenue_groups r ON r.account_id=q.account_id AND r.save_id=q.save_id
        AND r.group_obligation_id=q.group_obligation_id
     WHERE q.kind='group_obligation' AND (
       (o.source_type='salary.ai-payroll-group' AND p.group_obligation_id IS NULL)
       OR (o.source_type='revenue.ai-catalog-group' AND r.group_obligation_id IS NULL)
     )
  ), errors AS (
    SELECT * FROM payroll_errors UNION ALL SELECT * FROM revenue_errors
    UNION ALL SELECT * FROM missing_group_errors
  ) SELECT kind,key INTO bad_kind,bad_key FROM errors LIMIT 1;

  IF bad_kind IS NOT NULL THEN
    RAISE EXCEPTION 'AI % group, obligation or detail rows do not reconcile',bad_kind
      USING ERRCODE='23514',DETAIL='group_obligation_id=' || bad_key::text;
  END IF;
  DELETE FROM ai_group_validation_queue WHERE xid=NEW.xid;
  DELETE FROM ai_group_validation_arm WHERE xid=NEW.xid;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION validate_ai_group_batch() FROM PUBLIC,futebas_app;
