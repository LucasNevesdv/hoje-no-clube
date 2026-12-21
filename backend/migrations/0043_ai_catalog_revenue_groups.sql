SET LOCAL lock_timeout = '5s';

-- One AI-club receivable may contain TV and sponsorship installments only when
-- their actual due date is identical. The controlled club retains individual
-- obligations. Existing individual origins remain valid for legacy saves.
CREATE TABLE save_finance_ai_revenue_groups (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  group_obligation_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  club_id text NOT NULL,
  competence date NOT NULL CHECK (extract(day FROM competence)=1),
  due_date date NOT NULL,
  expected_count integer NOT NULL CHECK (expected_count>0),
  expected_amount_cents bigint NOT NULL CHECK (expected_amount_cents>0),
  created_xid xid8 NOT NULL,
  PRIMARY KEY (account_id,save_id,group_obligation_id),
  UNIQUE (account_id,save_id,club_id,competence,due_date),
  CHECK (due_date>=competence AND due_date<(competence+interval '1 month')::date),
  FOREIGN KEY (account_id,save_id,group_obligation_id,source_sha256)
    REFERENCES save_finance_obligations (account_id,save_id,obligation_id,source_sha256)
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE save_finance_ai_revenue_details (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  group_obligation_id uuid NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('tv.initial-catalog','sponsor.initial-catalog')),
  source_id text NOT NULL,
  installment_number integer NOT NULL CHECK (installment_number>0),
  club_id text NOT NULL,
  category text NOT NULL CHECK (category IN ('direitos_tv','patrocinio')),
  due_date date NOT NULL,
  counterparty_name text NOT NULL CHECK (length(btrim(counterparty_name))>0),
  amount_cents bigint NOT NULL CHECK (amount_cents>0),
  origin_fingerprint text NOT NULL CHECK (origin_fingerprint ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (account_id,save_id,source_type,source_id,installment_number),
  FOREIGN KEY (account_id,save_id,group_obligation_id)
    REFERENCES save_finance_ai_revenue_groups (account_id,save_id,group_obligation_id)
    ON DELETE CASCADE,
  CHECK ((source_type='tv.initial-catalog' AND category='direitos_tv')
      OR (source_type='sponsor.initial-catalog' AND category='patrocinio'))
);
CREATE INDEX save_finance_ai_revenue_details_group_idx
  ON save_finance_ai_revenue_details (account_id,save_id,group_obligation_id);

CREATE FUNCTION stamp_ai_revenue_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE selected_club text;
BEGIN
  SELECT w.selected_club_id INTO selected_club FROM save_worlds w
   WHERE w.account_id=NEW.account_id AND w.save_id=NEW.save_id;
  IF selected_club IS NULL OR selected_club=NEW.club_id THEN
    RAISE EXCEPTION 'AI revenue group must belong to a non-controlled club' USING ERRCODE='23514';
  END IF;
  NEW.created_xid := pg_current_xact_id();
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_revenue_group_stamp BEFORE INSERT ON save_finance_ai_revenue_groups
  FOR EACH ROW EXECUTE FUNCTION stamp_ai_revenue_group();

CREATE FUNCTION protect_ai_revenue_record() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    RAISE EXCEPTION 'AI revenue audit rows are immutable' USING ERRCODE='55000';
  END IF;
  IF EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
    RAISE EXCEPTION 'AI revenue audit rows are retained for audit' USING ERRCODE='55000';
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER ai_revenue_group_immutable BEFORE UPDATE OR DELETE ON save_finance_ai_revenue_groups
  FOR EACH ROW EXECUTE FUNCTION protect_ai_revenue_record();
CREATE TRIGGER ai_revenue_detail_immutable BEFORE UPDATE OR DELETE ON save_finance_ai_revenue_details
  FOR EACH ROW EXECUTE FUNCTION protect_ai_revenue_record();

-- Both forms lock the save before checking the opposite representation. The
-- detail guard is statement-level so a batch does not repeat the cross-form
-- lookup for every inserted member.
CREATE FUNCTION check_ai_revenue_detail_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI revenue save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM changed_rows d
    LEFT JOIN save_finance_ai_revenue_groups g ON g.account_id=d.account_id AND g.save_id=d.save_id
      AND g.group_obligation_id=d.group_obligation_id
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
  -- This guard is needed even if the deferred header constraint was forced
  -- IMMEDIATE earlier in the same transaction. Positive, immutable details
  -- can never be appended beyond a reconciled count or sum.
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
CREATE TRIGGER ai_revenue_detail_insert_guard AFTER INSERT ON save_finance_ai_revenue_details
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION check_ai_revenue_detail_insert();

CREATE FUNCTION check_ai_revenue_individual_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows
    WHERE source_type IN ('tv.initial-catalog','sponsor.initial-catalog') ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI revenue save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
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
CREATE TRIGGER ai_revenue_individual_insert_guard AFTER INSERT ON save_finance_obligations
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION check_ai_revenue_individual_insert();

CREATE FUNCTION validate_ai_revenue_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE group_row save_finance_ai_revenue_groups%ROWTYPE;
DECLARE obligation_row save_finance_obligations%ROWTYPE;
DECLARE actual_count integer;
DECLARE actual_sum numeric;
BEGIN
  SELECT * INTO group_row FROM save_finance_ai_revenue_groups
   WHERE account_id=NEW.account_id AND save_id=NEW.save_id
     AND group_obligation_id=NEW.group_obligation_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO obligation_row FROM save_finance_obligations
   WHERE account_id=NEW.account_id AND save_id=NEW.save_id
     AND obligation_id=NEW.group_obligation_id;
  IF NOT FOUND OR obligation_row.source_type IS DISTINCT FROM 'revenue.ai-catalog-group'
    OR obligation_row.direction IS DISTINCT FROM 'receivable'
    OR obligation_row.counterparty_type IS DISTINCT FROM 'organization'
    OR obligation_row.club_id IS DISTINCT FROM group_row.club_id
    OR obligation_row.category IS DISTINCT FROM 'receitas_ia'
    OR obligation_row.due_date IS DISTINCT FROM group_row.due_date
    OR obligation_row.source_sha256 IS DISTINCT FROM group_row.source_sha256
    OR obligation_row.amount_cents IS DISTINCT FROM group_row.expected_amount_cents THEN
    RAISE EXCEPTION 'AI revenue group does not match its financial obligation' USING ERRCODE='23514';
  END IF;
  SELECT count(*)::int,sum(amount_cents)::numeric INTO actual_count,actual_sum
    FROM save_finance_ai_revenue_details WHERE account_id=NEW.account_id AND save_id=NEW.save_id
      AND group_obligation_id=NEW.group_obligation_id;
  IF actual_count IS DISTINCT FROM group_row.expected_count
    OR actual_sum IS DISTINCT FROM group_row.expected_amount_cents::numeric THEN
    RAISE EXCEPTION 'AI revenue detail count or amount does not reconcile' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER ai_revenue_group_consistent
  AFTER INSERT ON save_finance_ai_revenue_groups DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_ai_revenue_group();

CREATE FUNCTION require_ai_revenue_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM save_finance_ai_revenue_groups g
      WHERE g.account_id=NEW.account_id AND g.save_id=NEW.save_id
        AND g.group_obligation_id=NEW.obligation_id) THEN
    RAISE EXCEPTION 'AI revenue obligation requires reconciled detail group' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER ai_revenue_obligation_group_required
  AFTER INSERT ON save_finance_obligations DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.source_type='revenue.ai-catalog-group')
  EXECUTE FUNCTION require_ai_revenue_group();

GRANT SELECT,INSERT ON save_finance_ai_revenue_groups,save_finance_ai_revenue_details TO futebas_app;
REVOKE ALL ON FUNCTION stamp_ai_revenue_group(),protect_ai_revenue_record(),
  check_ai_revenue_detail_insert(),check_ai_revenue_individual_insert(),
  validate_ai_revenue_group(),require_ai_revenue_group() FROM PUBLIC,futebas_app;
