-- Effective dated contracts supplied by future transfer/staff modules. Initial
-- player contracts are resolved from the immutable world seed and career origin.
CREATE TABLE save_finance_salary_terms (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  term_id text NOT NULL CHECK (length(btrim(term_id)) BETWEEN 1 AND 200),
  kind text NOT NULL CHECK (kind IN ('player', 'staff')),
  subject_id text NOT NULL CHECK (length(btrim(subject_id)) BETWEEN 1 AND 200),
  subject_name text NOT NULL CHECK (length(btrim(subject_name)) BETWEEN 1 AND 200),
  club_id text NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  monthly_salary_cents bigint NOT NULL CHECK (monthly_salary_cents >= 0),
  source_type text NOT NULL CHECK (length(btrim(source_type)) BETWEEN 1 AND 100),
  source_id text NOT NULL CHECK (length(btrim(source_id)) BETWEEN 1 AND 200),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, term_id),
  UNIQUE (account_id, save_id, kind, subject_id, starts_on),
  FOREIGN KEY (account_id, save_id) REFERENCES saves(account_id, id) ON DELETE CASCADE,
  CHECK (ends_on > starts_on)
);
CREATE INDEX save_finance_salary_terms_active_idx
  ON save_finance_salary_terms (account_id, save_id, club_id, starts_on, ends_on);
CREATE INDEX save_finance_salary_terms_subject_idx
  ON save_finance_salary_terms (account_id, save_id, kind, subject_id, starts_on);

-- An explicit exit ends the initial contract without removing prior debts.
CREATE TABLE save_finance_salary_cuts (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('player', 'staff')),
  subject_id text NOT NULL,
  effective_on date NOT NULL,
  source_type text NOT NULL,
  source_id text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, kind, subject_id, effective_on),
  FOREIGN KEY (account_id, save_id) REFERENCES saves(account_id, id) ON DELETE CASCADE
);

CREATE TABLE save_finance_recurring_progress (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  competence date NOT NULL CHECK (EXTRACT(DAY FROM competence) = 1),
  cursor_club_id text,
  completed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id),
  FOREIGN KEY (account_id, save_id) REFERENCES saves(account_id, id) ON DELETE CASCADE
);

GRANT SELECT, INSERT ON save_finance_salary_terms, save_finance_salary_cuts TO futebas_app;
GRANT SELECT, INSERT, UPDATE ON save_finance_recurring_progress TO futebas_app;
