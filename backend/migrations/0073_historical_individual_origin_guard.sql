SET LOCAL lock_timeout = '5s';

-- A delayed monthly batch belongs to the club controlled on its due date.
-- Preserve every other condition of the existing salary/revenue guards.
DO $$
DECLARE definition text;
DECLARE name text;
DECLARE old_condition text := 'o.club_id IS DISTINCT FROM s.current_club_id';
DECLARE historical_condition text :=
  'o.club_id IS DISTINCT FROM COALESCE((SELECT h.club_id FROM save_controlled_club_history h '
  || 'WHERE h.account_id=o.account_id AND h.save_id=o.save_id '
  || 'AND h.effective_game_date<=o.due_date '
  || 'ORDER BY h.effective_game_date DESC,h.epoch DESC LIMIT 1),s.club_id)';
BEGIN
  FOREACH name IN ARRAY ARRAY['check_ai_payroll_individual_insert',
                              'check_ai_revenue_individual_insert'] LOOP
    definition := pg_get_functiondef((name || '()')::regprocedure);
    IF position(old_condition IN definition)=0 THEN
      RAISE EXCEPTION 'Historical control guard source changed: %', name;
    END IF;
    EXECUTE replace(definition,old_condition,historical_condition);
  END LOOP;
END;
$$;
