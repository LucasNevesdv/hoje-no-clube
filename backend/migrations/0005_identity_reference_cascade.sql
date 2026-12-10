ALTER TABLE identity_decisions
  DROP CONSTRAINT identity_decisions_source_sha256_incorrect_occurrence_id_fkey,
  DROP CONSTRAINT identity_decisions_source_sha256_valid_link_occurrence_id_fkey,
  DROP CONSTRAINT identity_decisions_source_sha256_valid_link_club_id_fkey;

ALTER TABLE identity_decisions
  ADD CONSTRAINT identity_decisions_source_sha256_incorrect_occurrence_id_fkey
    FOREIGN KEY (source_sha256, incorrect_occurrence_id)
    REFERENCES catalog_players (source_sha256, id) ON DELETE CASCADE,
  ADD CONSTRAINT identity_decisions_source_sha256_valid_link_occurrence_id_fkey
    FOREIGN KEY (source_sha256, valid_link_occurrence_id)
    REFERENCES catalog_players (source_sha256, id) ON DELETE CASCADE,
  ADD CONSTRAINT identity_decisions_source_sha256_valid_link_club_id_fkey
    FOREIGN KEY (source_sha256, valid_link_club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE CASCADE;
