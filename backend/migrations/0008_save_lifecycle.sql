ALTER TABLE saves
  ADD COLUMN name text,
  ADD COLUMN catalog_version_sha256 text,
  ADD COLUMN club_id text,
  ADD COLUMN lifecycle_state text,
  ADD COLUMN world_date date,
  ADD COLUMN initialization_completed_at timestamptz,
  ADD COLUMN last_persisted_at timestamptz,
  ADD COLUMN failure_code text,
  ADD COLUMN deleted_at timestamptz,
  ADD CONSTRAINT saves_catalog_club_fk
    FOREIGN KEY (catalog_version_sha256, club_id)
    REFERENCES catalog_clubs (source_sha256, id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT saves_lifecycle_state_check
    CHECK (lifecycle_state IS NULL OR lifecycle_state IN ('initializing', 'ready', 'failed', 'deleted')),
  ADD CONSTRAINT saves_lifecycle_metadata_check
    CHECK (
      lifecycle_state IS NULL OR (
        name IS NOT NULL AND length(btrim(name)) BETWEEN 1 AND 80 AND
        catalog_version_sha256 IS NOT NULL AND club_id IS NOT NULL AND
        last_persisted_at IS NOT NULL AND
        (
          (lifecycle_state = 'initializing' AND world_date IS NULL AND initialization_completed_at IS NULL AND failure_code IS NULL AND deleted_at IS NULL) OR
          (lifecycle_state = 'ready' AND world_date IS NOT NULL AND initialization_completed_at IS NOT NULL AND failure_code IS NULL AND deleted_at IS NULL) OR
          (lifecycle_state = 'failed' AND world_date IS NULL AND initialization_completed_at IS NULL AND failure_code IS NOT NULL AND deleted_at IS NULL) OR
          (lifecycle_state = 'deleted' AND deleted_at IS NOT NULL)
        )
      )
    );

CREATE INDEX saves_account_lifecycle_updated_idx
  ON saves (account_id, lifecycle_state, updated_at DESC)
  WHERE lifecycle_state IS NOT NULL;

CREATE TABLE account_save_slots (
  account_id uuid NOT NULL,
  slot_number smallint NOT NULL CHECK (slot_number BETWEEN 1 AND 5),
  save_id uuid NOT NULL,
  reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, slot_number),
  UNIQUE (account_id, save_id),
  FOREIGN KEY (account_id, save_id)
    REFERENCES saves (account_id, id)
    ON DELETE CASCADE
);

GRANT SELECT, INSERT, DELETE ON account_save_slots TO futebas_app;
