SET LOCAL lock_timeout = '5s';

-- The unique constraint already has exactly this key and can serve the same scan.
DROP INDEX events_save_sequence_idx;

-- Preserve each direct FK unless the complete cascade path is still present.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname='events_account_id_save_id_command_id_fkey'
      AND conrelid='events'::regclass AND confrelid='command_receipts'::regclass AND confdeltype='c'
  ) AND EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname='command_receipts_account_id_save_id_fkey'
      AND conrelid='command_receipts'::regclass AND confrelid='saves'::regclass AND confdeltype='c'
  ) THEN
    ALTER TABLE events DROP CONSTRAINT events_account_id_save_id_fkey;
  ELSE
    RAISE NOTICE 'events to saves direct FK retained: cascade path unavailable';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname='save_finance_transactions_account_id_save_id_command_id_fkey'
      AND conrelid='save_finance_transactions'::regclass AND confrelid='command_receipts'::regclass AND confdeltype='c'
  ) AND EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname='command_receipts_account_id_save_id_fkey'
      AND conrelid='command_receipts'::regclass AND confrelid='saves'::regclass AND confdeltype='c'
  ) THEN
    ALTER TABLE save_finance_transactions DROP CONSTRAINT save_finance_transactions_account_id_save_id_fkey;
  ELSE
    RAISE NOTICE 'transactions to saves direct FK retained: cascade path unavailable';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname='save_finance_obligations_account_id_save_id_club_id_fkey'
      AND conrelid='save_finance_obligations'::regclass AND confrelid='save_finance_openings'::regclass AND confdeltype='c'
  ) AND EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname='save_finance_openings_account_id_save_id_fkey'
      AND conrelid='save_finance_openings'::regclass AND confrelid='saves'::regclass AND confdeltype='c'
  ) THEN
    ALTER TABLE save_finance_obligations DROP CONSTRAINT save_finance_obligations_account_id_save_id_fkey;
  ELSE
    RAISE NOTICE 'obligations to saves direct FK retained: cascade path unavailable';
  END IF;
END;
$$;

CREATE INDEX save_finance_entries_club_account_cover_idx
  ON save_finance_entries (account_id, save_id, club_id, account_code)
  INCLUDE (amount_cents);
DROP INDEX save_finance_entries_club_account_idx;

CREATE INDEX save_finance_obligations_open_due_idx
  ON save_finance_obligations (account_id, save_id, due_date)
  WHERE state IN ('scheduled', 'overdue');
