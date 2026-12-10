CREATE TABLE accounts (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE saves (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (account_id, id)
);

CREATE TABLE command_receipts (
  command_id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  command_type text NOT NULL CHECK (length(command_type) BETWEEN 1 AND 200),
  schema_version smallint NOT NULL CHECK (schema_version > 0),
  expected_revision bigint NOT NULL CHECK (expected_revision >= 0),
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  result jsonb NOT NULL DEFAULT 'null'::jsonb,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (account_id, save_id, idempotency_key),
  UNIQUE (account_id, save_id, command_id),
  FOREIGN KEY (account_id, save_id)
    REFERENCES saves (account_id, id)
    ON DELETE CASCADE
);

CREATE TABLE events (
  event_id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  command_id uuid NOT NULL,
  correlation_id uuid NOT NULL,
  aggregate_revision bigint NOT NULL CHECK (aggregate_revision > 0),
  event_index integer NOT NULL CHECK (event_index >= 0),
  event_type text NOT NULL CHECK (length(event_type) BETWEEN 1 AND 200),
  schema_version smallint NOT NULL CHECK (schema_version > 0),
  effective_game_date date,
  payload jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (account_id, save_id, event_id),
  UNIQUE (account_id, save_id, aggregate_revision, event_index),
  FOREIGN KEY (account_id, save_id)
    REFERENCES saves (account_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (account_id, save_id, command_id)
    REFERENCES command_receipts (account_id, save_id, command_id)
    ON DELETE CASCADE
);

CREATE INDEX events_save_sequence_idx
  ON events (account_id, save_id, aggregate_revision, event_index);

CREATE TABLE event_outbox (
  event_id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  queued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  dispatched_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  FOREIGN KEY (account_id, save_id, event_id)
    REFERENCES events (account_id, save_id, event_id)
    ON DELETE CASCADE
);

CREATE INDEX event_outbox_pending_idx
  ON event_outbox (queued_at, event_id)
  WHERE dispatched_at IS NULL;

GRANT USAGE ON SCHEMA public TO futebas_app;
GRANT SELECT, INSERT, UPDATE
  ON accounts, saves, command_receipts, event_outbox
  TO futebas_app;
GRANT SELECT, INSERT ON events TO futebas_app;
ALTER DEFAULT PRIVILEGES FOR ROLE futebas_migrator IN SCHEMA public
  GRANT SELECT, INSERT ON TABLES TO futebas_app;
