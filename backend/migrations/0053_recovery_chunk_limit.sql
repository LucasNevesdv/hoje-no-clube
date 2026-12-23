SET LOCAL lock_timeout = '5s';

-- Full official snapshot_v1 with 78,405 players measured 360,226,111 UTF-8
-- bytes in QA; retain a bounded 49% margin without changing stored chunks.
ALTER TABLE save_recovery_copies
  DROP CONSTRAINT save_recovery_copy_storage_valid,
  ADD CONSTRAINT save_recovery_copy_storage_valid CHECK (
    (storage_mode='inline' AND snapshot IS NOT NULL AND chunk_count IS NULL
      AND total_bytes IS NULL AND payload_sha256 IS NULL)
    OR (storage_mode='chunked' AND snapshot IS NULL AND chunk_count IS NOT NULL
      AND chunk_count BETWEEN 1 AND 128 AND total_bytes IS NOT NULL
      AND total_bytes BETWEEN 1 AND 536870912
      AND payload_sha256 IS NOT NULL AND payload_sha256 ~ '^[0-9a-f]{64}$')
  );
