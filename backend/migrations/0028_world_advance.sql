CREATE TABLE save_world_advance_jobs (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  request_key text NOT NULL CHECK (length(request_key) BETWEEN 1 AND 200),
  requested_revision bigint NOT NULL CHECK (requested_revision >= 0),
  origin_date date NOT NULL,
  target_date date NOT NULL CHECK (target_date > origin_date),
  cursor_date date NOT NULL,
  processing_date date,
  status text NOT NULL CHECK (status IN ('accepted','running','completed','manual_stop','recoverable','diagnostic')),
  stop_match_id text,
  failure_code text,
  lease_owner uuid,
  lease_until timestamptz,
  steps integer NOT NULL DEFAULT 0 CHECK (steps >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (account_id, save_id, request_key),
  FOREIGN KEY (account_id, save_id) REFERENCES saves(account_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX save_world_advance_one_active_idx ON save_world_advance_jobs(account_id, save_id)
  WHERE status IN ('accepted','running','recoverable','diagnostic');
CREATE INDEX save_world_advance_claim_idx ON save_world_advance_jobs(status, lease_until, updated_at, id)
  WHERE status IN ('accepted','running','recoverable');

CREATE TABLE save_contract_expiry_alerts (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  occurrence_id text NOT NULL,
  term_key text NOT NULL,
  threshold_date date NOT NULL,
  ends_on date NOT NULL,
  created_game_date date NOT NULL,
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (account_id, save_id, occurrence_id, term_key),
  FOREIGN KEY (account_id, save_id) REFERENCES saves(account_id, id) ON DELETE CASCADE
);
CREATE INDEX save_contract_expiry_alerts_active_idx ON save_contract_expiry_alerts(account_id, save_id, active, threshold_date);

GRANT SELECT, INSERT, UPDATE ON save_world_advance_jobs, save_contract_expiry_alerts TO futebas_app;
