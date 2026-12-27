SET LOCAL lock_timeout = '5s';

-- A shared trigger serves group and detail tables. Branch by table before
-- reading group-only columns from OLD/NEW; AND does not make that access safe.
CREATE OR REPLACE FUNCTION protect_ai_payroll_record() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE salary_epoch bigint; DECLARE club_epoch bigint;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF TG_TABLE_NAME='save_finance_ai_payroll_groups' THEN
      IF (NEW.account_id,NEW.save_id,NEW.group_obligation_id,NEW.source_sha256,NEW.club_id,
          NEW.category,NEW.competence,NEW.due_date,NEW.expected_count,NEW.expected_amount_cents,
          NEW.created_xid,NEW.details_mode,NEW.control_epoch,NEW.prepared_input_epoch)
         IS NOT DISTINCT FROM
         (OLD.account_id,OLD.save_id,OLD.group_obligation_id,OLD.source_sha256,OLD.club_id,
          OLD.category,OLD.competence,OLD.due_date,OLD.expected_count,OLD.expected_amount_cents,
          OLD.created_xid,OLD.details_mode,OLD.control_epoch,OLD.prepared_input_epoch) THEN
        IF OLD.created_xid=pg_current_xact_id() AND OLD.details_mode='individual'
           AND NEW.posting_state=OLD.posting_state
           AND OLD.inserted_detail_count IS NOT NULL AND OLD.inserted_detail_amount_cents IS NOT NULL
           AND NEW.inserted_detail_count IS NOT NULL AND NEW.inserted_detail_amount_cents IS NOT NULL
           AND NEW.inserted_detail_count>OLD.inserted_detail_count
           AND NEW.inserted_detail_amount_cents>OLD.inserted_detail_amount_cents
           AND NEW.inserted_detail_count<=NEW.expected_count
           AND NEW.inserted_detail_amount_cents<=NEW.expected_amount_cents THEN RETURN NEW; END IF;
        IF OLD.posting_state='pending' AND NEW.posting_state='posted'
           AND NEW.inserted_detail_count IS NOT DISTINCT FROM OLD.inserted_detail_count
           AND NEW.inserted_detail_amount_cents IS NOT DISTINCT FROM OLD.inserted_detail_amount_cents
           AND OLD.inserted_detail_count=OLD.expected_count
           AND OLD.inserted_detail_amount_cents=OLD.expected_amount_cents THEN
          SELECT s.salary_input_epoch,s.control_epoch INTO salary_epoch,club_epoch FROM saves s
           WHERE s.account_id=OLD.account_id AND s.id=OLD.save_id FOR UPDATE;
          IF salary_epoch=OLD.prepared_input_epoch AND club_epoch=OLD.control_epoch THEN RETURN NEW; END IF;
        END IF;
      END IF;
    END IF;
    RAISE EXCEPTION 'AI payroll audit rows are immutable or preparation is stale' USING ERRCODE='55000';
  END IF;

  IF TG_TABLE_NAME='save_finance_ai_payroll_groups' THEN
    IF OLD.posting_state='pending' THEN RETURN OLD; END IF;
  ELSIF TG_TABLE_NAME='save_finance_ai_payroll_details' THEN
    IF EXISTS (SELECT 1 FROM save_finance_ai_payroll_groups g
      WHERE g.account_id=OLD.account_id AND g.save_id=OLD.save_id
        AND g.group_obligation_id=OLD.group_obligation_id AND g.posting_state='pending')
    THEN RETURN OLD; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
    RAISE EXCEPTION 'AI payroll audit rows are retained for audit' USING ERRCODE='55000';
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION protect_ai_payroll_record() FROM PUBLIC,futebas_app;
