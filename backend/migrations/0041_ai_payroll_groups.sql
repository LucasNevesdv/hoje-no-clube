SET LOCAL lock_timeout = '5s';

-- AI payroll retains each economic origin while paying one audited obligation
-- per club, category and competence. The controlled club keeps individual rows.
CREATE TABLE save_finance_ai_payroll_groups (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  group_obligation_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  club_id text NOT NULL,
  category text NOT NULL CHECK (category IN ('salario_jogadores','salario_funcionarios')),
  competence date NOT NULL CHECK (extract(day FROM competence)=1),
  due_date date NOT NULL CHECK (due_date=(competence + interval '1 month - 1 day')::date),
  expected_count integer NOT NULL CHECK (expected_count>0),
  expected_amount_cents bigint NOT NULL CHECK (expected_amount_cents>0),
  created_xid xid8 NOT NULL,
  PRIMARY KEY (account_id,save_id,group_obligation_id),
  UNIQUE (account_id,save_id,club_id,category,competence),
  FOREIGN KEY (account_id,save_id,group_obligation_id,source_sha256)
    REFERENCES save_finance_obligations (account_id,save_id,obligation_id,source_sha256)
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE save_finance_ai_payroll_details (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  group_obligation_id uuid NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('salary.player','salary.staff')),
  source_id text NOT NULL,
  installment_number integer NOT NULL CHECK (installment_number>0),
  club_id text NOT NULL,
  category text NOT NULL CHECK (category IN ('salario_jogadores','salario_funcionarios')),
  due_date date NOT NULL,
  beneficiary_id text NOT NULL,
  beneficiary_name text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents>0),
  origin_fingerprint text NOT NULL CHECK (origin_fingerprint ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (account_id,save_id,source_type,source_id,installment_number),
  FOREIGN KEY (account_id,save_id,group_obligation_id)
    REFERENCES save_finance_ai_payroll_groups (account_id,save_id,group_obligation_id)
    ON DELETE CASCADE,
  CHECK ((source_type='salary.player' AND category='salario_jogadores')
      OR (source_type='salary.staff' AND category='salario_funcionarios'))
);
CREATE INDEX save_finance_ai_payroll_details_group_idx
  ON save_finance_ai_payroll_details (account_id,save_id,group_obligation_id);

CREATE FUNCTION stamp_ai_payroll_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE selected_club text;
BEGIN
  SELECT w.selected_club_id INTO selected_club FROM save_worlds w
   WHERE w.account_id=NEW.account_id AND w.save_id=NEW.save_id;
  IF selected_club IS NULL OR selected_club=NEW.club_id THEN
    RAISE EXCEPTION 'AI payroll group must belong to a non-controlled club' USING ERRCODE='23514';
  END IF;
  NEW.created_xid := pg_current_xact_id();
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_payroll_group_stamp BEFORE INSERT ON save_finance_ai_payroll_groups
  FOR EACH ROW EXECUTE FUNCTION stamp_ai_payroll_group();

CREATE FUNCTION protect_ai_payroll_record() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    RAISE EXCEPTION 'AI payroll audit rows are immutable' USING ERRCODE='55000';
  END IF;
  IF EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
    RAISE EXCEPTION 'AI payroll audit rows are retained for audit' USING ERRCODE='55000';
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER ai_payroll_group_immutable BEFORE UPDATE OR DELETE ON save_finance_ai_payroll_groups
  FOR EACH ROW EXECUTE FUNCTION protect_ai_payroll_record();
CREATE TRIGGER ai_payroll_detail_immutable BEFORE UPDATE OR DELETE ON save_finance_ai_payroll_details
  FOR EACH ROW EXECUTE FUNCTION protect_ai_payroll_record();

-- Both insertion directions lock the save before checking the opposite form.
-- A concurrent individual insert cannot race a compact detail insert.
CREATE FUNCTION check_ai_payroll_detail_insert() RETURNS trigger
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
  RETURN NULL;
END;
$$;
CREATE TRIGGER ai_payroll_detail_insert_guard AFTER INSERT ON save_finance_ai_payroll_details
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION check_ai_payroll_detail_insert();

CREATE FUNCTION check_ai_payroll_individual_insert() RETURNS trigger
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
     WHERE o.source_type IN ('salary.player','salary.staff')
  ) THEN
    RAISE EXCEPTION 'salary origin already exists in an AI payroll group' USING ERRCODE='23505';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER ai_payroll_individual_insert_guard AFTER INSERT ON save_finance_obligations
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION check_ai_payroll_individual_insert();

CREATE FUNCTION validate_ai_payroll_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE group_row save_finance_ai_payroll_groups%ROWTYPE;
DECLARE obligation_row save_finance_obligations%ROWTYPE;
DECLARE actual_count integer;
DECLARE actual_sum numeric;
BEGIN
  SELECT * INTO group_row FROM save_finance_ai_payroll_groups
   WHERE account_id=NEW.account_id AND save_id=NEW.save_id
     AND group_obligation_id=NEW.group_obligation_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO obligation_row FROM save_finance_obligations
   WHERE account_id=NEW.account_id AND save_id=NEW.save_id
     AND obligation_id=NEW.group_obligation_id;
  IF NOT FOUND OR obligation_row.source_type IS DISTINCT FROM 'salary.ai-payroll-group'
    OR obligation_row.direction IS DISTINCT FROM 'payable'
    OR obligation_row.counterparty_type IS DISTINCT FROM 'organization'
    OR obligation_row.club_id IS DISTINCT FROM group_row.club_id
    OR obligation_row.category IS DISTINCT FROM group_row.category
    OR obligation_row.due_date IS DISTINCT FROM group_row.due_date
    OR obligation_row.source_sha256 IS DISTINCT FROM group_row.source_sha256
    OR obligation_row.amount_cents IS DISTINCT FROM group_row.expected_amount_cents THEN
    RAISE EXCEPTION 'AI payroll group does not match its financial obligation' USING ERRCODE='23514';
  END IF;
  SELECT count(*)::int,sum(amount_cents)::numeric INTO actual_count,actual_sum
    FROM save_finance_ai_payroll_details WHERE account_id=NEW.account_id AND save_id=NEW.save_id
      AND group_obligation_id=NEW.group_obligation_id;
  IF actual_count IS DISTINCT FROM group_row.expected_count
    OR actual_sum IS DISTINCT FROM group_row.expected_amount_cents::numeric THEN
    RAISE EXCEPTION 'AI payroll detail count or amount does not reconcile' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER ai_payroll_group_consistent
  AFTER INSERT ON save_finance_ai_payroll_groups DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_ai_payroll_group();

CREATE FUNCTION require_ai_payroll_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM save_finance_ai_payroll_groups g
      WHERE g.account_id=NEW.account_id AND g.save_id=NEW.save_id
        AND g.group_obligation_id=NEW.obligation_id) THEN
    RAISE EXCEPTION 'AI payroll obligation requires reconciled detail group' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER ai_payroll_obligation_group_required
  AFTER INSERT ON save_finance_obligations DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.source_type='salary.ai-payroll-group')
  EXECUTE FUNCTION require_ai_payroll_group();

GRANT SELECT,INSERT ON save_finance_ai_payroll_groups,save_finance_ai_payroll_details TO futebas_app;
REVOKE ALL ON FUNCTION stamp_ai_payroll_group(),protect_ai_payroll_record(),
  check_ai_payroll_detail_insert(),check_ai_payroll_individual_insert(),
  validate_ai_payroll_group(),require_ai_payroll_group() FROM PUBLIC,futebas_app;
