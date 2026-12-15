CREATE TABLE save_finance_recurring_schedule_progress (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  competence date NOT NULL CHECK (EXTRACT(DAY FROM competence) = 1),
  cursor_club_id text,
  completed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id),
  FOREIGN KEY (account_id, save_id) REFERENCES saves(account_id, id) ON DELETE CASCADE
);
GRANT SELECT, INSERT, UPDATE ON save_finance_recurring_schedule_progress TO futebas_app;
