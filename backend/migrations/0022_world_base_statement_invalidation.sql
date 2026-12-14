DROP TRIGGER IF EXISTS catalog_alignment_editions_invalidate_world_base ON catalog_alignment_editions;
DROP TRIGGER IF EXISTS identity_occurrence_assignments_invalidate_world_base ON identity_occurrence_assignments;
DROP FUNCTION IF EXISTS invalidate_prepared_world_base_for_input_change();

CREATE FUNCTION invalidate_prepared_world_base_for_statement_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE catalog_world_base_versions base
    SET is_current = false
    WHERE base.is_current AND base.source_sha256 IN (
      SELECT DISTINCT source_sha256 FROM new_rows
    );
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE catalog_world_base_versions base
    SET is_current = false
    WHERE base.is_current AND base.source_sha256 IN (
      SELECT DISTINCT source_sha256 FROM old_rows
    );
  ELSIF TG_TABLE_NAME = 'identity_occurrence_assignments' THEN
    UPDATE catalog_world_base_versions base
    SET is_current = false
    WHERE base.is_current AND base.source_sha256 IN (
      SELECT DISTINCT old_row.source_sha256
      FROM old_rows old_row
      JOIN new_rows new_row USING (source_sha256, occurrence_id)
      WHERE old_row.person_id IS DISTINCT FROM new_row.person_id
    );
  ELSE
    UPDATE catalog_world_base_versions base
    SET is_current = false
    WHERE base.is_current AND base.source_sha256 IN (
      SELECT source_sha256 FROM old_rows
      UNION
      SELECT source_sha256 FROM new_rows
    );
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER catalog_alignment_editions_invalidate_world_base_insert
AFTER INSERT ON catalog_alignment_editions
REFERENCING NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION invalidate_prepared_world_base_for_statement_change();
CREATE TRIGGER catalog_alignment_editions_invalidate_world_base_update
AFTER UPDATE ON catalog_alignment_editions
REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION invalidate_prepared_world_base_for_statement_change();
CREATE TRIGGER catalog_alignment_editions_invalidate_world_base_delete
AFTER DELETE ON catalog_alignment_editions
REFERENCING OLD TABLE AS old_rows
FOR EACH STATEMENT EXECUTE FUNCTION invalidate_prepared_world_base_for_statement_change();

CREATE TRIGGER identity_occurrence_assignments_invalidate_world_base_insert
AFTER INSERT ON identity_occurrence_assignments
REFERENCING NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION invalidate_prepared_world_base_for_statement_change();
CREATE TRIGGER identity_occurrence_assignments_invalidate_world_base_update
AFTER UPDATE ON identity_occurrence_assignments
REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION invalidate_prepared_world_base_for_statement_change();
CREATE TRIGGER identity_occurrence_assignments_invalidate_world_base_delete
AFTER DELETE ON identity_occurrence_assignments
REFERENCING OLD TABLE AS old_rows
FOR EACH STATEMENT EXECUTE FUNCTION invalidate_prepared_world_base_for_statement_change();
