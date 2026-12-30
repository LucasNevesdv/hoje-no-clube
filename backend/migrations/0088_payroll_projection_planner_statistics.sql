-- Rebuild after bulk preparation using statistics from the current transaction.
-- The coverage check avoids table maintenance for an already current projection.
CREATE OR REPLACE FUNCTION refresh_catalog_monthly_payroll(p_source text,p_projection smallint) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF (
    SELECT (SELECT count(*) FROM catalog_monthly_payroll_projection p
      LEFT JOIN catalog_payroll_projection_epochs e USING(source_sha256)
      WHERE p.source_sha256=p_source AND p.projection_version=p_projection AND p.epoch=COALESCE(e.epoch,0)) =
      (SELECT count(*) FROM catalog_clubs WHERE source_sha256=p_source)
  ) THEN
    RETURN;
  END IF;

  ANALYZE catalog_world_player_base (source_sha256,projection_version,original_club_id,occurrence_id),
    catalog_initial_player_salary (source_sha256,occurrence_id), catalog_clubs (source_sha256,id);

  -- Aggregate amounts and read their epoch in the same statement snapshot.
  WITH groups AS (
    SELECT b.original_club_id AS club_id, (count(*) FILTER (WHERE p.monthly_cents>0))::int AS member_count,
      min(b.occurrence_id) FILTER (WHERE p.monthly_cents>0) AS first_occurrence,
      CASE WHEN count(*)=count(p.monthly_cents) AND sum(p.monthly_cents)<=9223372036854775807::numeric
        THEN sum(p.monthly_cents)::bigint END AS monthly_cents
    FROM catalog_world_player_base b LEFT JOIN catalog_initial_player_salary p
      ON p.source_sha256=b.source_sha256 AND p.occurrence_id=b.occurrence_id
    WHERE b.source_sha256=p_source AND b.projection_version=p_projection AND b.original_club_id IS NOT NULL
    GROUP BY b.original_club_id
  )
  INSERT INTO catalog_monthly_payroll_projection AS saved
    (source_sha256, projection_version, club_id, epoch, monthly_cents, member_count, first_occurrence)
  SELECT c.source_sha256,p_projection,c.id,COALESCE(e.epoch,0),
    CASE WHEN g.club_id IS NULL THEN 0 ELSE g.monthly_cents END,COALESCE(g.member_count,0),g.first_occurrence
  FROM catalog_clubs c LEFT JOIN groups g ON g.club_id=c.id
  LEFT JOIN catalog_payroll_projection_epochs e ON e.source_sha256=c.source_sha256
  WHERE c.source_sha256=p_source
  ON CONFLICT (source_sha256,projection_version,club_id) DO UPDATE SET
    epoch=EXCLUDED.epoch,monthly_cents=EXCLUDED.monthly_cents,member_count=EXCLUDED.member_count,
    first_occurrence=EXCLUDED.first_occurrence
  WHERE saved.epoch<=EXCLUDED.epoch;
END;
$$;
