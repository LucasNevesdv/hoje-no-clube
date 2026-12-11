ALTER TABLE catalog_world_base_versions
  ADD COLUMN is_current boolean NOT NULL DEFAULT false;

WITH latest AS (
  SELECT source_sha256, max(projection_version) AS projection_version
  FROM catalog_world_base_versions
  GROUP BY source_sha256
)
UPDATE catalog_world_base_versions b
SET is_current=true
FROM latest l
WHERE b.source_sha256=l.source_sha256 AND b.projection_version=l.projection_version;

ALTER TABLE catalog_world_base_versions ALTER COLUMN is_current SET DEFAULT false;
CREATE UNIQUE INDEX catalog_world_base_one_current_idx
  ON catalog_world_base_versions(source_sha256) WHERE is_current;

CREATE FUNCTION invalidate_prepared_world_base_for_input_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE catalog_world_base_versions SET is_current=false
    WHERE source_sha256=OLD.source_sha256 AND is_current;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    UPDATE catalog_world_base_versions SET is_current=false
    WHERE source_sha256=NEW.source_sha256 AND is_current;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER catalog_alignment_editions_invalidate_world_base
AFTER INSERT OR UPDATE OR DELETE ON catalog_alignment_editions
FOR EACH ROW EXECUTE FUNCTION invalidate_prepared_world_base_for_input_change();

CREATE TRIGGER identity_occurrence_assignments_invalidate_world_base
AFTER INSERT OR DELETE OR UPDATE OF person_id ON identity_occurrence_assignments
FOR EACH ROW EXECUTE FUNCTION invalidate_prepared_world_base_for_input_change();
