SET LOCAL lock_timeout = '5s';

-- A fresh save has no statistics for its 3,325 AI revenue headers. The RI
-- group lookup otherwise scans a growing account/save slice per detail.
-- group_obligation_id is intentionally non-unique across saves.
CREATE INDEX save_finance_ai_revenue_group_lookup_idx
  ON save_finance_ai_revenue_groups (group_obligation_id,account_id,save_id);

-- Keep all 0043 checks, but make the header lookup explicitly parameterized.
-- The group PK guarantees at most one row; LIMIT 1 does not change cardinality.
-- Without this barrier the planner can scan the new index in a nested loop
-- without applying the composite key, causing quadratic work.
CREATE OR REPLACE FUNCTION check_ai_revenue_detail_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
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
    RAISE EXCEPTION 'AI revenue origin already exists as an individual obligation'
      USING ERRCODE='23505';
  END IF;
  IF EXISTS (
    WITH touched AS MATERIALIZED (
      SELECT DISTINCT account_id,save_id,group_obligation_id FROM changed_rows
    ), totals AS (
      SELECT d.account_id,d.save_id,d.group_obligation_id,
        count(*)::int AS actual_count,sum(d.amount_cents)::numeric AS actual_sum
      FROM touched t JOIN save_finance_ai_revenue_details d
        ON d.account_id=t.account_id AND d.save_id=t.save_id
       AND d.group_obligation_id=t.group_obligation_id
      GROUP BY d.account_id,d.save_id,d.group_obligation_id
    )
    SELECT 1 FROM totals x JOIN save_finance_ai_revenue_groups g
      ON g.account_id=x.account_id AND g.save_id=x.save_id
     AND g.group_obligation_id=x.group_obligation_id
    WHERE x.actual_count>g.expected_count OR x.actual_sum>g.expected_amount_cents::numeric
  ) THEN
    RAISE EXCEPTION 'AI revenue detail count or amount exceeds its group'
      USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION check_ai_revenue_detail_insert() FROM PUBLIC,futebas_app;
