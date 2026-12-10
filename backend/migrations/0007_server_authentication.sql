CREATE TABLE account_credentials (
  account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  login text NOT NULL,
  login_normalized text NOT NULL UNIQUE
    CHECK (length(login_normalized) BETWEEN 3 AND 64),
  password_hash text NOT NULL
    CHECK (length(password_hash) BETWEEN 20 AND 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  password_changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE auth_sessions (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX auth_sessions_account_expiry_idx
  ON auth_sessions (account_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE auth_login_attempts (
  key_hash text PRIMARY KEY CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  failure_count integer NOT NULL CHECK (failure_count > 0),
  window_started_at timestamptz NOT NULL,
  blocked_until timestamptz
);

GRANT SELECT ON account_credentials TO futebas_app;
GRANT SELECT, INSERT, UPDATE ON auth_sessions TO futebas_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON auth_login_attempts TO futebas_app;
