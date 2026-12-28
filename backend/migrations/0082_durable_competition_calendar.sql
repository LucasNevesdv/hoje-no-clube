CREATE TABLE save_calendar_publications (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  format_version smallint NOT NULL CHECK (format_version = 1),
  source jsonb NOT NULL CHECK (jsonb_typeof(source) = 'object'),
  overrides jsonb NOT NULL CHECK (jsonb_typeof(overrides) = 'array'),
  plan jsonb NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  PRIMARY KEY (account_id, save_id),
  FOREIGN KEY (account_id, save_id) REFERENCES saves(account_id, id) ON DELETE CASCADE
);

CREATE TABLE save_calendar_revisions (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  request_key text NOT NULL CHECK (btrim(request_key) <> ''),
  signature text NOT NULL CHECK (signature ~ '^[0-9a-f]{64}$'),
  previous_plan_delta jsonb,
  changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'array'),
  PRIMARY KEY (account_id, save_id, revision),
  UNIQUE (account_id, save_id, request_key),
  FOREIGN KEY (account_id, save_id) REFERENCES save_calendar_publications(account_id, save_id) ON DELETE CASCADE,
  CHECK ((revision = 1 AND previous_plan_delta IS NULL) OR
         (revision > 1 AND previous_plan_delta IS NOT NULL AND jsonb_typeof(previous_plan_delta) = 'object'))
);

-- Sparse overrides for already-materialized matches, plus new commitments sourced by the motors.
CREATE TABLE save_calendar_match_dates (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  edition_id text NOT NULL,
  match_id text NOT NULL,
  competition_id text NOT NULL,
  home_club_id text NOT NULL,
  away_club_id text NOT NULL CHECK (away_club_id <> home_club_id),
  scheduled_on date,
  PRIMARY KEY (account_id, save_id, edition_id, match_id),
  FOREIGN KEY (account_id, save_id) REFERENCES save_calendar_publications(account_id, save_id) ON DELETE CASCADE
);
CREATE INDEX save_calendar_match_dates_scheduled_idx
  ON save_calendar_match_dates (account_id, save_id, scheduled_on, match_id) WHERE scheduled_on IS NOT NULL;

CREATE VIEW save_world_calendar_matches AS
SELECT m.account_id,m.save_id,m.edition_id,m.match_id,m.home_club_id,m.away_club_id,m.state,
  CASE WHEN m.state='confirmed' OR d.match_id IS NULL THEN m.match_date ELSE d.scheduled_on END AS match_date,
  e.definition->'edition'->>'competitionId' AS competition_id,
  COALESCE(e.definition->'edition'->>'name',e.definition->'edition'->>'competitionName',
    e.definition->'edition'->>'competitionId') AS competition_name
FROM save_world_matches m JOIN save_world_editions e USING(account_id,save_id,edition_id)
LEFT JOIN save_calendar_match_dates d USING(account_id,save_id,edition_id,match_id)
UNION ALL
SELECT d.account_id,d.save_id,d.edition_id,d.match_id,d.home_club_id,d.away_club_id,'scheduled',
  d.scheduled_on,d.competition_id,d.competition_id
FROM save_calendar_match_dates d
WHERE d.scheduled_on IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM save_world_matches m WHERE m.account_id=d.account_id AND m.save_id=d.save_id
    AND m.edition_id=d.edition_id AND m.match_id=d.match_id
);

GRANT SELECT, INSERT, UPDATE, DELETE ON save_calendar_publications, save_calendar_match_dates TO futebas_app;
GRANT SELECT, INSERT ON save_calendar_revisions TO futebas_app;
GRANT SELECT ON save_world_calendar_matches TO futebas_app;

ALTER TABLE save_recovery_copies ADD COLUMN snapshot_format_version smallint CHECK (snapshot_format_version = 3);
ALTER TABLE save_recovery_copies ADD COLUMN inline_snapshot_sha256 text CHECK (inline_snapshot_sha256 ~ '^[0-9a-f]{64}$');
ALTER TABLE save_recovery_copies ADD CONSTRAINT recovery_snapshot_format_has_integrity CHECK (
  (snapshot_format_version IS NULL AND inline_snapshot_sha256 IS NULL) OR
  (snapshot_format_version IS NOT NULL
   AND ((storage_mode = 'inline' AND inline_snapshot_sha256 IS NOT NULL)
     OR (storage_mode = 'chunked' AND inline_snapshot_sha256 IS NULL)))
);
