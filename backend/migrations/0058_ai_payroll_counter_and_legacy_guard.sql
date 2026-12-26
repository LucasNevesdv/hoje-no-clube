SET LOCAL lock_timeout = '5s';

-- A new runtime AI group must carry the approved individual audit detail.
-- The migrator may restore pre-existing aggregate groups without rewriting
-- their historical business facts. Runtime has no UPDATE or DELETE grant.
CREATE OR REPLACE FUNCTION stamp_ai_payroll_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE controlled_club text; DECLARE epoch_value bigint;
BEGIN
  IF NEW.details_mode<>'individual' AND session_user<>'futebas_migrator' THEN
    RAISE EXCEPTION 'New AI payroll groups require individual detail'
      USING ERRCODE='23514';
  END IF;
  SELECT s.current_club_id,s.control_epoch INTO controlled_club,epoch_value FROM saves s
   WHERE s.account_id=NEW.account_id AND s.id=NEW.save_id FOR UPDATE;
  IF controlled_club IS NULL OR controlled_club=NEW.club_id THEN
    RAISE EXCEPTION 'AI payroll group must belong to a non-controlled club' USING ERRCODE='23514';
  END IF;
  NEW.control_epoch := epoch_value;
  NEW.created_xid := pg_current_xact_id();
  NEW.inserted_detail_count := 0;
  NEW.inserted_detail_amount_cents := 0;
  RETURN NEW;
END;
$$;

-- Count/amount may change only while the header is being created and while
-- individual detail statements from that transaction are being inserted.
CREATE OR REPLACE FUNCTION protect_ai_payroll_record() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF TG_TABLE_NAME='save_finance_ai_payroll_groups'
       AND OLD.created_xid=pg_current_xact_id() AND OLD.details_mode='individual'
       AND (NEW.account_id,NEW.save_id,NEW.group_obligation_id,NEW.source_sha256,NEW.club_id,
         NEW.category,NEW.competence,NEW.due_date,NEW.expected_count,NEW.expected_amount_cents,
         NEW.created_xid,NEW.details_mode,NEW.control_epoch)
       IS NOT DISTINCT FROM
         (OLD.account_id,OLD.save_id,OLD.group_obligation_id,OLD.source_sha256,OLD.club_id,
         OLD.category,OLD.competence,OLD.due_date,OLD.expected_count,OLD.expected_amount_cents,
         OLD.created_xid,OLD.details_mode,OLD.control_epoch)
       AND OLD.inserted_detail_count IS NOT NULL AND OLD.inserted_detail_amount_cents IS NOT NULL
       AND NEW.inserted_detail_count IS NOT NULL AND NEW.inserted_detail_amount_cents IS NOT NULL
       AND NEW.inserted_detail_count > OLD.inserted_detail_count
       AND NEW.inserted_detail_amount_cents > OLD.inserted_detail_amount_cents
       AND NEW.inserted_detail_count <= NEW.expected_count
       AND NEW.inserted_detail_amount_cents <= NEW.expected_amount_cents THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'AI payroll audit rows are immutable' USING ERRCODE='55000';
  END IF;
  IF EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
    RAISE EXCEPTION 'AI payroll audit rows are retained for audit' USING ERRCODE='55000';
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION stamp_ai_payroll_group(),protect_ai_payroll_record()
  FROM PUBLIC,futebas_app;
