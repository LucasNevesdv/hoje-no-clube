SET LOCAL lock_timeout = '5s';

ALTER TABLE save_finance_ai_payroll_preparations
  ADD COLUMN posted boolean NOT NULL DEFAULT false;

-- A provisional detail is not a materialized financial origin. An individual
-- obligation may supersede it; activation rechecks both paths under the same
-- save-origin write guard used by individual and grouped INSERTs.
CREATE OR REPLACE FUNCTION check_ai_payroll_individual_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows
    WHERE source_type IN ('salary.player','salary.staff') ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI payroll save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM changed_rows o JOIN save_finance_ai_payroll_details d
      ON d.account_id=o.account_id AND d.save_id=o.save_id
     AND d.source_type=o.source_type AND d.source_id=o.source_id
     AND d.installment_number=o.installment_number
    JOIN save_finance_ai_payroll_groups g ON g.account_id=d.account_id AND g.save_id=d.save_id
     AND g.group_obligation_id=d.group_obligation_id AND g.posting_state='posted'
     WHERE o.source_type IN ('salary.player','salary.staff')
  ) THEN
    RAISE EXCEPTION 'salary origin already exists in an AI payroll group' USING ERRCODE='23505';
  END IF;
  RETURN NULL;
END;
$$;

-- The app can request one atomic transition but cannot UPDATE group state
-- directly. A lost response replays as zero updates after the posting commit.
REVOKE UPDATE(posting_state) ON save_finance_ai_payroll_groups FROM futebas_app;
CREATE FUNCTION post_pending_ai_payroll(p_account_id uuid,p_save_id uuid,
  p_competence date,p_game_date date) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE current_salary_epoch bigint; current_control_epoch bigint;
DECLARE preparation save_finance_ai_payroll_preparations%ROWTYPE;
DECLARE pending_count integer; posted_count integer;
BEGIN
  IF p_game_date IS DISTINCT FROM (p_competence + interval '1 month - 1 day')::date THEN
    RAISE EXCEPTION 'AI payroll may post only on the due date' USING ERRCODE='23514';
  END IF;
  SELECT s.salary_input_epoch,s.control_epoch INTO current_salary_epoch,current_control_epoch
    FROM saves s WHERE s.account_id=p_account_id AND s.id=p_save_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'AI payroll save is missing' USING ERRCODE='23503'; END IF;
  SELECT * INTO preparation FROM save_finance_ai_payroll_preparations
   WHERE account_id=p_account_id AND save_id=p_save_id AND competence=p_competence FOR UPDATE;
  IF NOT FOUND OR NOT preparation.completed OR
     preparation.input_epoch IS DISTINCT FROM current_salary_epoch OR
     preparation.control_epoch IS DISTINCT FROM current_control_epoch THEN
    RAISE EXCEPTION 'AI payroll preparation is missing or stale' USING ERRCODE='23514';
  END IF;
  IF preparation.posted THEN
    IF EXISTS (SELECT 1 FROM save_finance_ai_payroll_groups WHERE account_id=p_account_id
      AND save_id=p_save_id AND competence=p_competence AND posting_state='pending') THEN
      RAISE EXCEPTION 'AI payroll posting state is inconsistent' USING ERRCODE='23514';
    END IF;
    RETURN 0;
  END IF;
  SELECT count(*)::int INTO pending_count FROM save_finance_ai_payroll_groups
   WHERE account_id=p_account_id AND save_id=p_save_id AND competence=p_competence
     AND posting_state='pending';
  IF pending_count<>preparation.prepared_group_count THEN
    RAISE EXCEPTION 'AI payroll preparation group count differs' USING ERRCODE='23514';
  END IF;

  PERFORM touch_save_finance_ai_origin_guard(p_account_id,p_save_id);
  IF EXISTS (
    SELECT 1 FROM save_finance_obligations o
      JOIN save_finance_ai_payroll_details d ON d.account_id=o.account_id
        AND d.save_id=o.save_id AND d.source_type=o.source_type
        AND d.source_id=o.source_id AND d.installment_number=o.installment_number
      JOIN save_finance_ai_payroll_groups g ON g.account_id=d.account_id
        AND g.save_id=d.save_id AND g.group_obligation_id=d.group_obligation_id
     WHERE o.account_id=p_account_id AND o.save_id=p_save_id
       AND o.source_type IN ('salary.player','salary.staff')
       AND g.competence=p_competence AND g.posting_state='pending'
  ) THEN
    RAISE EXCEPTION 'AI payroll origin was materialized individually after preparation'
      USING ERRCODE='23505';
  END IF;
  UPDATE save_finance_ai_payroll_groups SET posting_state='posted'
   WHERE account_id=p_account_id AND save_id=p_save_id AND competence=p_competence
     AND posting_state='pending';
  GET DIAGNOSTICS posted_count = ROW_COUNT;
  IF posted_count<>pending_count THEN
    RAISE EXCEPTION 'AI payroll posting count differs' USING ERRCODE='23514';
  END IF;
  UPDATE save_finance_ai_payroll_preparations SET posted=true
   WHERE account_id=p_account_id AND save_id=p_save_id AND competence=p_competence;
  RETURN posted_count;
END;
$$;

CREATE OR REPLACE FUNCTION reset_pending_ai_payroll(p_account_id uuid,p_save_id uuid,p_competence date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE removed_groups integer;
BEGIN
  PERFORM 1 FROM saves WHERE account_id=p_account_id AND id=p_save_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'AI payroll save is missing' USING ERRCODE='23503'; END IF;
  IF EXISTS (SELECT 1 FROM save_finance_ai_payroll_preparations
    WHERE account_id=p_account_id AND save_id=p_save_id AND competence=p_competence AND posted) THEN
    RAISE EXCEPTION 'Posted AI payroll cannot be reset' USING ERRCODE='55000';
  END IF;
  DELETE FROM save_finance_ai_payroll_details d USING save_finance_ai_payroll_groups g
   WHERE g.account_id=p_account_id AND g.save_id=p_save_id AND g.competence=p_competence
     AND g.posting_state='pending' AND d.account_id=g.account_id AND d.save_id=g.save_id
     AND d.group_obligation_id=g.group_obligation_id;
  DELETE FROM save_finance_ai_payroll_groups g
   WHERE g.account_id=p_account_id AND g.save_id=p_save_id AND g.competence=p_competence
     AND g.posting_state='pending';
  GET DIAGNOSTICS removed_groups = ROW_COUNT;
  DELETE FROM save_finance_ai_payroll_preparations
   WHERE account_id=p_account_id AND save_id=p_save_id AND competence=p_competence AND NOT posted;
  RETURN removed_groups;
END;
$$;

REVOKE ALL ON FUNCTION check_ai_payroll_individual_insert(),
  post_pending_ai_payroll(uuid,uuid,date,date),reset_pending_ai_payroll(uuid,uuid,date)
  FROM PUBLIC,futebas_app;
GRANT EXECUTE ON FUNCTION post_pending_ai_payroll(uuid,uuid,date,date),
  reset_pending_ai_payroll(uuid,uuid,date) TO futebas_app;
