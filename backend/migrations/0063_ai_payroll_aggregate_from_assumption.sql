SET LOCAL lock_timeout = '5s';

-- Lucas's later decision: the AI has one monthly club/category amount and no
-- historical person-level salary rows. Individual salary history starts when
-- the manager controls that club. Earlier individual AI groups stay immutable.
ALTER TABLE save_finance_ai_payroll_groups DROP CONSTRAINT ai_payroll_pending_generation_check;
ALTER TABLE save_finance_ai_payroll_groups ADD CONSTRAINT ai_payroll_pending_generation_check
  CHECK (posting_state<>'pending' OR prepared_input_epoch IS NOT NULL);

CREATE OR REPLACE FUNCTION stamp_ai_payroll_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE controlled_club text; DECLARE epoch_value bigint; DECLARE salary_epoch bigint;
BEGIN
  SELECT s.current_club_id,s.control_epoch,s.salary_input_epoch
    INTO controlled_club,epoch_value,salary_epoch FROM saves s
   WHERE s.account_id=NEW.account_id AND s.id=NEW.save_id FOR UPDATE;
  IF controlled_club IS NULL OR controlled_club=NEW.club_id THEN
    RAISE EXCEPTION 'AI payroll group must belong to a non-controlled club' USING ERRCODE='23514';
  END IF;
  IF NEW.posting_state='pending' AND NEW.prepared_input_epoch IS DISTINCT FROM salary_epoch THEN
    RAISE EXCEPTION 'AI payroll preparation epoch is stale' USING ERRCODE='23514';
  END IF;
  NEW.control_epoch := epoch_value;
  NEW.created_xid := pg_current_xact_id();
  NEW.inserted_detail_count := 0;
  NEW.inserted_detail_amount_cents := 0;
  RETURN NEW;
END;
$$;

-- Keep the full prior validator, changing only the pending mode predicate.
-- Assert the exact predecessor before replacing its body so schema drift fails
-- during migration instead of weakening audit checks silently.
DO $$
DECLARE definition text; old_text text := 'OR details_mode<>''individual''';
BEGIN
  SELECT pg_get_functiondef('validate_ai_group_batch()'::regprocedure) INTO definition;
  IF length(definition)-length(replace(definition,old_text,'')) <> length(old_text) THEN
    RAISE EXCEPTION 'AI payroll validator predecessor differs';
  END IF;
  EXECUTE replace(definition,old_text,'OR details_mode NOT IN (''individual'',''aggregate'')');
END;
$$;

-- Pending aggregate groups have zero individual rows by design. A posted
-- aggregate still needs a matching obligation, checked at deferred commit.
DO $$
DECLARE definition text;
DECLARE old_pattern text := 'AND OLD.inserted_detail_count=OLD.expected_count[[:space:]]+AND OLD.inserted_detail_amount_cents=OLD.expected_amount_cents';
DECLARE replacement text;
BEGIN
  SELECT pg_get_functiondef('protect_ai_payroll_record()'::regprocedure) INTO definition;
  IF definition !~ old_pattern THEN
    RAISE EXCEPTION 'AI payroll protection predecessor differs';
  END IF;
  replacement := regexp_replace(definition,old_pattern,
    'AND ((OLD.details_mode=''individual'' AND OLD.inserted_detail_count=OLD.expected_count
         AND OLD.inserted_detail_amount_cents=OLD.expected_amount_cents)
         OR (OLD.details_mode=''aggregate'' AND OLD.inserted_detail_count=0
         AND OLD.inserted_detail_amount_cents=0))');
  EXECUTE replacement;
END;
$$;

-- A new individual salary obligation belongs only to the currently managed
-- club. This makes a historical AI group and a same-origin individual charge
-- mutually exclusive without persisting 78k person-origin records each month.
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
    SELECT 1 FROM changed_rows o JOIN saves s ON s.account_id=o.account_id AND s.id=o.save_id
     WHERE o.source_type IN ('salary.player','salary.staff') AND o.club_id IS DISTINCT FROM s.current_club_id
  ) THEN
    RAISE EXCEPTION 'Individual salary belongs to the currently managed club' USING ERRCODE='23514';
  END IF;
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

REVOKE ALL ON FUNCTION stamp_ai_payroll_group(),protect_ai_payroll_record(),
  validate_ai_group_batch(),check_ai_payroll_individual_insert() FROM PUBLIC,futebas_app;
