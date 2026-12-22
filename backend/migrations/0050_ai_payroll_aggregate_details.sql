SET LOCAL lock_timeout = '5s';

ALTER TABLE save_finance_ai_payroll_groups
  ADD COLUMN details_mode text NOT NULL DEFAULT 'individual'
    CHECK (details_mode IN ('individual','aggregate'));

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
     GROUP BY d.account_id,d.save_id,d.group_obligation_id
  ), payroll AS (
    SELECT q.kind,q.group_obligation_id,g.club_id,g.category,g.due_date,g.source_sha256,
      g.expected_amount_cents,g.expected_count,g.details_mode,o.obligation_id,o.source_type,o.direction,o.counterparty_type,
      w.selected_club_id,
      o.club_id obligation_club,o.category obligation_category,o.due_date obligation_due_date,
      o.source_sha256 obligation_sha,o.amount_cents obligation_amount,
      coalesce(d.actual_count,0) actual_count,coalesce(d.actual_amount,0) actual_amount
      FROM queued q LEFT JOIN save_finance_ai_payroll_groups g
        ON g.account_id=q.account_id AND g.save_id=q.save_id AND g.group_obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
        AND o.obligation_id=q.group_obligation_id
      LEFT JOIN save_worlds w ON w.account_id=q.account_id AND w.save_id=q.save_id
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
       OR club_id IS NOT DISTINCT FROM selected_club_id
       OR (details_mode='individual' AND (actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric))
       OR (details_mode='aggregate' AND actual_count<>0)
  ), revenue AS (
    SELECT q.kind,q.group_obligation_id,g.club_id,g.due_date,g.source_sha256,
      g.expected_amount_cents,g.expected_count,o.obligation_id,o.source_type,o.direction,o.counterparty_type,
      o.club_id obligation_club,o.category obligation_category,o.due_date obligation_due_date,
      o.source_sha256 obligation_sha,o.amount_cents obligation_amount,
      coalesce(d.actual_count,0) actual_count,coalesce(d.actual_amount,0) actual_amount
      FROM queued q LEFT JOIN save_finance_ai_revenue_groups g
        ON g.account_id=q.account_id AND g.save_id=q.save_id AND g.group_obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
        AND o.obligation_id=q.group_obligation_id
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
