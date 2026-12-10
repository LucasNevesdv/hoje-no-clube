CREATE TABLE catalog_import_versions (
  source_sha256 text PRIMARY KEY CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  source_file text NOT NULL,
  source_bytes bigint NOT NULL CHECK (source_bytes > 0),
  format text NOT NULL,
  status text NOT NULL CHECK (status IN ('importing', 'failed', 'complete')),
  is_active boolean NOT NULL DEFAULT false,
  expected_counts jsonb NOT NULL,
  imported_counts jsonb,
  failure_detail text,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz,
  CHECK (NOT is_active OR status = 'complete')
);

CREATE UNIQUE INDEX catalog_import_one_active_idx
  ON catalog_import_versions (is_active)
  WHERE is_active;

CREATE TABLE catalog_root_data (
  source_sha256 text NOT NULL REFERENCES catalog_import_versions (source_sha256) ON DELETE CASCADE,
  data_key text NOT NULL,
  data_value jsonb NOT NULL,
  PRIMARY KEY (source_sha256, data_key)
);

CREATE TABLE catalog_countries (
  source_sha256 text NOT NULL REFERENCES catalog_import_versions (source_sha256) ON DELETE CASCADE,
  id text NOT NULL,
  name text NOT NULL,
  source_season text NOT NULL,
  source_file text NOT NULL,
  economic_parameters jsonb NOT NULL,
  extra_fields jsonb NOT NULL,
  PRIMARY KEY (source_sha256, id)
);

CREATE INDEX catalog_countries_name_idx
  ON catalog_countries (source_sha256, lower(name) text_pattern_ops);

CREATE TABLE catalog_divisions (
  source_sha256 text NOT NULL,
  id text NOT NULL,
  country_id text NOT NULL,
  name text NOT NULL,
  competition_season text NOT NULL,
  pyramid_level integer NOT NULL,
  source_order integer NOT NULL CHECK (source_order >= 0),
  competition_financial_parameters jsonb NOT NULL,
  extra_fields jsonb NOT NULL,
  PRIMARY KEY (source_sha256, id),
  UNIQUE (source_sha256, id, country_id),
  FOREIGN KEY (source_sha256, country_id)
    REFERENCES catalog_countries (source_sha256, id) ON DELETE CASCADE
);

CREATE INDEX catalog_divisions_country_order_idx
  ON catalog_divisions (source_sha256, country_id, source_order);

CREATE TABLE catalog_clubs (
  source_sha256 text NOT NULL,
  id text NOT NULL,
  country_id text NOT NULL,
  division_id text NOT NULL,
  name text NOT NULL,
  source_order integer NOT NULL CHECK (source_order >= 0),
  reputation numeric,
  top18_roster_strength numeric,
  financial_data jsonb NOT NULL,
  initial_academy_data jsonb NOT NULL,
  extra_fields jsonb NOT NULL,
  PRIMARY KEY (source_sha256, id),
  FOREIGN KEY (source_sha256, country_id)
    REFERENCES catalog_countries (source_sha256, id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, division_id, country_id)
    REFERENCES catalog_divisions (source_sha256, id, country_id) ON DELETE CASCADE
);

CREATE INDEX catalog_clubs_country_division_order_idx
  ON catalog_clubs (source_sha256, country_id, division_id, source_order, id);
CREATE INDEX catalog_clubs_name_idx
  ON catalog_clubs (source_sha256, lower(name) text_pattern_ops);

CREATE TABLE catalog_stadiums (
  source_sha256 text NOT NULL,
  club_id text NOT NULL,
  source_id text NOT NULL,
  name text NOT NULL,
  estimated_capacity integer NOT NULL CHECK (estimated_capacity >= 0),
  comfort numeric,
  estimated_base_occupancy numeric,
  base_ticket_price numeric,
  ticket_prices_by_category jsonb NOT NULL,
  improvement_parameters jsonb NOT NULL,
  extra_fields jsonb NOT NULL,
  PRIMARY KEY (source_sha256, club_id),
  FOREIGN KEY (source_sha256, club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE CASCADE
);

CREATE INDEX catalog_stadiums_source_id_idx
  ON catalog_stadiums (source_sha256, source_id);

CREATE TABLE catalog_coaches (
  source_sha256 text NOT NULL,
  id text NOT NULL,
  club_id text NOT NULL,
  name text NOT NULL,
  overall integer NOT NULL,
  stars integer NOT NULL,
  preferred_style text NOT NULL,
  preferred_formation text NOT NULL,
  style_mastery jsonb NOT NULL,
  attributes jsonb NOT NULL,
  monthly_salary numeric NOT NULL,
  profile_origin text NOT NULL,
  extra_fields jsonb NOT NULL,
  PRIMARY KEY (source_sha256, id),
  UNIQUE (source_sha256, club_id),
  FOREIGN KEY (source_sha256, club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE CASCADE
);

CREATE TABLE catalog_players (
  source_sha256 text NOT NULL,
  id text NOT NULL,
  club_id text,
  previous_club_id text,
  is_free boolean NOT NULL,
  name text NOT NULL,
  source_index integer NOT NULL CHECK (source_index >= 0),
  birth_date date,
  base_age_2026 integer,
  height_cm integer,
  weight_kg integer,
  preferred_foot text,
  weak_foot integer,
  dribbling_skill_stars integer,
  primary_position text NOT NULL,
  secondary_positions text[] NOT NULL,
  overall integer NOT NULL,
  attributes jsonb NOT NULL,
  summary_attributes jsonb NOT NULL,
  overall_by_position jsonb NOT NULL,
  potential jsonb NOT NULL,
  profile jsonb NOT NULL,
  initial_state jsonb NOT NULL,
  financial_data jsonb NOT NULL,
  contract_data jsonb NOT NULL,
  data_origin jsonb NOT NULL,
  extra_fields jsonb NOT NULL,
  PRIMARY KEY (source_sha256, id),
  CHECK (is_free = (club_id IS NULL)),
  FOREIGN KEY (source_sha256, club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, previous_club_id)
    REFERENCES catalog_clubs (source_sha256, id)
);

CREATE INDEX catalog_players_name_idx
  ON catalog_players (source_sha256, lower(name) text_pattern_ops);
CREATE INDEX catalog_players_club_order_idx
  ON catalog_players (source_sha256, club_id, source_index, id)
  WHERE NOT is_free;
CREATE INDEX catalog_players_free_overall_idx
  ON catalog_players (source_sha256, overall DESC, lower(name), id)
  WHERE is_free;
CREATE INDEX catalog_players_overall_idx
  ON catalog_players (source_sha256, overall, id);
CREATE INDEX catalog_players_age_idx
  ON catalog_players (source_sha256, base_age_2026, id);

CREATE TABLE catalog_player_positions (
  source_sha256 text NOT NULL,
  player_id text NOT NULL,
  position_code text NOT NULL,
  is_primary boolean NOT NULL,
  source_order integer NOT NULL CHECK (source_order >= 0),
  PRIMARY KEY (source_sha256, player_id, is_primary, source_order),
  FOREIGN KEY (source_sha256, player_id)
    REFERENCES catalog_players (source_sha256, id) ON DELETE CASCADE
);

CREATE INDEX catalog_player_positions_filter_idx
  ON catalog_player_positions (source_sha256, position_code, player_id);

COMMENT ON TABLE catalog_import_versions IS
  'Catálogos imutáveis identificados pelo SHA-256 do arquivo de origem; consultas só usam a versão completa ativa.';
COMMENT ON TABLE catalog_players IS
  'Ocorrências da entrada, não identidades de pessoa; nomes repetidos permanecem com IDs e vínculos originais.';
COMMENT ON COLUMN catalog_stadiums.source_id IS
  'ID de estádio recebido no JSON; não é único na fonte e por isso a chave é a associação ao clube.';
