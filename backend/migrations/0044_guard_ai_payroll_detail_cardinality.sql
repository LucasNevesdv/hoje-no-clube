SET LOCAL lock_timeout = '5s';

-- Migration 0041 validates a new header at its deferred constraint point.
-- SET CONSTRAINTS ... IMMEDIATE can move that point before a later detail
-- INSERT in the same transaction. Positive immutable details make an upper
-- bound after every INSERT statement sufficient to keep the validated total
-- intact without adding one deferred check per salary member.
CREATE OR REPLACE FUNCTION check_ai_payroll_detail_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI payroll save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM changed_rows d
    LEFT JOIN save_finance_ai_payroll_groups g ON g.account_id=d.account_id AND g.save_id=d.save_id
      AND g.group_obligation_id=d.group_obligation_id
    WHERE g.group_obligation_id IS NULL OR g.created_xid<>pg_current_xact_id()
      OR g.club_id IS DISTINCT FROM d.club_id OR g.category IS DISTINCT FROM d.category
      OR g.due_date IS DISTINCT FROM d.due_date
  ) THEN
    RAISE EXCEPTION 'AI payroll detail does not belong to a group created in this transaction'
      USING ERRCODE='23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM changed_rows d JOIN save_finance_obligations o
      ON o.account_id=d.account_id AND o.save_id=d.save_id
     AND o.source_type=d.source_type AND o.source_id=d.source_id
     AND o.installment_number=d.installment_number
  ) THEN
    RAISE EXCEPTION 'AI payroll origin already exists as an individual obligation'
      USING ERRCODE='23505';
  END IF;
  IF EXISTS (
    WITH touched AS MATERIALIZED (
      SELECT DISTINCT account_id,save_id,group_obligation_id FROM changed_rows
    ), totals AS (
      SELECT d.account_id,d.save_id,d.group_obligation_id,
        count(*)::int AS actual_count,sum(d.amount_cents)::numeric AS actual_sum
      FROM touched t JOIN save_finance_ai_payroll_details d
        ON d.account_id=t.account_id AND d.save_id=t.save_id
       AND d.group_obligation_id=t.group_obligation_id
      GROUP BY d.account_id,d.save_id,d.group_obligation_id
    )
    SELECT 1 FROM totals x JOIN save_finance_ai_payroll_groups g
      ON g.account_id=x.account_id AND g.save_id=x.save_id
     AND g.group_obligation_id=x.group_obligation_id
    WHERE x.actual_count>g.expected_count OR x.actual_sum>g.expected_amount_cents::numeric
  ) THEN
    RAISE EXCEPTION 'AI payroll detail count or amount exceeds its group'
      USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION check_ai_payroll_detail_insert() FROM PUBLIC,futebas_app;
