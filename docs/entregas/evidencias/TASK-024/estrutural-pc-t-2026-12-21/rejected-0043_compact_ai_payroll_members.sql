SET LOCAL lock_timeout = '5s';

-- Existing saves retain their immutable per-member detail rows. New groups
-- store the same individual economic facts in one immutable JSONB array.
ALTER TABLE save_finance_ai_payroll_groups
  ADD COLUMN members jsonb,
  ADD COLUMN origin_keys text[];
ALTER TABLE save_finance_ai_payroll_groups
  ADD CONSTRAINT ai_payroll_members_array CHECK (members IS NULL OR jsonb_typeof(members)='array');
CREATE INDEX save_finance_ai_payroll_groups_origin_keys_gin
  ON save_finance_ai_payroll_groups USING gin (origin_keys);

CREATE OR REPLACE FUNCTION stamp_ai_payroll_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE selected_club text;
DECLARE member jsonb;
DECLARE member_type text;
DECLARE member_id text;
DECLARE member_beneficiary text;
DECLARE member_name text;
DECLARE member_amount numeric;
DECLARE member_installment integer;
DECLARE member_count integer := 0;
DECLARE member_sum numeric := 0;
DECLARE keys text[] := ARRAY[]::text[];
BEGIN
  SELECT w.selected_club_id INTO selected_club FROM public.save_worlds w
   WHERE w.account_id=NEW.account_id AND w.save_id=NEW.save_id;
  IF selected_club IS NULL OR selected_club=NEW.club_id THEN
    RAISE EXCEPTION 'AI payroll group must belong to a non-controlled club' USING ERRCODE='23514';
  END IF;
  NEW.created_xid := pg_current_xact_id();
  IF NEW.members IS NULL THEN
    NEW.origin_keys := NULL;
    RETURN NEW;
  END IF;
  IF jsonb_typeof(NEW.members)<>'array' OR jsonb_array_length(NEW.members)=0 THEN
    RAISE EXCEPTION 'AI payroll compact members must be a nonempty array' USING ERRCODE='23514';
  END IF;
  FOR member IN SELECT value FROM jsonb_array_elements(NEW.members) LOOP
    IF jsonb_typeof(member)<>'object' OR
       jsonb_typeof(member->'sourceType') IS DISTINCT FROM 'string' OR
       jsonb_typeof(member->'sourceId') IS DISTINCT FROM 'string' OR
       jsonb_typeof(member->'beneficiaryId') IS DISTINCT FROM 'string' OR
       jsonb_typeof(member->'beneficiaryName') IS DISTINCT FROM 'string' OR
       jsonb_typeof(member->'amountCents') IS DISTINCT FROM 'string' OR
       jsonb_typeof(member->'originFingerprint') IS DISTINCT FROM 'string' OR
       jsonb_typeof(member->'installmentNumber') IS DISTINCT FROM 'number' OR
       (SELECT count(*) FROM jsonb_object_keys(member))<>7 THEN
      RAISE EXCEPTION 'AI payroll compact member has invalid fields' USING ERRCODE='23514';
    END IF;
    member_type := member->>'sourceType';
    member_id := member->>'sourceId';
    member_beneficiary := member->>'beneficiaryId';
    member_name := member->>'beneficiaryName';
    IF (member_type='salary.player' AND NEW.category<>'salario_jogadores') OR
       (member_type='salary.staff' AND NEW.category<>'salario_funcionarios') OR
       member_type NOT IN ('salary.player','salary.staff') OR
       member_id='' OR length(member_id)>200 OR
       member_beneficiary='' OR length(member_beneficiary)>200 OR
       member_name='' OR length(member_name)>200 OR
       (member->>'originFingerprint') !~ '^[0-9a-f]{64}$' OR
       (member->>'amountCents') !~ '^[1-9][0-9]*$' OR
       (member->>'installmentNumber') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'AI payroll compact member does not match group' USING ERRCODE='23514';
    END IF;
    member_amount := (member->>'amountCents')::numeric;
    IF member_amount>9223372036854775807 THEN
      RAISE EXCEPTION 'AI payroll compact amount exceeds bigint' USING ERRCODE='23514';
    END IF;
    member_installment := (member->>'installmentNumber')::integer;
    IF member_installment<1 OR member_installment>32767 THEN
      RAISE EXCEPTION 'AI payroll compact installment is invalid' USING ERRCODE='23514';
    END IF;
    member_count := member_count+1;
    member_sum := member_sum+member_amount;
    keys := array_append(keys,jsonb_build_array(member_type,member_id,member_installment)::text);
  END LOOP;
  IF member_count IS DISTINCT FROM NEW.expected_count OR
     member_sum IS DISTINCT FROM NEW.expected_amount_cents::numeric OR
     (SELECT count(DISTINCT k) FROM unnest(keys) AS key_rows(k))<>member_count THEN
    RAISE EXCEPTION 'AI payroll compact count, sum or origins do not reconcile' USING ERRCODE='23514';
  END IF;
  NEW.origin_keys := keys;
  RETURN NEW;
END;
$$;

-- The save row lock serializes compact, legacy-detail and individual-origin
-- inserts in either order. The array GIN index checks intersections by save.
CREATE FUNCTION check_ai_payroll_compact_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE save_key record;
DECLARE new_group record;
DECLARE prior_seqscan text;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows
    WHERE members IS NOT NULL ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM public.saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI payroll save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  prior_seqscan := current_setting('enable_seqscan');
  PERFORM set_config('enable_seqscan','off',true);
  FOR new_group IN SELECT account_id,save_id,group_obligation_id,origin_keys
    FROM changed_rows WHERE members IS NOT NULL LOOP
    IF EXISTS (
      SELECT 1 FROM public.save_finance_ai_payroll_groups g
       WHERE g.origin_keys && new_group.origin_keys AND g.account_id=new_group.account_id
         AND g.save_id=new_group.save_id
         AND g.group_obligation_id<>new_group.group_obligation_id
    ) THEN
      RAISE EXCEPTION 'AI payroll compact origin already belongs to another group' USING ERRCODE='23505';
    END IF;
  END LOOP;
  PERFORM set_config('enable_seqscan',prior_seqscan,true);
  IF EXISTS (
    SELECT 1 FROM changed_rows n JOIN public.save_finance_ai_payroll_details d
      ON d.account_id=n.account_id AND d.save_id=n.save_id
    WHERE n.members IS NOT NULL AND n.origin_keys @>
      ARRAY[jsonb_build_array(d.source_type,d.source_id,d.installment_number)::text]
  ) THEN
    RAISE EXCEPTION 'AI payroll compact origin already exists as legacy detail' USING ERRCODE='23505';
  END IF;
  IF EXISTS (
    SELECT 1 FROM changed_rows n JOIN public.save_finance_obligations o
      ON o.account_id=n.account_id AND o.save_id=n.save_id
    WHERE n.members IS NOT NULL AND o.source_type IN ('salary.player','salary.staff')
      AND n.origin_keys @> ARRAY[jsonb_build_array(o.source_type,o.source_id,o.installment_number)::text]
  ) THEN
    RAISE EXCEPTION 'AI payroll compact origin already exists as individual obligation' USING ERRCODE='23505';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER ai_payroll_compact_insert_guard
  AFTER INSERT ON save_finance_ai_payroll_groups
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION check_ai_payroll_compact_insert();

CREATE OR REPLACE FUNCTION check_ai_payroll_detail_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM public.saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI payroll save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM changed_rows d
    LEFT JOIN public.save_finance_ai_payroll_groups g ON g.account_id=d.account_id AND g.save_id=d.save_id
      AND g.group_obligation_id=d.group_obligation_id
    WHERE g.group_obligation_id IS NULL OR g.members IS NOT NULL OR
      g.created_xid<>pg_current_xact_id() OR
      g.club_id IS DISTINCT FROM d.club_id OR g.category IS DISTINCT FROM d.category OR
      g.due_date IS DISTINCT FROM d.due_date
  ) THEN
    RAISE EXCEPTION 'AI payroll detail does not belong to a legacy group created in this transaction'
      USING ERRCODE='23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM changed_rows d JOIN public.save_finance_obligations o
      ON o.account_id=d.account_id AND o.save_id=d.save_id
     AND o.source_type=d.source_type AND o.source_id=d.source_id
     AND o.installment_number=d.installment_number
  ) THEN
    RAISE EXCEPTION 'AI payroll origin already exists as an individual obligation' USING ERRCODE='23505';
  END IF;
  IF EXISTS (
    SELECT 1 FROM changed_rows d JOIN public.save_finance_ai_payroll_groups g
      ON g.account_id=d.account_id AND g.save_id=d.save_id
     AND g.members IS NOT NULL
     AND g.origin_keys @> ARRAY[jsonb_build_array(d.source_type,d.source_id,d.installment_number)::text]
  ) THEN
    RAISE EXCEPTION 'AI payroll origin already exists in compact group' USING ERRCODE='23505';
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION check_ai_payroll_individual_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows
    WHERE source_type IN ('salary.player','salary.staff') ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM public.saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI payroll save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM changed_rows o JOIN public.save_finance_ai_payroll_details d
      ON d.account_id=o.account_id AND d.save_id=o.save_id
     AND d.source_type=o.source_type AND d.source_id=o.source_id
     AND d.installment_number=o.installment_number
    WHERE o.source_type IN ('salary.player','salary.staff')
  ) THEN
    RAISE EXCEPTION 'salary origin already exists in an AI payroll group' USING ERRCODE='23505';
  END IF;
  IF EXISTS (
    SELECT 1 FROM changed_rows o JOIN public.save_finance_ai_payroll_groups g
      ON g.account_id=o.account_id AND g.save_id=o.save_id
     AND g.members IS NOT NULL
     AND g.origin_keys @> ARRAY[jsonb_build_array(o.source_type,o.source_id,o.installment_number)::text]
    WHERE o.source_type IN ('salary.player','salary.staff')
  ) THEN
    RAISE EXCEPTION 'salary origin already exists in a compact AI payroll group' USING ERRCODE='23505';
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION validate_ai_payroll_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE group_row public.save_finance_ai_payroll_groups%ROWTYPE;
DECLARE obligation_row public.save_finance_obligations%ROWTYPE;
DECLARE actual_count integer;
DECLARE actual_sum numeric;
BEGIN
  SELECT * INTO group_row FROM public.save_finance_ai_payroll_groups
   WHERE account_id=NEW.account_id AND save_id=NEW.save_id
     AND group_obligation_id=NEW.group_obligation_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO obligation_row FROM public.save_finance_obligations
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
    FROM public.save_finance_ai_payroll_details WHERE account_id=NEW.account_id AND save_id=NEW.save_id
      AND group_obligation_id=NEW.group_obligation_id;
  IF group_row.members IS NULL THEN
    IF actual_count IS DISTINCT FROM group_row.expected_count OR
       actual_sum IS DISTINCT FROM group_row.expected_amount_cents::numeric THEN
      RAISE EXCEPTION 'AI payroll detail count or amount does not reconcile' USING ERRCODE='23514';
    END IF;
  ELSIF actual_count<>0 OR jsonb_array_length(group_row.members)<>group_row.expected_count OR
       cardinality(group_row.origin_keys)<>group_row.expected_count OR
       (SELECT sum((member->>'amountCents')::numeric) FROM jsonb_array_elements(group_row.members) AS member)
         IS DISTINCT FROM group_row.expected_amount_cents::numeric THEN
    RAISE EXCEPTION 'AI payroll compact detail count or amount does not reconcile' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION check_ai_payroll_compact_insert() FROM PUBLIC,futebas_app;
REVOKE ALL ON FUNCTION stamp_ai_payroll_group(),check_ai_payroll_detail_insert(),
  check_ai_payroll_individual_insert(),validate_ai_payroll_group() FROM PUBLIC,futebas_app;
