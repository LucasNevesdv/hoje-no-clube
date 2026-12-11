-- Existing careers use the known legacy structure; new saves use format 2.
ALTER TABLE saves ADD COLUMN save_schema_version integer NOT NULL DEFAULT 1 CHECK (save_schema_version > 0);
ALTER TABLE saves ALTER COLUMN save_schema_version SET DEFAULT 2;
ALTER TABLE saves ADD COLUMN save_format_origin text NOT NULL DEFAULT 'legacy_known_structure';
ALTER TABLE saves ALTER COLUMN save_format_origin SET DEFAULT 'native';

-- Operational copies are isolated from active saves, slots, jobs and outbox.
CREATE TABLE save_recovery_copies (
  id uuid PRIMARY KEY,
  destination text NOT NULL UNIQUE CHECK (length(destination) BETWEEN 1 AND 200),
  source_save_id uuid NOT NULL,
  source_account_id uuid NOT NULL,
  source_revision text NOT NULL,
  source_format_version integer NOT NULL,
  catalog_version text,
  status text NOT NULL CHECK (status IN ('usable','diagnostic')),
  diagnostics jsonb NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON save_recovery_copies FROM futebas_app;
