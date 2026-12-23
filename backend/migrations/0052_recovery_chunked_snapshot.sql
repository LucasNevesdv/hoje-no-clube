SET LOCAL lock_timeout = '5s';

-- Preserve existing inline copies while allowing complete official snapshot_v1
-- copies to exceed PostgreSQL's maximum size for one jsonb value.
ALTER TABLE save_recovery_copies ALTER COLUMN snapshot DROP NOT NULL;
ALTER TABLE save_recovery_copies
  ADD COLUMN storage_mode text NOT NULL DEFAULT 'inline',
  ADD COLUMN chunk_count integer,
  ADD COLUMN total_bytes bigint,
  ADD COLUMN payload_sha256 text,
  ADD CONSTRAINT save_recovery_copy_storage_valid CHECK (
    (storage_mode='inline' AND snapshot IS NOT NULL AND chunk_count IS NULL
      AND total_bytes IS NULL AND payload_sha256 IS NULL)
    OR (storage_mode='chunked' AND snapshot IS NULL AND chunk_count IS NOT NULL
      AND chunk_count BETWEEN 1 AND 64 AND total_bytes IS NOT NULL
      AND total_bytes BETWEEN 1 AND 268435456
      AND payload_sha256 IS NOT NULL AND payload_sha256 ~ '^[0-9a-f]{64}$')
  );

CREATE TABLE save_recovery_copy_chunks (
  copy_id uuid NOT NULL REFERENCES save_recovery_copies(id) ON DELETE CASCADE,
  ordinal integer NOT NULL CHECK (ordinal>=0),
  bytes_len integer NOT NULL CHECK (bytes_len BETWEEN 1 AND 4194304),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  payload jsonb NOT NULL CHECK (pg_column_size(payload)<=8388608
    AND jsonb_typeof(payload)='object' AND payload ? 'base64'),
  PRIMARY KEY (copy_id,ordinal)
);
