ALTER TABLE saves
  ADD COLUMN manager_name text;

-- The old save name was player supplied; carry it forward as the manager name.
-- Do not derive this value from the account login.
UPDATE saves
SET manager_name = name
WHERE lifecycle_state IS NOT NULL AND manager_name IS NULL;

ALTER TABLE saves
  ADD CONSTRAINT saves_manager_name_check
  CHECK (
    lifecycle_state IS NULL OR
    (manager_name IS NOT NULL AND length(btrim(manager_name)) BETWEEN 1 AND 80)
  );

GRANT UPDATE (manager_name) ON saves TO futebas_app;
