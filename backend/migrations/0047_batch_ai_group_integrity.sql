-- Keep the same AI payroll/revenue invariants while validating group rows as
-- one set at COMMIT instead of running one deferred PL/pgSQL trigger per club.
SET LOCAL lock_timeout = '5s';

CREATE UNLOGGED TABLE ai_group_validation_queue (
  xid xid8 NOT NULL,
  kind text NOT NULL CHECK (kind IN ('payroll_group','revenue_group','group_obligation')),
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  group_obligation_id uuid NOT NULL,
  PRIMARY KEY (xid,kind,account_id,save_id,group_obligation_id)
);
CREATE UNLOGGED TABLE ai_group_validation_arm (xid xid8 PRIMARY KEY);
REVOKE ALL ON ai_group_validation_queue,ai_group_validation_arm FROM PUBLIC,futebas_app;

CREATE FUNCTION queue_ai_group_validation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE validation_kind text := TG_ARGV[0];
BEGIN
  IF validation_kind='payroll_group' THEN
    INSERT INTO ai_group_validation_queue(xid,kind,account_id,save_id,group_obligation_id)
      SELECT pg_current_xact_id(),'payroll_group',account_id,save_id,group_obligation_id FROM changed_rows
      ON CONFLICT DO NOTHING;
  ELSIF validation_kind='revenue_group' THEN
    INSERT INTO ai_group_validation_queue(xid,kind,account_id,save_id,group_obligation_id)
      SELECT pg_current_xact_id(),'revenue_group',account_id,save_id,group_obligation_id FROM changed_rows
      ON CONFLICT DO NOTHING;
  ELSIF validation_kind='group_obligation' THEN
    INSERT INTO ai_group_validation_queue(xid,kind,account_id,save_id,group_obligation_id)
      SELECT pg_current_xact_id(),'group_obligation',account_id,save_id,obligation_id FROM changed_rows
       WHERE source_type IN ('salary.ai-payroll-group','revenue.ai-catalog-group')
      ON CONFLICT DO NOTHING;
  ELSE
    RAISE EXCEPTION 'AI group validation queue kind is invalid' USING ERRCODE='22023';
  END IF;
  INSERT INTO ai_group_validation_arm(xid)
    SELECT pg_current_xact_id() FROM changed_rows LIMIT 1 ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;

CREATE FUNCTION validate_ai_group_batch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp
SET plan_cache_mode=force_custom_plan AS $$
DECLARE bad_kind text;
DECLARE bad_key uuid;
BEGIN
  WITH queued AS (
    SELECT kind,account_id,save_id,group_obligation_id
      FROM ai_group_validation_queue WHERE xid=NEW.xid
  ), payroll AS (
    SELECT q.kind,q.group_obligation_id,g.account_id,g.save_id,g.club_id,g.category,g.due_date,
      g.source_sha256,g.expected_amount_cents,g.expected_count,
      o.obligation_id,o.source_type,o.direction,o.counterparty_type,o.club_id obligation_club,
      o.category obligation_category,o.due_date obligation_due_date,o.source_sha256 obligation_sha,
      o.amount_cents obligation_amount,
      coalesce(d.actual_count,0) actual_count,coalesce(d.actual_amount,0) actual_amount
    FROM queued q LEFT JOIN save_finance_ai_payroll_groups g
      ON q.kind='payroll_group' AND g.account_id=q.account_id
      AND g.save_id=q.save_id AND g.group_obligation_id=q.group_obligation_id
    LEFT JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
      AND o.obligation_id=q.group_obligation_id
    LEFT JOIN LATERAL (
      SELECT count(*)::int actual_count,coalesce(sum(amount_cents),0)::numeric actual_amount
        FROM save_finance_ai_payroll_details d WHERE d.account_id=q.account_id AND d.save_id=q.save_id
          AND d.group_obligation_id=q.group_obligation_id
    ) d ON true
    WHERE q.kind='payroll_group'
  ), payroll_errors AS (
    SELECT 'payroll'::text kind,group_obligation_id key FROM payroll
     WHERE (kind='payroll_group' AND source_type IS DISTINCT FROM 'salary.ai-payroll-group')
       OR (source_type='salary.ai-payroll-group' AND (
        obligation_id IS NULL OR direction IS DISTINCT FROM 'payable'
        OR counterparty_type IS DISTINCT FROM 'organization' OR obligation_club IS DISTINCT FROM club_id
        OR obligation_category IS DISTINCT FROM category OR obligation_due_date IS DISTINCT FROM due_date
        OR obligation_sha IS DISTINCT FROM source_sha256 OR obligation_amount IS DISTINCT FROM expected_amount_cents
        OR actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric
      ))
  ), revenue AS (
    SELECT q.kind,q.group_obligation_id,g.account_id,g.save_id,g.club_id,g.due_date,g.source_sha256,
      g.expected_amount_cents,g.expected_count,o.obligation_id,o.source_type,o.direction,o.counterparty_type,
      o.club_id obligation_club,o.category obligation_category,o.due_date obligation_due_date,
      o.source_sha256 obligation_sha,o.amount_cents obligation_amount,
      coalesce(d.actual_count,0) actual_count,coalesce(d.actual_amount,0) actual_amount
    FROM queued q LEFT JOIN save_finance_ai_revenue_groups g
      ON q.kind='revenue_group' AND g.account_id=q.account_id
      AND g.save_id=q.save_id AND g.group_obligation_id=q.group_obligation_id
    LEFT JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
      AND o.obligation_id=q.group_obligation_id
    LEFT JOIN LATERAL (
      SELECT count(*)::int actual_count,coalesce(sum(amount_cents),0)::numeric actual_amount
        FROM save_finance_ai_revenue_details d WHERE d.account_id=q.account_id AND d.save_id=q.save_id
          AND d.group_obligation_id=q.group_obligation_id
    ) d ON true
    WHERE q.kind='revenue_group'
  ), revenue_errors AS (
    SELECT 'revenue'::text kind,group_obligation_id key FROM revenue
     WHERE (kind='revenue_group' AND source_type IS DISTINCT FROM 'revenue.ai-catalog-group')
       OR (source_type='revenue.ai-catalog-group' AND (
        obligation_id IS NULL OR direction IS DISTINCT FROM 'receivable'
        OR counterparty_type IS DISTINCT FROM 'organization' OR obligation_club IS DISTINCT FROM club_id
        OR obligation_category IS DISTINCT FROM 'receitas_ia' OR obligation_due_date IS DISTINCT FROM due_date
        OR obligation_sha IS DISTINCT FROM source_sha256 OR obligation_amount IS DISTINCT FROM expected_amount_cents
        OR actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric
      ))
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

CREATE TRIGGER ai_payroll_group_validation_queue AFTER INSERT ON save_finance_ai_payroll_groups
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION queue_ai_group_validation('payroll_group');
CREATE TRIGGER ai_revenue_group_validation_queue AFTER INSERT ON save_finance_ai_revenue_groups
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION queue_ai_group_validation('revenue_group');
CREATE TRIGGER ai_obligation_group_validation_queue AFTER INSERT ON save_finance_obligations
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION queue_ai_group_validation('group_obligation');
CREATE CONSTRAINT TRIGGER ai_group_validation_at_commit
  AFTER INSERT ON ai_group_validation_arm DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_ai_group_batch();

DROP TRIGGER ai_payroll_group_consistent ON save_finance_ai_payroll_groups;
DROP TRIGGER ai_payroll_obligation_group_required ON save_finance_obligations;
DROP TRIGGER ai_revenue_group_consistent ON save_finance_ai_revenue_groups;
DROP TRIGGER ai_revenue_obligation_group_required ON save_finance_obligations;
DROP FUNCTION validate_ai_payroll_group();
DROP FUNCTION require_ai_payroll_group();
DROP FUNCTION validate_ai_revenue_group();
DROP FUNCTION require_ai_revenue_group();

REVOKE ALL ON FUNCTION queue_ai_group_validation(),validate_ai_group_batch()
  FROM PUBLIC,futebas_app;
