SET LOCAL lock_timeout = '5s';

-- OLD is a PL/pgSQL trigger record; do not use it as a table alias.
CREATE OR REPLACE FUNCTION guard_ai_late_settlement_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
DECLARE posting_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI settlement save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  FOR posting_key IN SELECT DISTINCT account_id,save_id,club_id,competence,due_date FROM changed_rows
    ORDER BY account_id,save_id,club_id,competence,due_date LOOP
    PERFORM 1 FROM save_finance_ai_daily_postings p WHERE p.account_id=posting_key.account_id
      AND p.save_id=posting_key.save_id AND p.club_id=posting_key.club_id
      AND p.competence=posting_key.competence AND p.due_date=posting_key.due_date FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI settlement posting is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM changed_rows s LEFT JOIN events e
      ON e.account_id=s.account_id AND e.save_id=s.save_id AND e.event_id=s.event_id
     WHERE e.event_id IS NULL OR e.event_type<>'finance.ai-late-settled'
       OR e.effective_game_date IS DISTINCT FROM s.payment_date OR s.payment_date<=s.due_date) THEN
    RAISE EXCEPTION 'AI late settlement event must match its payment date' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM (SELECT DISTINCT account_id,save_id,club_id,competence,due_date,category
       FROM changed_rows) incoming
     JOIN save_finance_ai_daily_postings p USING(account_id,save_id,club_id,competence,due_date)
     WHERE COALESCE((SELECT sum(prior.amount_cents)::numeric
       FROM save_finance_ai_late_settlements prior WHERE prior.account_id=incoming.account_id
         AND prior.save_id=incoming.save_id AND prior.club_id=incoming.club_id
         AND prior.competence=incoming.competence AND prior.due_date=incoming.due_date
         AND prior.category=incoming.category),0) +
       CASE incoming.category WHEN 'salario_jogadores' THEN p.paid_player_salary_cents ELSE p.paid_staff_salary_cents END::numeric >
       CASE incoming.category WHEN 'salario_jogadores' THEN p.player_salary_cents ELSE p.staff_salary_cents END::numeric) THEN
    RAISE EXCEPTION 'AI late settlement exceeds outstanding category amount' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION guard_ai_late_settlement_insert() FROM PUBLIC,futebas_app;
