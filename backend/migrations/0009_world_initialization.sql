CREATE TABLE save_world_initializations (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  selected_club_id text NOT NULL,
  requested_event_id uuid NOT NULL,
  random_seed bytea NOT NULL CHECK (octet_length(random_seed) = 32),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'failed', 'completed', 'cancelled')),
  stage text NOT NULL DEFAULT 'world'
    CHECK (stage IN ('world', 'clubs', 'players', 'chosen_contracts', 'other_contracts', 'verify', 'publish', 'done')),
  cursor_id text,
  lease_owner uuid,
  lease_expires_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  failure_code text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id),
  FOREIGN KEY (account_id, save_id)
    REFERENCES saves (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, save_id, requested_event_id)
    REFERENCES events (account_id, save_id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, selected_club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE RESTRICT,
  CHECK (
    (status = 'running' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL) OR
    (status <> 'running' AND lease_owner IS NULL AND lease_expires_at IS NULL)
  ),
  CHECK ((status = 'failed') = (failure_code IS NOT NULL))
);

CREATE INDEX save_world_initializations_claim_idx
  ON save_world_initializations (status, lease_expires_at, created_at);

CREATE TABLE save_worlds (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  selected_club_id text NOT NULL,
  world_date date NOT NULL,
  world_date_precision text NOT NULL CHECK (world_date_precision IN ('month_anchor', 'exact')),
  random_seed bytea NOT NULL CHECK (octet_length(random_seed) = 32),
  status text NOT NULL CHECK (status IN ('building', 'ready')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  initialized_at timestamptz,
  PRIMARY KEY (account_id, save_id),
  FOREIGN KEY (account_id, save_id)
    REFERENCES saves (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, selected_club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE RESTRICT,
  CHECK ((status = 'ready') = (initialized_at IS NOT NULL))
);

CREATE TABLE save_world_division_states (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  division_id text NOT NULL,
  source_sha256 text NOT NULL,
  competition_season text NOT NULL,
  calendar_type text NOT NULL CHECK (calendar_type IN ('annual', 'crossed', 'unknown')),
  season_start_date date,
  world_date date NOT NULL,
  temporal_state text NOT NULL CHECK (temporal_state IN ('upcoming', 'in_progress', 'unconfigured')),
  history_origin text NOT NULL DEFAULT 'catalog_reference'
    CHECK (history_origin IN ('catalog_reference', 'simulated')),
  played_matches integer NOT NULL DEFAULT 0 CHECK (played_matches >= 0),
  PRIMARY KEY (account_id, save_id, division_id),
  FOREIGN KEY (account_id, save_id)
    REFERENCES save_worlds (account_id, save_id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, division_id)
    REFERENCES catalog_divisions (source_sha256, id) ON DELETE RESTRICT,
  CHECK (
    (temporal_state = 'unconfigured' AND season_start_date IS NULL) OR
    (temporal_state <> 'unconfigured' AND season_start_date IS NOT NULL)
  ),
  CHECK (history_origin <> 'catalog_reference' OR played_matches = 0)
);

CREATE TABLE save_world_clubs (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  club_id text NOT NULL,
  source_sha256 text NOT NULL,
  balance_cents bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, club_id),
  FOREIGN KEY (account_id, save_id)
    REFERENCES save_worlds (account_id, save_id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE RESTRICT
);

CREATE TABLE save_world_players (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  occurrence_id text NOT NULL,
  source_sha256 text NOT NULL,
  person_id uuid NOT NULL,
  club_id text,
  age_years integer CHECK (age_years BETWEEN 0 AND 120),
  age_basis text NOT NULL CHECK (age_basis IN ('birth_date', 'base_age_2026_estimate', 'unknown')),
  base_state jsonb NOT NULL,
  evolution_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, occurrence_id),
  FOREIGN KEY (account_id, save_id)
    REFERENCES save_worlds (account_id, save_id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, occurrence_id)
    REFERENCES catalog_players (source_sha256, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, save_id, club_id)
    REFERENCES save_world_clubs (account_id, save_id, club_id) ON DELETE RESTRICT
);

CREATE INDEX save_world_players_club_idx
  ON save_world_players (account_id, save_id, club_id, occurrence_id);

CREATE TABLE save_world_player_contracts (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  occurrence_id text NOT NULL,
  club_id text NOT NULL,
  years_remaining smallint NOT NULL CHECK (years_remaining BETWEEN 1 AND 4),
  monthly_salary_cents bigint NOT NULL CHECK (monthly_salary_cents >= 0),
  assignment_kind text NOT NULL
    CHECK (assignment_kind IN ('chosen-club-even-split', 'chosen-club-odd-split', 'other-club-draw')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, occurrence_id),
  FOREIGN KEY (account_id, save_id, occurrence_id)
    REFERENCES save_world_players (account_id, save_id, occurrence_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, save_id, club_id)
    REFERENCES save_world_clubs (account_id, save_id, club_id) ON DELETE RESTRICT
);

GRANT SELECT, INSERT, UPDATE, DELETE ON
  save_world_initializations,
  save_worlds,
  save_world_division_states,
  save_world_clubs,
  save_world_players,
  save_world_player_contracts
TO futebas_app;
