SET LOCAL lock_timeout = '5s';

-- The header is validated when inserted. Once committed, neither its postings nor
-- its fields may be replaced while the save exists. Deleting the save may cascade.
CREATE FUNCTION protect_save_finance_ledger() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'finance ledger is append-only' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM saves WHERE account_id = OLD.account_id AND id = OLD.save_id) THEN
    RAISE EXCEPTION 'finance ledger is retained for audit' USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER save_finance_transactions_append_only
  BEFORE UPDATE OR DELETE ON save_finance_transactions
  FOR EACH ROW EXECUTE FUNCTION protect_save_finance_ledger();

CREATE TRIGGER save_finance_entries_append_only
  BEFORE UPDATE OR DELETE ON save_finance_entries
  FOR EACH ROW EXECUTE FUNCTION protect_save_finance_ledger();

ALTER TABLE save_finance_entries
  ADD CONSTRAINT save_finance_entries_two_slots CHECK (entry_number IN (1, 2)) NOT VALID;
ALTER TABLE save_finance_entries VALIDATE CONSTRAINT save_finance_entries_two_slots;

REVOKE UPDATE, DELETE, TRUNCATE ON save_finance_transactions, save_finance_entries FROM futebas_app;
REVOKE ALL ON FUNCTION protect_save_finance_ledger() FROM PUBLIC, futebas_app;
