-- Incremental hardening: 0089 is immutable, including installations that applied it during QA.
CREATE FUNCTION valid_player_health_state(s jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE bucket jsonb; injury jsonb; seen text[] := ARRAY[]::text[];
BEGIN
  IF s IS NULL OR jsonb_typeof(s)<>'object' OR NOT(s ?& ARRAY['schemaVersion','personId','conditionBps','assessedOn','loadBuckets','injury','revision']) THEN RETURN false; END IF;
  IF s->'schemaVersion'<>'1'::jsonb OR jsonb_typeof(s->'personId')<>'string' OR btrim(s->>'personId')='' OR
     jsonb_typeof(s->'conditionBps')<>'number' OR (s->>'conditionBps')::numeric<>trunc((s->>'conditionBps')::numeric) OR
     (s->>'conditionBps')::numeric NOT BETWEEN 0 AND 10000 OR
     jsonb_typeof(s->'revision')<>'number' OR (s->>'revision')::numeric<>trunc((s->>'revision')::numeric) OR
     (s->>'revision')::numeric NOT BETWEEN 1 AND 2147483647 OR jsonb_typeof(s->'assessedOn')<>'string' OR
     to_char((s->>'assessedOn')::date,'YYYY-MM-DD')<>s->>'assessedOn' OR jsonb_typeof(s->'loadBuckets')<>'array' THEN RETURN false; END IF;
  FOR bucket IN SELECT value FROM jsonb_array_elements(s->'loadBuckets') LOOP
    IF jsonb_typeof(bucket)<>'object' OR NOT(bucket ?& ARRAY['date','load']) OR jsonb_typeof(bucket->'date')<>'string' OR
       to_char((bucket->>'date')::date,'YYYY-MM-DD')<>bucket->>'date' OR bucket->>'date'>s->>'assessedOn' OR
       bucket->>'date'=ANY(seen) OR jsonb_typeof(bucket->'load')<>'number' OR
       (bucket->>'load')::numeric<>trunc((bucket->>'load')::numeric) OR (bucket->>'load')::numeric NOT BETWEEN 0 AND 100000 THEN RETURN false; END IF;
    seen:=array_append(seen,bucket->>'date');
  END LOOP;
  injury:=s->'injury';
  IF injury='null'::jsonb THEN RETURN true; END IF;
  IF jsonb_typeof(injury)<>'object' OR NOT(injury ?& ARRAY['injuryId','startedOn','diagnosis','severity','forecastReturnOn','recoveryUnitsRemaining','lastProgressOn']) THEN RETURN false; END IF;
  RETURN (jsonb_typeof(injury->'injuryId')='string' AND btrim(injury->>'injuryId')<>'' AND
    injury->>'diagnosis' IN ('muscle_strain','joint_sprain','contusion') AND injury->>'severity' IN ('minor','moderate','severe') AND
    jsonb_typeof(injury->'recoveryUnitsRemaining')='number' AND (injury->>'recoveryUnitsRemaining')::numeric=trunc((injury->>'recoveryUnitsRemaining')::numeric) AND
    (injury->>'recoveryUnitsRemaining')::numeric BETWEEN 1 AND 3650000 AND
    to_char((injury->>'startedOn')::date,'YYYY-MM-DD')=injury->>'startedOn' AND
    to_char((injury->>'forecastReturnOn')::date,'YYYY-MM-DD')=injury->>'forecastReturnOn' AND
    injury->>'lastProgressOn'=s->>'assessedOn' AND injury->>'startedOn'<=injury->>'lastProgressOn' AND
    injury->>'forecastReturnOn'>=injury->>'startedOn') IS TRUE;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
CREATE FUNCTION valid_player_discipline_state(s jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF s IS NULL OR jsonb_typeof(s)<>'object' OR NOT(s ?& ARRAY['schemaVersion','occurrenceId','competitionId','editionId','yellowBalance','remainingMatches','effectiveFrom','revision']) THEN RETURN false; END IF;
  RETURN (s->'schemaVersion'='1'::jsonb AND jsonb_typeof(s->'occurrenceId')='string' AND btrim(s->>'occurrenceId')<>'' AND
    jsonb_typeof(s->'competitionId')='string' AND btrim(s->>'competitionId')<>'' AND jsonb_typeof(s->'editionId')='string' AND btrim(s->>'editionId')<>'' AND
    jsonb_typeof(s->'revision')='number' AND (s->>'revision')::numeric=trunc((s->>'revision')::numeric) AND (s->>'revision')::numeric BETWEEN 1 AND 2147483647 AND
    s->'yellowBalance' IN ('0'::jsonb,'1'::jsonb,'2'::jsonb) AND s->'remainingMatches' IN ('0'::jsonb,'1'::jsonb) AND
    jsonb_typeof(s->'effectiveFrom')='string' AND to_char((s->>'effectiveFrom')::date,'YYYY-MM-DD')=s->>'effectiveFrom') IS TRUE;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
-- Known 0089 records used exactly this format before its explicit identifier was added.
UPDATE save_player_health SET state=state||'{"schemaVersion":1}'::jsonb WHERE NOT(state ? 'schemaVersion');
UPDATE save_player_discipline SET state=state||'{"schemaVersion":1}'::jsonb WHERE NOT(state ? 'schemaVersion');
ALTER TABLE save_player_health ADD CONSTRAINT player_health_state_complete CHECK (valid_player_health_state(state) IS TRUE);
ALTER TABLE save_player_discipline ADD CONSTRAINT player_discipline_state_complete CHECK (valid_player_discipline_state(state) IS TRUE);

ALTER TABLE save_player_effect_batches ADD COLUMN competition_id text;
UPDATE save_player_effect_batches SET competition_id=payload->'fixture'->>'competitionId';
ALTER TABLE save_player_effect_batches ALTER COLUMN competition_id SET NOT NULL;
ALTER TABLE save_player_effect_batches ADD CONSTRAINT player_effect_competition_valid CHECK (btrim(competition_id)<>'' AND competition_id=payload->'fixture'->>'competitionId');
ALTER TABLE save_player_effect_batches DROP CONSTRAINT save_player_effect_batches_pkey;
ALTER TABLE save_player_effect_batches ADD PRIMARY KEY(account_id,save_id,competition_id,edition_id,match_id);
ALTER TABLE save_player_effect_batches ADD CONSTRAINT player_effect_payload_complete CHECK ((
  jsonb_typeof(payload)='object' AND payload ?& ARRAY['attemptId','engineVersion','parametersVersion','fixture','health','discipline'] AND
  payload->>'attemptId'=attempt_id AND payload->'engineVersion'='4'::jsonb AND payload->'parametersVersion'='4'::jsonb AND
  jsonb_typeof(payload->'fixture')='object' AND payload->'fixture'->>'competitionId'=competition_id AND
  payload->'fixture'->>'editionId'=edition_id AND payload->'fixture'->>'matchId'=match_id AND
  jsonb_typeof(payload->'health')='array' AND jsonb_typeof(payload->'discipline')='array'
) IS TRUE);
