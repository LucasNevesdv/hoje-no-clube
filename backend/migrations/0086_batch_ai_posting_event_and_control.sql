SET LOCAL lock_timeout = '5s';

-- A resumed cursor may publish old AI competence after the manager has moved
-- to that club. Ownership on the original due date decides its granularity.
CREATE OR REPLACE FUNCTION guard_ai_daily_posting_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI posting save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM (
        SELECT DISTINCT account_id,save_id,event_id,posted_game_date FROM changed_rows
      ) p LEFT JOIN events e
      ON e.account_id=p.account_id AND e.save_id=p.save_id AND e.event_id=p.event_id
     WHERE e.event_id IS NULL OR e.event_type<>'finance.ai-monthly-posted'
       OR e.effective_game_date IS DISTINCT FROM p.posted_game_date) THEN
    RAISE EXCEPTION 'AI posting event must record its game date' USING ERRCODE='23514';
  END IF;
  -- Resolve control once for each save and original due date in the statement.
  IF EXISTS (
    WITH due_dates AS MATERIALIZED (
      SELECT DISTINCT account_id,save_id,due_date FROM changed_rows
    ), controlled AS MATERIALIZED (
      SELECT d.account_id,d.save_id,d.due_date,COALESCE(history.club_id,s.club_id) AS club_id
      FROM due_dates d JOIN saves s ON s.account_id=d.account_id AND s.id=d.save_id
      LEFT JOIN LATERAL (
        SELECT h.club_id FROM save_controlled_club_history h
        WHERE h.account_id=d.account_id AND h.save_id=d.save_id AND h.effective_game_date<=d.due_date
        ORDER BY h.effective_game_date DESC,h.epoch DESC LIMIT 1
      ) history ON true
    )
    SELECT 1 FROM changed_rows p JOIN controlled c USING (account_id,save_id,due_date,club_id)) THEN
    RAISE EXCEPTION 'AI posting must belong to a club not controlled on its posting date' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM changed_rows p JOIN save_finance_obligations o
       ON o.account_id=p.account_id AND o.save_id=p.save_id AND o.club_id=p.club_id
      AND date_trunc('month',o.due_date)::date=p.competence
      AND ((o.source_type IN ('salary.player','salary.staff') AND
            ((o.source_type='salary.player' AND p.player_salary_count>0) OR
             (o.source_type='salary.staff' AND p.staff_salary_count>0))) OR
           (o.source_type IN ('tv.initial-catalog','sponsor.initial-catalog') AND
            ((o.source_type='tv.initial-catalog' AND p.tv_count>0) OR
             (o.source_type='sponsor.initial-catalog' AND p.sponsor_count>0))))) THEN
    RAISE EXCEPTION 'AI aggregate posting duplicates individual obligation origins' USING ERRCODE='23505';
  END IF;
  RETURN NULL;
END;
$$;
