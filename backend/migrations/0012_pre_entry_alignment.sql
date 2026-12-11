-- Published careers retain the original calendar and history. Pending work receives
-- the new stages; building snapshots are not silently redated during deployment.
ALTER TABLE save_world_initializations ADD COLUMN initialization_version smallint NOT NULL DEFAULT 1;
ALTER TABLE save_world_initializations ALTER COLUMN initialization_version SET DEFAULT 2;
ALTER TABLE save_world_initializations DROP CONSTRAINT save_world_initializations_stage_check;
ALTER TABLE save_world_initializations ADD CONSTRAINT save_world_initializations_stage_check
  CHECK (stage IN ('world','clubs','players','chosen_contracts','other_contracts','prepare_schedule','simulate_past','verify','publish','done'));
ALTER TABLE save_world_division_states DROP CONSTRAINT save_world_division_states_temporal_state_check;
ALTER TABLE save_world_division_states ADD CONSTRAINT save_world_division_states_temporal_state_check
  CHECK (temporal_state IN ('upcoming','in_progress','completed','unconfigured'));
ALTER TABLE save_world_division_states ADD COLUMN active_season_label text;
ALTER TABLE save_world_division_states ADD COLUMN season_end_date date;
ALTER TABLE save_world_division_states ADD COLUMN start_month_origin text CHECK (start_month_origin IN ('informed','game_convention','unknown'));
ALTER TABLE save_world_division_states ADD COLUMN alignment_missing jsonb NOT NULL DEFAULT '[]';

-- Version-pinned sporting inputs use the existing CompetitionEdition contract.
-- Only validated, explicitly supplied editions belong here; absent data is a gap.
CREATE TABLE catalog_alignment_editions (
  source_sha256 text NOT NULL,
  division_id text NOT NULL,
  season_label text NOT NULL,
  definition jsonb NOT NULL,
  PRIMARY KEY (source_sha256, division_id, season_label),
  FOREIGN KEY (source_sha256, division_id) REFERENCES catalog_divisions(source_sha256,id) ON DELETE CASCADE
);
GRANT SELECT ON catalog_alignment_editions TO futebas_app;
REVOKE INSERT ON catalog_alignment_editions FROM futebas_app;

CREATE TABLE save_world_editions (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  edition_id text NOT NULL,
  division_id text NOT NULL,
  definition jsonb NOT NULL,
  PRIMARY KEY (account_id,save_id,edition_id),
  FOREIGN KEY (account_id,save_id,division_id) REFERENCES save_world_division_states(account_id,save_id,division_id) ON DELETE CASCADE
);
CREATE TABLE save_world_matches (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  match_id text NOT NULL,
  edition_id text NOT NULL,
  phase_id text NOT NULL,
  group_id text NOT NULL,
  round_number integer NOT NULL CHECK (round_number > 0),
  match_date date NOT NULL,
  home_club_id text NOT NULL,
  away_club_id text NOT NULL,
  state text NOT NULL DEFAULT 'scheduled' CHECK (state IN ('scheduled','confirmed')),
  home_goals integer CHECK (home_goals >= 0),
  away_goals integer CHECK (away_goals >= 0),
  result_origin text CHECK (result_origin = 'pre_entry_simulation_v1'),
  PRIMARY KEY (account_id,save_id,match_id),
  UNIQUE (account_id,save_id,edition_id,phase_id,group_id,round_number,home_club_id,away_club_id),
  FOREIGN KEY (account_id,save_id,edition_id) REFERENCES save_world_editions(account_id,save_id,edition_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id,save_id,home_club_id) REFERENCES save_world_clubs(account_id,save_id,club_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id,save_id,away_club_id) REFERENCES save_world_clubs(account_id,save_id,club_id) ON DELETE CASCADE,
  CHECK (home_club_id <> away_club_id),
  CHECK ((state = 'scheduled' AND home_goals IS NULL AND away_goals IS NULL AND result_origin IS NULL)
    OR (state = 'confirmed' AND home_goals IS NOT NULL AND away_goals IS NOT NULL AND result_origin IS NOT NULL))
);
CREATE INDEX save_world_matches_date_idx ON save_world_matches(account_id,save_id,match_date,match_id);
CREATE TABLE save_world_standings (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  edition_id text NOT NULL,
  phase_id text NOT NULL,
  group_id text NOT NULL,
  table_rows jsonb NOT NULL,
  PRIMARY KEY (account_id,save_id,edition_id,phase_id,group_id),
  FOREIGN KEY (account_id,save_id,edition_id) REFERENCES save_world_editions(account_id,save_id,edition_id) ON DELETE CASCADE
);
GRANT SELECT,INSERT,UPDATE,DELETE ON save_world_editions,save_world_matches,save_world_standings TO futebas_app;
