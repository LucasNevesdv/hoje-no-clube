CREATE TABLE save_tactics_choices (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  club_id text NOT NULL,
  slot_number smallint NOT NULL CHECK (slot_number BETWEEN 1 AND 3),
  choice_name text NOT NULL CHECK (length(btrim(choice_name)) BETWEEN 1 AND 80),
  choice jsonb NOT NULL CHECK (
    jsonb_typeof(choice) = 'object'
    AND jsonb_typeof(choice->'starters') = 'array'
    AND jsonb_array_length(choice->'starters') = 11
  ),
  revision bigint NOT NULL CHECK (revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, club_id, slot_number),
  FOREIGN KEY (account_id, save_id) REFERENCES saves (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256) REFERENCES catalog_import_versions (source_sha256) ON DELETE RESTRICT,
  FOREIGN KEY (source_sha256, club_id) REFERENCES catalog_clubs (source_sha256, id) ON DELETE RESTRICT
);

GRANT SELECT, INSERT, UPDATE, DELETE ON save_tactics_choices TO futebas_app;
