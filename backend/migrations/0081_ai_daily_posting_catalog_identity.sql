SET LOCAL lock_timeout = '5s';

-- Keep the save cascade, and check the pinned catalog in that same lookup.
ALTER TABLE saves ADD CONSTRAINT saves_account_id_catalog_key
  UNIQUE (account_id,id,catalog_version_sha256);
ALTER TABLE save_finance_ai_daily_postings
  DROP CONSTRAINT save_finance_ai_daily_postings_account_id_save_id_fkey,
  ADD CONSTRAINT ai_daily_posting_save_catalog_fk FOREIGN KEY (account_id,save_id,source_sha256)
    REFERENCES saves(account_id,id,catalog_version_sha256) ON DELETE CASCADE,
  ADD CONSTRAINT ai_daily_posting_catalog_club_fk FOREIGN KEY (source_sha256,club_id)
    REFERENCES catalog_clubs(source_sha256,id) ON DELETE RESTRICT;

-- Parent-side key changes can locate referencing facts across saves.
CREATE INDEX ai_daily_posting_catalog_club_idx
  ON save_finance_ai_daily_postings(source_sha256,club_id);
