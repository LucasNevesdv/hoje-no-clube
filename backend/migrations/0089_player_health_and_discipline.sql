-- Sparse, save-local consequences. No catalog JSON or historical match is rewritten.
CREATE VIEW save_effective_player_identities AS
SELECT p.account_id,p.save_id,p.occurrence_id,p.person_id,p.club_id,p.base_state->'initialState' AS initial_state
FROM save_world_players p JOIN save_worlds w USING(account_id,save_id)
WHERE w.storage_model='snapshot_v1'
UNION ALL
SELECT w.account_id,w.save_id,b.occurrence_id,b.person_id,
 CASE WHEN COALESCE(o.club_override_present,false) THEN o.club_id ELSE b.original_club_id END,
 CASE WHEN o.state_overrides ? 'initialState' THEN
   COALESCE(p.initial_state,'{}'::jsonb) || o.state_overrides->'initialState' ELSE p.initial_state END
FROM save_worlds w JOIN catalog_world_player_base b
 ON b.source_sha256=w.source_sha256 AND b.projection_version=w.world_base_version
JOIN catalog_players p ON p.source_sha256=b.source_sha256 AND p.id=b.occurrence_id
LEFT JOIN save_world_player_overrides o ON o.account_id=w.account_id AND o.save_id=w.save_id AND o.occurrence_id=b.occurrence_id
WHERE w.storage_model='catalog_base_v2';
CREATE TABLE save_player_health (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  person_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  state jsonb NOT NULL CHECK (jsonb_typeof(state) = 'object'),
  PRIMARY KEY (account_id, save_id, person_id),
  FOREIGN KEY (account_id,save_id) REFERENCES saves(account_id,id) ON DELETE CASCADE,
  CHECK (state->>'personId' = person_id::text),
  CHECK ((state->>'revision')::integer = revision),
  CHECK ((state->>'conditionBps')::integer BETWEEN 0 AND 10000),
  CHECK (jsonb_typeof(state->'loadBuckets') = 'array')
);
CREATE TABLE save_player_discipline (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  occurrence_id text NOT NULL CHECK (btrim(occurrence_id) <> ''),
  competition_id text NOT NULL CHECK (btrim(competition_id) <> ''),
  edition_id text NOT NULL CHECK (btrim(edition_id) <> ''),
  revision integer NOT NULL CHECK (revision > 0),
  state jsonb NOT NULL CHECK (jsonb_typeof(state) = 'object'),
  PRIMARY KEY (account_id,save_id,occurrence_id,competition_id,edition_id),
  FOREIGN KEY (account_id,save_id) REFERENCES saves(account_id,id) ON DELETE CASCADE,
  CHECK (state->>'occurrenceId' = occurrence_id AND state->>'competitionId' = competition_id AND state->>'editionId' = edition_id),
  CHECK ((state->>'revision')::integer = revision),
  CHECK ((state->>'yellowBalance')::integer BETWEEN 0 AND 2),
  CHECK ((state->>'remainingMatches')::integer BETWEEN 0 AND 1)
);
CREATE INDEX save_player_discipline_edition_idx ON save_player_discipline(account_id,save_id,competition_id,edition_id);
CREATE TABLE save_player_effect_batches (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  edition_id text NOT NULL,
  match_id text NOT NULL,
  attempt_id text NOT NULL CHECK (btrim(attempt_id) <> ''),
  command_id uuid NOT NULL,
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  applied_revision bigint NOT NULL CHECK (applied_revision > 0),
  PRIMARY KEY (account_id,save_id,edition_id,match_id),
  FOREIGN KEY (account_id,save_id) REFERENCES saves(account_id,id) ON DELETE CASCADE,
  FOREIGN KEY (account_id,save_id,command_id) REFERENCES command_receipts(account_id,save_id,command_id) ON DELETE CASCADE
);
GRANT SELECT,INSERT,UPDATE,DELETE ON save_player_health,save_player_discipline TO futebas_app;
GRANT SELECT,INSERT,DELETE ON save_player_effect_batches TO futebas_app;
GRANT SELECT ON save_effective_player_identities TO futebas_app;
