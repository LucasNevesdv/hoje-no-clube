-- Strict validator, same predicates and exception behavior as 0090; indexed buckets and one-time scalar conversion.
-- All functions, operators and types used below are pg_catalog built-ins; pin lookup to that schema.
CREATE OR REPLACE FUNCTION public.valid_player_health_state(s jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $qa_t030$
DECLARE
  bucket jsonb; injury jsonb; seen text[] := ARRAY[]::text[];
  bucket_index integer; bucket_count integer;
  condition_value numeric; revision_value numeric; load_value numeric; units_value numeric;
  assessed_text text; bucket_text text; started_text text; forecast_text text; progress_text text;
  assessed_date date; bucket_date date; started_date date; forecast_date date;
BEGIN
  IF s IS NULL OR jsonb_typeof(s)<>'object' OR NOT(s ?& ARRAY['schemaVersion','personId','conditionBps','assessedOn','loadBuckets','injury','revision']) THEN RETURN false; END IF;
  IF s->'schemaVersion'<>'1'::jsonb OR jsonb_typeof(s->'personId')<>'string' OR btrim(s->>'personId')='' OR
     jsonb_typeof(s->'conditionBps')<>'number' OR jsonb_typeof(s->'revision')<>'number' OR
     jsonb_typeof(s->'assessedOn')<>'string' OR jsonb_typeof(s->'loadBuckets')<>'array' THEN RETURN false; END IF;
  condition_value := (s->>'conditionBps')::numeric;
  revision_value := (s->>'revision')::numeric;
  assessed_text := s->>'assessedOn'; assessed_date := assessed_text::date;
  IF condition_value<>trunc(condition_value) OR condition_value NOT BETWEEN 0 AND 10000 OR
     revision_value<>trunc(revision_value) OR revision_value NOT BETWEEN 1 AND 2147483647 OR
     to_char(assessed_date,'YYYY-MM-DD')<>assessed_text THEN RETURN false; END IF;
  bucket_count := jsonb_array_length(s->'loadBuckets');
  IF bucket_count>0 THEN
    FOR bucket_index IN 0..bucket_count-1 LOOP
      bucket := s->'loadBuckets'->bucket_index;
      IF jsonb_typeof(bucket)<>'object' OR NOT(bucket ?& ARRAY['date','load']) OR
         jsonb_typeof(bucket->'date')<>'string' OR jsonb_typeof(bucket->'load')<>'number' THEN RETURN false; END IF;
      bucket_text := bucket->>'date'; bucket_date := bucket_text::date;
      load_value := (bucket->>'load')::numeric;
      IF to_char(bucket_date,'YYYY-MM-DD')<>bucket_text OR bucket_text>assessed_text OR
         bucket_text=ANY(seen) OR load_value<>trunc(load_value) OR load_value NOT BETWEEN 0 AND 100000 THEN RETURN false; END IF;
      seen := array_append(seen,bucket_text);
    END LOOP;
  END IF;
  injury := s->'injury';
  IF injury='null'::jsonb THEN RETURN true; END IF;
  IF jsonb_typeof(injury)<>'object' OR NOT(injury ?& ARRAY['injuryId','startedOn','diagnosis','severity','forecastReturnOn','recoveryUnitsRemaining','lastProgressOn']) THEN RETURN false; END IF;
  IF (jsonb_typeof(injury->'injuryId')='string' AND btrim(injury->>'injuryId')<>'' AND
      injury->>'diagnosis' IN ('muscle_strain','joint_sprain','contusion') AND injury->>'severity' IN ('minor','moderate','severe') AND
      jsonb_typeof(injury->'recoveryUnitsRemaining')='number') IS NOT TRUE THEN RETURN false; END IF;
  units_value := (injury->>'recoveryUnitsRemaining')::numeric;
  started_text := injury->>'startedOn'; started_date := started_text::date;
  forecast_text := injury->>'forecastReturnOn'; forecast_date := forecast_text::date;
  progress_text := injury->>'lastProgressOn';
  RETURN (units_value=trunc(units_value) AND units_value BETWEEN 1 AND 3650000 AND
    to_char(started_date,'YYYY-MM-DD')=started_text AND to_char(forecast_date,'YYYY-MM-DD')=forecast_text AND
    progress_text=assessed_text AND started_text<=progress_text AND forecast_text>=started_text) IS TRUE;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $qa_t030$;
