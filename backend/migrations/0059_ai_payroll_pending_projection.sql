SET LOCAL lock_timeout = '5s';

-- A salary projection is an incomplete financial fact until its due-date
-- transaction posts the matching obligation. Existing groups are posted.
ALTER TABLE saves ADD COLUMN salary_input_epoch bigint NOT NULL DEFAULT 0
  CHECK (salary_input_epoch>=0);
ALTER TABLE save_finance_ai_payroll_groups
  ADD COLUMN posting_state text NOT NULL DEFAULT 'posted'
    CHECK (posting_state IN ('pending','posted')),
  ADD COLUMN prepared_input_epoch bigint
    CHECK (prepared_input_epoch IS NULL OR prepared_input_epoch>=0),
  ADD CONSTRAINT ai_payroll_pending_generation_check CHECK (
    posting_state<>'pending' OR (details_mode='individual' AND prepared_input_epoch IS NOT NULL)
  );
ALTER TABLE save_finance_ai_payroll_groups
  DROP CONSTRAINT save_finance_ai_payroll_group_account_id_save_id_group_obl_fkey;
ALTER TABLE save_finance_ai_payroll_groups
  ADD CONSTRAINT ai_payroll_group_save_fkey FOREIGN KEY(account_id,save_id)
  REFERENCES saves(account_id,id) ON DELETE CASCADE NOT VALID;
ALTER TABLE save_finance_ai_payroll_groups VALIDATE CONSTRAINT ai_payroll_group_save_fkey;
CREATE INDEX save_finance_ai_payroll_pending_competence_idx
  ON save_finance_ai_payroll_groups(account_id,save_id,competence,club_id)
  WHERE posting_state='pending';

-- The cursor and salary-input epoch are committed with each batch of clubs.
-- An old epoch is disposable; the world date never depends on this cache.
CREATE TABLE save_finance_ai_payroll_preparations (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  competence date NOT NULL CHECK (extract(day FROM competence)=1),
  input_epoch bigint NOT NULL CHECK (input_epoch>=0),
  control_epoch bigint NOT NULL CHECK (control_epoch>=0),
  cursor_club_id text,
  completed boolean NOT NULL DEFAULT false,
  prepared_group_count integer NOT NULL DEFAULT 0 CHECK (prepared_group_count>=0),
  prepared_detail_count integer NOT NULL DEFAULT 0 CHECK (prepared_detail_count>=0),
  PRIMARY KEY(account_id,save_id,competence),
  FOREIGN KEY(account_id,save_id) REFERENCES saves(account_id,id) ON DELETE CASCADE
);
GRANT SELECT,INSERT,UPDATE ON save_finance_ai_payroll_preparations TO futebas_app;
GRANT UPDATE(posting_state) ON save_finance_ai_payroll_groups TO futebas_app;

CREATE OR REPLACE FUNCTION stamp_ai_payroll_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE controlled_club text; DECLARE epoch_value bigint; DECLARE salary_epoch bigint;
BEGIN
  IF NEW.details_mode<>'individual' AND session_user<>'futebas_migrator' THEN
    RAISE EXCEPTION 'New AI payroll groups require individual detail' USING ERRCODE='23514';
  END IF;
  SELECT s.current_club_id,s.control_epoch,s.salary_input_epoch
    INTO controlled_club,epoch_value,salary_epoch FROM saves s
   WHERE s.account_id=NEW.account_id AND s.id=NEW.save_id FOR UPDATE;
  IF controlled_club IS NULL OR controlled_club=NEW.club_id THEN
    RAISE EXCEPTION 'AI payroll group must belong to a non-controlled club' USING ERRCODE='23514';
  END IF;
  IF NEW.posting_state='pending' AND NEW.prepared_input_epoch IS DISTINCT FROM salary_epoch THEN
    RAISE EXCEPTION 'AI payroll preparation epoch is stale' USING ERRCODE='23514';
  END IF;
  NEW.control_epoch := epoch_value;
  NEW.created_xid := pg_current_xact_id();
  NEW.inserted_detail_count := 0;
  NEW.inserted_detail_amount_cents := 0;
  RETURN NEW;
END;
$$;

-- Published records remain immutable. Pending rows may be removed by a
-- privileged preparation cleanup after their details have been removed.
CREATE OR REPLACE FUNCTION protect_ai_payroll_record() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE salary_epoch bigint; DECLARE club_epoch bigint;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF TG_TABLE_NAME='save_finance_ai_payroll_groups'
       AND (NEW.account_id,NEW.save_id,NEW.group_obligation_id,NEW.source_sha256,NEW.club_id,
         NEW.category,NEW.competence,NEW.due_date,NEW.expected_count,NEW.expected_amount_cents,
         NEW.created_xid,NEW.details_mode,NEW.control_epoch,NEW.prepared_input_epoch)
       IS NOT DISTINCT FROM
         (OLD.account_id,OLD.save_id,OLD.group_obligation_id,OLD.source_sha256,OLD.club_id,
         OLD.category,OLD.competence,OLD.due_date,OLD.expected_count,OLD.expected_amount_cents,
         OLD.created_xid,OLD.details_mode,OLD.control_epoch,OLD.prepared_input_epoch) THEN
      IF OLD.created_xid=pg_current_xact_id() AND OLD.details_mode='individual'
         AND NEW.posting_state=OLD.posting_state
         AND OLD.inserted_detail_count IS NOT NULL AND OLD.inserted_detail_amount_cents IS NOT NULL
         AND NEW.inserted_detail_count IS NOT NULL AND NEW.inserted_detail_amount_cents IS NOT NULL
         AND NEW.inserted_detail_count>OLD.inserted_detail_count
         AND NEW.inserted_detail_amount_cents>OLD.inserted_detail_amount_cents
         AND NEW.inserted_detail_count<=NEW.expected_count
         AND NEW.inserted_detail_amount_cents<=NEW.expected_amount_cents THEN
        RETURN NEW;
      END IF;
      IF OLD.posting_state='pending' AND NEW.posting_state='posted'
         AND NEW.inserted_detail_count IS NOT DISTINCT FROM OLD.inserted_detail_count
         AND NEW.inserted_detail_amount_cents IS NOT DISTINCT FROM OLD.inserted_detail_amount_cents
         AND OLD.inserted_detail_count=OLD.expected_count
         AND OLD.inserted_detail_amount_cents=OLD.expected_amount_cents THEN
        SELECT s.salary_input_epoch,s.control_epoch INTO salary_epoch,club_epoch FROM saves s
         WHERE s.account_id=OLD.account_id AND s.id=OLD.save_id FOR UPDATE;
        IF salary_epoch=OLD.prepared_input_epoch AND club_epoch=OLD.control_epoch THEN RETURN NEW; END IF;
      END IF;
    END IF;
    RAISE EXCEPTION 'AI payroll audit rows are immutable or preparation is stale' USING ERRCODE='55000';
  END IF;
  IF TG_TABLE_NAME='save_finance_ai_payroll_groups' AND OLD.posting_state='pending' THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME='save_finance_ai_payroll_details' AND EXISTS (
    SELECT 1 FROM save_finance_ai_payroll_groups g WHERE g.account_id=OLD.account_id
      AND g.save_id=OLD.save_id AND g.group_obligation_id=OLD.group_obligation_id
      AND g.posting_state='pending') THEN RETURN OLD; END IF;
  IF EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
    RAISE EXCEPTION 'AI payroll audit rows are retained for audit' USING ERRCODE='55000';
  END IF;
  RETURN OLD;
END;
$$;

-- An activation must be checked again at COMMIT, after the obligation and
-- ledger writes. INSERT has its own existing statement-level queue trigger.
CREATE FUNCTION queue_ai_payroll_posting_validation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  INSERT INTO ai_group_validation_queue(xid,kind,account_id,save_id,group_obligation_id)
  VALUES(pg_current_xact_id(),'payroll_group',NEW.account_id,NEW.save_id,NEW.group_obligation_id)
  ON CONFLICT DO NOTHING;
  INSERT INTO ai_group_validation_arm(xid) VALUES(pg_current_xact_id()) ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
CREATE TRIGGER ai_payroll_posting_validation_queue
  AFTER UPDATE OF posting_state ON save_finance_ai_payroll_groups
  FOR EACH ROW WHEN (OLD.posting_state IS DISTINCT FROM NEW.posting_state)
  EXECUTE FUNCTION queue_ai_payroll_posting_validation();

REVOKE ALL ON FUNCTION stamp_ai_payroll_group(),protect_ai_payroll_record(),
  queue_ai_payroll_posting_validation() FROM PUBLIC,futebas_app;

-- The batch validator is replaced below. It accepts a reconciled pending
-- group without an obligation, and requires a matching obligation when posted.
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
      JOIN save_finance_ai_payroll_groups g
        ON g.account_id=d.account_id AND g.save_id=d.save_id
       AND g.group_obligation_id=d.group_obligation_id AND g.inserted_detail_count IS NULL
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
      g.expected_amount_cents,g.expected_count,g.details_mode,g.posting_state,o.obligation_id,o.source_type,o.direction,o.counterparty_type,
      h.club_id AS controlled_club_id_at_creation,
      o.club_id obligation_club,o.category obligation_category,o.due_date obligation_due_date,
      o.source_sha256 obligation_sha,o.amount_cents obligation_amount,
      coalesce(g.inserted_detail_count,d.actual_count,0) actual_count,
      coalesce(g.inserted_detail_amount_cents,d.actual_amount,0) actual_amount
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
     WHERE posting_state IS NULL
       OR (details_mode='individual' AND (actual_count IS DISTINCT FROM expected_count
         OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric))
       OR (details_mode='aggregate' AND actual_count<>0)
       OR club_id IS NOT DISTINCT FROM controlled_club_id_at_creation
       OR (posting_state='pending' AND (obligation_id IS NOT NULL OR details_mode<>'individual'))
       OR (posting_state='posted' AND (
         source_type IS DISTINCT FROM 'salary.ai-payroll-group'
         OR obligation_id IS NULL OR direction IS DISTINCT FROM 'payable'
         OR counterparty_type IS DISTINCT FROM 'organization'
         OR obligation_club IS DISTINCT FROM club_id
         OR obligation_category IS DISTINCT FROM category
         OR obligation_due_date IS DISTINCT FROM due_date
         OR obligation_sha IS DISTINCT FROM source_sha256
         OR obligation_amount IS DISTINCT FROM expected_amount_cents
       ))  ), revenue AS (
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
       (o.source_type='salary.ai-payroll-group' AND (p.group_obligation_id IS NULL OR p.posting_state<>'posted'))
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
