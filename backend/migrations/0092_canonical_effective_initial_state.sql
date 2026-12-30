-- Match resolvePlayerState: merge only two objects; explicit unknown/invalid values remain literal.
-- Parenthesize JSON extraction: otherwise || and -> parse left to right and discard base fields.
CREATE OR REPLACE VIEW save_effective_player_identities AS
SELECT p.account_id,p.save_id,p.occurrence_id,p.person_id,p.club_id,p.base_state->'initialState' AS initial_state
FROM save_world_players p JOIN save_worlds w USING(account_id,save_id)
WHERE w.storage_model='snapshot_v1'
UNION ALL
SELECT w.account_id,w.save_id,b.occurrence_id,b.person_id,
 CASE WHEN COALESCE(o.club_override_present,false) THEN o.club_id ELSE b.original_club_id END,
 CASE WHEN o.state_overrides ? 'initialState' THEN
   CASE WHEN jsonb_typeof(p.initial_state)='object' AND jsonb_typeof(o.state_overrides->'initialState')='object'
     THEN p.initial_state || (o.state_overrides->'initialState')
     ELSE o.state_overrides->'initialState' END
   ELSE p.initial_state END
FROM save_worlds w JOIN catalog_world_player_base b
 ON b.source_sha256=w.source_sha256 AND b.projection_version=w.world_base_version
JOIN catalog_players p ON p.source_sha256=b.source_sha256 AND p.id=b.occurrence_id
LEFT JOIN save_world_player_overrides o ON o.account_id=w.account_id AND o.save_id=w.save_id AND o.occurrence_id=b.occurrence_id
WHERE w.storage_model='catalog_base_v2';
