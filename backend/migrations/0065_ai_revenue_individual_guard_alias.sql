SET LOCAL lock_timeout = '5s';

-- OLD is the PL/pgSQL trigger record; a table alias named old is ambiguous.
CREATE OR REPLACE FUNCTION check_ai_revenue_individual_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows
    WHERE source_type IN ('tv.initial-catalog','sponsor.initial-catalog') ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI revenue save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM changed_rows o JOIN saves s ON s.account_id=o.account_id AND s.id=o.save_id
     WHERE o.source_type IN ('tv.initial-catalog','sponsor.initial-catalog')
       AND o.club_id IS DISTINCT FROM s.current_club_id
       AND NOT EXISTS (
         SELECT 1 FROM save_finance_obligations prior_obligation
          WHERE prior_obligation.account_id=o.account_id AND prior_obligation.save_id=o.save_id
            AND prior_obligation.club_id=o.club_id AND prior_obligation.obligation_id<>o.obligation_id
            AND prior_obligation.source_type IN ('tv.initial-catalog','sponsor.initial-catalog')
            AND date_trunc('month',prior_obligation.due_date)=date_trunc('month',o.due_date))
  ) THEN
    RAISE EXCEPTION 'Individual catalog revenue belongs to the managed club' USING ERRCODE='23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM changed_rows o JOIN save_finance_ai_revenue_details d
      ON d.account_id=o.account_id AND d.save_id=o.save_id
     AND d.source_type=o.source_type AND d.source_id=o.source_id
     AND d.installment_number=o.installment_number
    WHERE o.source_type IN ('tv.initial-catalog','sponsor.initial-catalog')
  ) THEN
    RAISE EXCEPTION 'revenue origin already exists in an AI group' USING ERRCODE='23505';
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION check_ai_revenue_individual_insert() FROM PUBLIC,futebas_app;
