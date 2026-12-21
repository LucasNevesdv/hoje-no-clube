SET LOCAL lock_timeout = '5s';

-- The direct cascade is required for delete ordering. The apparently redundant
-- route through save_finance_openings can encounter the RESTRICT counterparty
-- FK before it reaches the obligation row during a save cascade.
ALTER TABLE save_finance_obligations
  ADD CONSTRAINT save_finance_obligations_account_id_save_id_fkey
  FOREIGN KEY (account_id, save_id) REFERENCES saves (account_id, id)
  ON DELETE CASCADE NOT VALID;
ALTER TABLE save_finance_obligations
  VALIDATE CONSTRAINT save_finance_obligations_account_id_save_id_fkey;
