ALTER TABLE saves
  ADD COLUMN world_base_version smallint NOT NULL DEFAULT 0 CHECK (world_base_version >= 0),
  ADD COLUMN rules_version smallint NOT NULL DEFAULT 1 CHECK (rules_version > 0),
  ADD COLUMN random_seed bytea CHECK (random_seed IS NULL OR octet_length(random_seed) = 32),
  ADD COLUMN world_model smallint NOT NULL DEFAULT 1 CHECK (world_model IN (1, 2));

UPDATE saves s
SET random_seed = COALESCE(
  s.random_seed,
  (SELECT j.random_seed FROM save_world_initializations j WHERE j.account_id=s.account_id AND j.save_id=s.id),
  (SELECT w.random_seed FROM save_worlds w WHERE w.account_id=s.account_id AND w.save_id=s.id),
  decode(md5(s.account_id::text || ':' || s.id::text) || md5('world:' || s.account_id::text || ':' || s.id::text), 'hex')
)
WHERE s.lifecycle_state IS NOT NULL;

ALTER TABLE saves DROP CONSTRAINT saves_lifecycle_metadata_check;
ALTER TABLE saves ADD CONSTRAINT saves_lifecycle_metadata_check CHECK (
  lifecycle_state IS NULL OR (
    name IS NOT NULL AND length(btrim(name)) BETWEEN 1 AND 80 AND
    catalog_version_sha256 IS NOT NULL AND club_id IS NOT NULL AND
    last_persisted_at IS NOT NULL AND
    (random_seed IS NULL OR octet_length(random_seed) = 32) AND
    CASE lifecycle_state
      -- Existing in-flight saves may still be on the snapshot_v1 worker, which
      -- chooses and stores its world date during the first worker step.
      WHEN 'initializing' THEN initialization_completed_at IS NULL AND failure_code IS NULL AND deleted_at IS NULL
      WHEN 'ready' THEN world_date IS NOT NULL AND initialization_completed_at IS NOT NULL AND failure_code IS NULL AND deleted_at IS NULL
      WHEN 'failed' THEN initialization_completed_at IS NULL AND failure_code IS NOT NULL AND deleted_at IS NULL
      WHEN 'deleted' THEN deleted_at IS NOT NULL
      ELSE false
    END
  )
);

ALTER TABLE save_worlds
  ADD COLUMN storage_model text NOT NULL DEFAULT 'snapshot_v1' CHECK (storage_model IN ('snapshot_v1', 'catalog_base_v2')),
  ADD COLUMN world_base_version smallint CHECK (world_base_version IS NULL OR world_base_version > 0),
  ADD COLUMN rules_version smallint NOT NULL DEFAULT 1 CHECK (rules_version > 0);

CREATE TABLE catalog_world_base_versions (
  source_sha256 text NOT NULL REFERENCES catalog_import_versions(source_sha256) ON DELETE RESTRICT,
  projection_version smallint NOT NULL CHECK (projection_version > 0),
  projection_schema_version smallint NOT NULL CHECK (projection_schema_version > 0),
  rules_version smallint NOT NULL CHECK (rules_version > 0),
  alignment_fingerprint text NOT NULL CHECK (alignment_fingerprint ~ '^[0-9a-f]{64}$'),
  player_count integer NOT NULL CHECK (player_count >= 0),
  club_count integer NOT NULL CHECK (club_count >= 0),
  division_count integer NOT NULL CHECK (division_count >= 0),
  calendar_row_count integer NOT NULL CHECK (calendar_row_count >= division_count),
  edition_count integer NOT NULL CHECK (edition_count >= 0),
  match_count integer NOT NULL CHECK (match_count >= 0),
  prepared_bytes bigint NOT NULL CHECK (prepared_bytes >= 0),
  preparation_ms integer NOT NULL CHECK (preparation_ms >= 0),
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (source_sha256, projection_version)
);

CREATE TABLE catalog_world_player_base (
  source_sha256 text NOT NULL,
  projection_version smallint NOT NULL,
  occurrence_id text NOT NULL,
  person_id uuid NOT NULL,
  original_club_id text,
  PRIMARY KEY (source_sha256, projection_version, occurrence_id),
  FOREIGN KEY (source_sha256, projection_version) REFERENCES catalog_world_base_versions(source_sha256, projection_version) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (source_sha256, occurrence_id) REFERENCES catalog_players(source_sha256, id) ON DELETE RESTRICT,
  FOREIGN KEY (source_sha256, original_club_id) REFERENCES catalog_clubs(source_sha256, id) ON DELETE RESTRICT
);
CREATE INDEX catalog_world_player_base_club_idx
  ON catalog_world_player_base(source_sha256, projection_version, original_club_id, occurrence_id);

CREATE TABLE catalog_world_club_base (
  source_sha256 text NOT NULL,
  projection_version smallint NOT NULL,
  club_id text NOT NULL,
  balance_cents bigint NOT NULL CHECK (balance_cents >= 0),
  PRIMARY KEY (source_sha256, projection_version, club_id),
  FOREIGN KEY (source_sha256, projection_version) REFERENCES catalog_world_base_versions(source_sha256, projection_version) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (source_sha256, club_id) REFERENCES catalog_clubs(source_sha256, id) ON DELETE RESTRICT
);

CREATE TABLE catalog_world_calendar_templates (
  source_sha256 text NOT NULL,
  projection_version smallint NOT NULL,
  world_date date NOT NULL,
  division_id text NOT NULL,
  competition_season text NOT NULL,
  calendar_type text NOT NULL CHECK (calendar_type IN ('annual', 'crossed', 'unknown')),
  season_start_date date,
  temporal_state text NOT NULL CHECK (temporal_state IN ('upcoming', 'in_progress', 'completed', 'unconfigured')),
  active_season_label text,
  season_end_date date,
  start_month_origin text NOT NULL CHECK (start_month_origin IN ('informed', 'game_convention', 'unknown')),
  alignment_missing jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(alignment_missing) = 'array'),
  is_default boolean NOT NULL DEFAULT false,
  PRIMARY KEY (source_sha256, projection_version, world_date, division_id),
  FOREIGN KEY (source_sha256, projection_version) REFERENCES catalog_world_base_versions(source_sha256, projection_version) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (source_sha256, division_id) REFERENCES catalog_divisions(source_sha256, id) ON DELETE RESTRICT,
  CHECK ((temporal_state = 'unconfigured') = (season_start_date IS NULL))
);
CREATE UNIQUE INDEX catalog_world_calendar_default_idx
  ON catalog_world_calendar_templates(source_sha256, projection_version, division_id) WHERE is_default;
CREATE INDEX catalog_world_calendar_lookup_idx
  ON catalog_world_calendar_templates(source_sha256, projection_version, world_date, division_id);

CREATE TABLE catalog_world_edition_templates (
  source_sha256 text NOT NULL,
  projection_version smallint NOT NULL,
  world_date date NOT NULL,
  division_id text NOT NULL,
  edition_id text NOT NULL,
  definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  PRIMARY KEY (source_sha256, projection_version, world_date, edition_id),
  FOREIGN KEY (source_sha256, projection_version, world_date, division_id)
    REFERENCES catalog_world_calendar_templates(source_sha256, projection_version, world_date, division_id) ON DELETE CASCADE
);

CREATE TABLE catalog_world_match_templates (
  source_sha256 text NOT NULL,
  projection_version smallint NOT NULL,
  world_date date NOT NULL,
  match_id text NOT NULL,
  edition_id text NOT NULL,
  phase_id text NOT NULL,
  group_id text NOT NULL,
  round_number integer NOT NULL CHECK (round_number > 0),
  match_date date NOT NULL,
  home_club_id text NOT NULL,
  away_club_id text NOT NULL,
  PRIMARY KEY (source_sha256, projection_version, world_date, match_id),
  FOREIGN KEY (source_sha256, projection_version, world_date, edition_id)
    REFERENCES catalog_world_edition_templates(source_sha256, projection_version, world_date, edition_id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, home_club_id) REFERENCES catalog_clubs(source_sha256, id) ON DELETE RESTRICT,
  FOREIGN KEY (source_sha256, away_club_id) REFERENCES catalog_clubs(source_sha256, id) ON DELETE RESTRICT
);
CREATE INDEX catalog_world_match_templates_lookup_idx
  ON catalog_world_match_templates(source_sha256, projection_version, world_date, match_date, match_id);

ALTER TABLE save_worlds
  ADD CONSTRAINT save_worlds_base_version_fk
  FOREIGN KEY (source_sha256, world_base_version)
  REFERENCES catalog_world_base_versions(source_sha256, projection_version)
  DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE save_world_matches
  ADD COLUMN source_sha256 text;
UPDATE save_world_matches m
SET source_sha256=w.source_sha256
FROM save_worlds w
WHERE w.account_id=m.account_id AND w.save_id=m.save_id;
ALTER TABLE save_world_matches
  DROP CONSTRAINT save_world_matches_account_id_save_id_home_club_id_fkey,
  DROP CONSTRAINT save_world_matches_account_id_save_id_away_club_id_fkey,
  ADD CONSTRAINT save_world_matches_home_catalog_fk FOREIGN KEY (source_sha256, home_club_id)
    REFERENCES catalog_clubs(source_sha256, id) ON DELETE RESTRICT,
  ADD CONSTRAINT save_world_matches_away_catalog_fk FOREIGN KEY (source_sha256, away_club_id)
    REFERENCES catalog_clubs(source_sha256, id) ON DELETE RESTRICT;

CREATE TABLE save_world_player_overrides (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  occurrence_id text NOT NULL,
  club_override_present boolean NOT NULL DEFAULT false,
  club_id text,
  state_overrides jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(state_overrides) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, occurrence_id),
  FOREIGN KEY (account_id, save_id) REFERENCES save_worlds(account_id, save_id) ON DELETE CASCADE,
  CHECK (club_override_present OR club_id IS NULL),
  CHECK (club_override_present OR state_overrides <> '{}'::jsonb)
);
CREATE INDEX save_world_player_overrides_club_idx
  ON save_world_player_overrides(account_id, save_id, club_id, occurrence_id) WHERE club_override_present;

CREATE TABLE save_world_player_contract_overrides (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  occurrence_id text NOT NULL,
  state text NOT NULL CHECK (state IN ('active', 'released')),
  club_id text,
  years_remaining smallint,
  monthly_salary_cents bigint,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, occurrence_id),
  FOREIGN KEY (account_id, save_id) REFERENCES save_worlds(account_id, save_id) ON DELETE CASCADE,
  CHECK (
    (state = 'released' AND club_id IS NULL AND years_remaining IS NULL AND monthly_salary_cents IS NULL) OR
    (state = 'active' AND club_id IS NOT NULL AND years_remaining IS NOT NULL AND years_remaining BETWEEN 1 AND 4
      AND monthly_salary_cents IS NOT NULL AND monthly_salary_cents >= 0)
  )
);

CREATE TABLE save_world_club_overrides (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  club_id text NOT NULL,
  field_overrides jsonb NOT NULL CHECK (jsonb_typeof(field_overrides) = 'object' AND field_overrides <> '{}'::jsonb),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, club_id),
  FOREIGN KEY (account_id, save_id) REFERENCES save_worlds(account_id, save_id) ON DELETE CASCADE,
  CHECK (NOT (field_overrides ? 'balanceCents') OR field_overrides->>'balanceCents' ~ '^-?[0-9]+$')
);

GRANT SELECT ON catalog_world_base_versions, catalog_world_player_base, catalog_world_club_base,
  catalog_world_calendar_templates, catalog_world_edition_templates, catalog_world_match_templates TO futebas_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON save_world_player_overrides, save_world_player_contract_overrides,
  save_world_club_overrides TO futebas_app;
