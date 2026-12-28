-- QA CANDIDATE ONLY. Do not put in backend/migrations or run on preserved DB.
-- This file is applied reversibly on verified, empty QA5433 by qa-e4e-fk-proxy.mjs.
SET LOCAL lock_timeout = '5s';

-- The existing AFTER INSERT statement validator checks same-transaction parent,
-- metadata, cross-form origins and upper count/sum. The deferred group header
-- validator still enforces exact count/sum at COMMIT. Preserve both validators.
-- Give both insertion directions a real row UPDATE: FOR UPDATE alone does not
-- make a stale REPEATABLE READ snapshot observe a concurrently committed origin.
CREATE TABLE save_finance_ai_origin_guard (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  version bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id,save_id),
  FOREIGN KEY (account_id,save_id) REFERENCES saves(account_id,id) ON DELETE CASCADE
);

CREATE FUNCTION touch_save_finance_ai_origin_guard(p_account_id uuid,p_save_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  INSERT INTO save_finance_ai_origin_guard(account_id,save_id)
    SELECT p_account_id,p_save_id FROM saves
     WHERE account_id=p_account_id AND id=p_save_id
  ON CONFLICT (account_id,save_id) DO UPDATE
    SET version=save_finance_ai_origin_guard.version;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AI payroll save is missing' USING ERRCODE='23503';
  END IF;
END;
$$;

CREATE FUNCTION touch_ai_payroll_detail_statement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows
    ORDER BY account_id,save_id LOOP
    PERFORM touch_save_finance_ai_origin_guard(save_key.account_id,save_key.save_id);
  END LOOP;
  RETURN NULL;
END;
$$;
CREATE TRIGGER aa_ai_payroll_detail_rr_guard
  AFTER INSERT ON save_finance_ai_payroll_details
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION touch_ai_payroll_detail_statement();

CREATE FUNCTION touch_ai_payroll_individual_statement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows
    WHERE source_type IN ('salary.player','salary.staff')
    ORDER BY account_id,save_id LOOP
    PERFORM touch_save_finance_ai_origin_guard(save_key.account_id,save_key.save_id);
  END LOOP;
  RETURN NULL;
END;
$$;
CREATE TRIGGER aa_ai_payroll_individual_rr_guard
  AFTER INSERT ON save_finance_obligations
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT
  EXECUTE FUNCTION touch_ai_payroll_individual_statement();

-- The original FK action removed details when the group cascaded on save
-- deletion. Direct group DELETE remains forbidden by protect_ai_payroll_record.
-- During account/save CASCADE the save row is absent and this statement trigger
-- performs the same cleanup. A missing parent can never be inserted because
-- check_ai_payroll_detail_insert checks the parent in the same transaction.
CREATE FUNCTION delete_ai_payroll_details_after_group_cascade() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  DELETE FROM save_finance_ai_payroll_details d USING deleted_rows g
   WHERE d.account_id=g.account_id AND d.save_id=g.save_id
     AND d.group_obligation_id=g.group_obligation_id
     AND NOT EXISTS (SELECT 1 FROM saves s
       WHERE s.account_id=g.account_id AND s.id=g.save_id);
  RETURN NULL;
END;
$$;
CREATE TRIGGER ai_payroll_group_delete_details
  AFTER DELETE ON save_finance_ai_payroll_groups
  REFERENCING OLD TABLE AS deleted_rows FOR EACH STATEMENT
  EXECUTE FUNCTION delete_ai_payroll_details_after_group_cascade();

-- Without the FK, owner-side TRUNCATE of the header would orphan details.
-- The application role has no TRUNCATE privilege, but the database must also
-- reject an owner/restore path that bypasses row DELETE triggers.
CREATE FUNCTION reject_ai_payroll_group_truncate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'AI payroll groups cannot be truncated' USING ERRCODE='55000';
END;
$$;
CREATE TRIGGER ai_payroll_group_no_truncate
  BEFORE TRUNCATE ON save_finance_ai_payroll_groups
  FOR EACH STATEMENT EXECUTE FUNCTION reject_ai_payroll_group_truncate();

ALTER TABLE save_finance_ai_payroll_details
  DROP CONSTRAINT save_finance_ai_payroll_detai_account_id_save_id_group_obl_fkey;

REVOKE ALL ON save_finance_ai_origin_guard FROM PUBLIC,futebas_app;
REVOKE ALL ON FUNCTION touch_save_finance_ai_origin_guard(uuid,uuid),
  touch_ai_payroll_detail_statement(),touch_ai_payroll_individual_statement(),
  delete_ai_payroll_details_after_group_cascade(),
  reject_ai_payroll_group_truncate() FROM PUBLIC,futebas_app;
