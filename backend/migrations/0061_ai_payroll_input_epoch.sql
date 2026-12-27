SET LOCAL lock_timeout = '5s';

-- A prepared salary projection becomes stale after any save-local change that
-- can affect beneficiary, club, contract duration or salary. Initial world
-- import occurs before ready and does not create an epoch per imported row.
CREATE FUNCTION bump_save_salary_input_epoch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  UPDATE saves s SET salary_input_epoch=s.salary_input_epoch+1
    FROM (SELECT DISTINCT account_id,save_id FROM changed_rows) changed
   WHERE s.account_id=changed.account_id AND s.id=changed.save_id
     AND s.lifecycle_state='ready';
  RETURN NULL;
END;
$$;

DO $$
DECLARE table_name text; trigger_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'save_finance_salary_terms','save_finance_salary_cuts',
    'save_world_players','save_world_player_contracts',
    'save_world_player_overrides','save_world_player_contract_overrides'
  ] LOOP
    trigger_name := 'salary_epoch_' || table_name || '_insert';
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT ON %I REFERENCING NEW TABLE AS changed_rows
      FOR EACH STATEMENT EXECUTE FUNCTION bump_save_salary_input_epoch()',trigger_name,table_name);
    trigger_name := 'salary_epoch_' || table_name || '_update';
    EXECUTE format('CREATE TRIGGER %I AFTER UPDATE ON %I REFERENCING NEW TABLE AS changed_rows
      FOR EACH STATEMENT EXECUTE FUNCTION bump_save_salary_input_epoch()',trigger_name,table_name);
    trigger_name := 'salary_epoch_' || table_name || '_delete';
    EXECUTE format('CREATE TRIGGER %I AFTER DELETE ON %I REFERENCING OLD TABLE AS changed_rows
      FOR EACH STATEMENT EXECUTE FUNCTION bump_save_salary_input_epoch()',trigger_name,table_name);
  END LOOP;
END;
$$;

-- Projection cleanup is confined to pending rows in one save/competence.
-- Published audit rows still reject DELETE while the save exists.
CREATE FUNCTION reset_pending_ai_payroll(p_account_id uuid,p_save_id uuid,p_competence date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE removed_groups integer;
BEGIN
  PERFORM 1 FROM saves WHERE account_id=p_account_id AND id=p_save_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'AI payroll save is missing' USING ERRCODE='23503'; END IF;
  DELETE FROM save_finance_ai_payroll_details d USING save_finance_ai_payroll_groups g
   WHERE g.account_id=p_account_id AND g.save_id=p_save_id AND g.competence=p_competence
     AND g.posting_state='pending' AND d.account_id=g.account_id AND d.save_id=g.save_id
     AND d.group_obligation_id=g.group_obligation_id;
  DELETE FROM save_finance_ai_payroll_groups g
   WHERE g.account_id=p_account_id AND g.save_id=p_save_id AND g.competence=p_competence
     AND g.posting_state='pending';
  GET DIAGNOSTICS removed_groups = ROW_COUNT;
  DELETE FROM save_finance_ai_payroll_preparations
   WHERE account_id=p_account_id AND save_id=p_save_id AND competence=p_competence;
  RETURN removed_groups;
END;
$$;

REVOKE ALL ON FUNCTION bump_save_salary_input_epoch(),
  reset_pending_ai_payroll(uuid,uuid,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reset_pending_ai_payroll(uuid,uuid,date) TO futebas_app;
