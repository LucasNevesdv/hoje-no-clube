-- Daily settlement repeatedly aggregates only cash postings by club. A partial
-- covering index avoids scanning the expense/revenue half of the ledger.
SET LOCAL lock_timeout = '5s';

CREATE INDEX save_finance_entries_cash_balance_idx
  ON save_finance_entries (account_id,save_id,club_id)
  INCLUDE (amount_cents)
  WHERE account_code='cash';
