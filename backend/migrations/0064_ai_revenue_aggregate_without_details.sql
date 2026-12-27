SET LOCAL lock_timeout = '5s';

-- AI revenue has the same historical granularity as AI payroll: one amount
-- per club/competence, with no personal contract breakdown before takeover.
-- Existing groups keep their individual audit rows and their old mode.
ALTER TABLE save_finance_ai_revenue_groups ADD COLUMN details_mode text NOT NULL DEFAULT 'individual'
  CHECK (details_mode IN ('individual','aggregate'));

DO $$
DECLARE definition text; updated text;
BEGIN
  SELECT pg_get_functiondef('validate_ai_group_batch()'::regprocedure) INTO definition;
  IF position('g.expected_amount_cents,g.expected_count,h.club_id AS controlled_club_id_at_creation' IN definition)=0
    OR position('OR actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric' IN definition)=0 THEN
    RAISE EXCEPTION 'AI revenue group validator predecessor differs';
  END IF;
  updated := replace(definition,
    'g.expected_amount_cents,g.expected_count,h.club_id AS controlled_club_id_at_creation',
    'g.expected_amount_cents,g.expected_count,g.details_mode,h.club_id AS controlled_club_id_at_creation');
  updated := replace(updated,
    'OR actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric',
    'OR (details_mode=''individual'' AND (actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric))
       OR (details_mode=''aggregate'' AND actual_count<>0)');
  EXECUTE updated;
END;
$$;

-- Do not allow privileged repair paths to turn a posted group from aggregate
-- into individual mode while advancing detail counters.
DO $$
DECLARE definition text;
BEGIN
  SELECT pg_get_functiondef('protect_ai_revenue_record()'::regprocedure) INTO definition;
  IF position('NEW.expected_amount_cents,NEW.created_xid' IN definition)=0
    OR position('OLD.expected_amount_cents,OLD.created_xid' IN definition)=0 THEN
    RAISE EXCEPTION 'AI revenue protection predecessor differs';
  END IF;
  definition := replace(definition,'NEW.expected_amount_cents,NEW.created_xid',
    'NEW.expected_amount_cents,NEW.details_mode,NEW.created_xid');
  definition := replace(definition,'OLD.expected_amount_cents,OLD.created_xid',
    'OLD.expected_amount_cents,OLD.details_mode,OLD.created_xid');
  EXECUTE definition;
END;
$$;

-- New individual catalog revenue belongs to the managed club. A save which
-- already recorded individual AI revenue in this competence may finish that
-- legacy partial batch; an aggregate group never grants such an exemption.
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
         SELECT 1 FROM save_finance_obligations old
          WHERE old.account_id=o.account_id AND old.save_id=o.save_id
            AND old.club_id=o.club_id AND old.obligation_id<>o.obligation_id
            AND old.source_type IN ('tv.initial-catalog','sponsor.initial-catalog')
            AND date_trunc('month',old.due_date)=date_trunc('month',o.due_date))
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

REVOKE ALL ON FUNCTION validate_ai_group_batch(),protect_ai_revenue_record(),
  check_ai_revenue_individual_insert() FROM PUBLIC,futebas_app;
