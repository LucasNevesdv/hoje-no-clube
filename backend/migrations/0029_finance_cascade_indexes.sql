-- The child-side foreign keys are checked once per parent row during a save
-- cascade. Without these indexes, removing a save with a full official
-- financial schedule repeatedly scans its obligations and events.
CREATE INDEX save_finance_obligations_created_event_fk_idx
  ON save_finance_obligations (account_id, save_id, created_event_id);

CREATE INDEX save_finance_transactions_command_fk_idx
  ON save_finance_transactions (account_id, save_id, command_id);

CREATE INDEX events_command_fk_idx
  ON events (account_id, save_id, command_id);
