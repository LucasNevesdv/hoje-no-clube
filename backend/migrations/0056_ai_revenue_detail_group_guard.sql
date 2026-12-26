SET LOCAL lock_timeout = '5s';

-- Validate each inserted detail's group once per group rather than probing the
-- same header once per detail row. Per-row club/date identity is preserved by
-- comparing both extremes from the transition table with the header.
CREATE OR REPLACE FUNCTION check_ai_revenue_detail_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
DECLARE added_group_count bigint;
DECLARE updated_group_count bigint;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI revenue save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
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
      sum(amount_cents)::numeric AS added_amount_cents,
      min(club_id) AS min_club_id,max(club_id) AS max_club_id,
      min(due_date) AS min_due_date,max(due_date) AS max_due_date
    FROM changed_rows GROUP BY account_id,save_id,group_obligation_id
  ), valid AS MATERIALIZED (
    SELECT a.* FROM added a JOIN save_finance_ai_revenue_groups g
      ON g.account_id=a.account_id AND g.save_id=a.save_id
     AND g.group_obligation_id=a.group_obligation_id
    WHERE g.created_xid=pg_current_xact_id()
      AND g.club_id IS NOT DISTINCT FROM a.min_club_id
      AND g.club_id IS NOT DISTINCT FROM a.max_club_id
      AND g.due_date IS NOT DISTINCT FROM a.min_due_date
      AND g.due_date IS NOT DISTINCT FROM a.max_due_date
  ), updated AS (
    UPDATE save_finance_ai_revenue_groups g
    SET inserted_detail_count=g.inserted_detail_count+a.added_count,
        inserted_detail_amount_cents=g.inserted_detail_amount_cents+a.added_amount_cents
    FROM valid a
    WHERE g.account_id=a.account_id AND g.save_id=a.save_id
      AND g.group_obligation_id=a.group_obligation_id
      AND g.inserted_detail_count IS NOT NULL AND g.inserted_detail_amount_cents IS NOT NULL
      AND g.inserted_detail_count+a.added_count <= g.expected_count
      AND g.inserted_detail_amount_cents+a.added_amount_cents <= g.expected_amount_cents::numeric
    RETURNING g.account_id,g.save_id,g.group_obligation_id
  )
  SELECT (SELECT count(*) FROM added),(SELECT count(*) FROM updated)
    INTO added_group_count,updated_group_count;
  IF updated_group_count IS DISTINCT FROM added_group_count THEN
    RAISE EXCEPTION 'AI revenue detail group identity, count or amount is invalid'
      USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION check_ai_revenue_detail_insert() FROM PUBLIC,futebas_app;
