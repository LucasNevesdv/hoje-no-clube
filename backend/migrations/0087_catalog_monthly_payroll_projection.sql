SET LOCAL lock_timeout = '5s';

LOCK TABLE catalog_initial_player_salary, catalog_world_player_base IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE catalog_payroll_projection_epochs (
  source_sha256 text PRIMARY KEY REFERENCES catalog_import_versions(source_sha256) ON DELETE CASCADE,
  epoch bigint NOT NULL CHECK (epoch > 0)
);

CREATE TABLE catalog_monthly_payroll_projection (
  source_sha256 text NOT NULL,
  projection_version smallint NOT NULL,
  club_id text NOT NULL,
  epoch bigint NOT NULL CHECK (epoch >= 0),
  monthly_cents bigint CHECK (monthly_cents >= 0),
  member_count integer NOT NULL CHECK (member_count >= 0),
  first_occurrence text,
  PRIMARY KEY (source_sha256, projection_version, club_id),
  FOREIGN KEY (source_sha256, projection_version)
    REFERENCES catalog_world_base_versions(source_sha256, projection_version) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, club_id)
    REFERENCES catalog_clubs(source_sha256, id) ON DELETE CASCADE,
  CHECK ((member_count=0) = (first_occurrence IS NULL))
);

CREATE FUNCTION invalidate_catalog_monthly_payroll() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE affected text[];
BEGIN
  CASE TG_OP
    WHEN 'INSERT' THEN SELECT array_agg(DISTINCT source_sha256) INTO affected FROM payroll_new;
    WHEN 'DELETE' THEN SELECT array_agg(DISTINCT source_sha256) INTO affected FROM payroll_old;
    WHEN 'UPDATE' THEN SELECT array_agg(source_sha256) INTO affected FROM (
      SELECT source_sha256 FROM payroll_new UNION SELECT source_sha256 FROM payroll_old) changed;
    WHEN 'TRUNCATE' THEN SELECT array_agg(source_sha256) INTO affected FROM catalog_import_versions;
  END CASE;
  INSERT INTO catalog_payroll_projection_epochs AS saved (source_sha256,epoch)
  SELECT source_sha256,1 FROM catalog_import_versions WHERE source_sha256=ANY(affected)
  ORDER BY source_sha256
  ON CONFLICT (source_sha256) DO UPDATE SET epoch=saved.epoch+1;
  RETURN NULL;
END;
$$;

DO $$
DECLARE source_table text;
BEGIN
  FOREACH source_table IN ARRAY ARRAY['catalog_initial_player_salary','catalog_world_player_base'] LOOP
    EXECUTE format('CREATE TRIGGER invalidate_monthly_payroll_insert AFTER INSERT ON %I
      REFERENCING NEW TABLE AS payroll_new FOR EACH STATEMENT EXECUTE FUNCTION invalidate_catalog_monthly_payroll()', source_table);
    EXECUTE format('CREATE TRIGGER invalidate_monthly_payroll_delete AFTER DELETE ON %I
      REFERENCING OLD TABLE AS payroll_old FOR EACH STATEMENT EXECUTE FUNCTION invalidate_catalog_monthly_payroll()', source_table);
    EXECUTE format('CREATE TRIGGER invalidate_monthly_payroll_update AFTER UPDATE ON %I
      REFERENCING OLD TABLE AS payroll_old NEW TABLE AS payroll_new
      FOR EACH STATEMENT EXECUTE FUNCTION invalidate_catalog_monthly_payroll()', source_table);
    EXECUTE format('CREATE TRIGGER invalidate_monthly_payroll_truncate AFTER TRUNCATE ON %I
      FOR EACH STATEMENT EXECUTE FUNCTION invalidate_catalog_monthly_payroll()', source_table);
  END LOOP;
END;
$$;

-- The epoch and all of its amounts come from the same MVCC statement snapshot.
-- An older concurrent refresh cannot replace a projection for a newer epoch.
CREATE FUNCTION refresh_catalog_monthly_payroll(p_source text,p_projection smallint) RETURNS void
LANGUAGE sql SET search_path=pg_catalog,public,pg_temp AS $$
  WITH coverage AS (
    SELECT (SELECT count(*) FROM catalog_monthly_payroll_projection p
      LEFT JOIN catalog_payroll_projection_epochs e USING(source_sha256)
      WHERE p.source_sha256=p_source AND p.projection_version=p_projection AND p.epoch=COALESCE(e.epoch,0)) =
      (SELECT count(*) FROM catalog_clubs WHERE source_sha256=p_source) AS complete
  ), groups AS (
    SELECT b.original_club_id AS club_id, (count(*) FILTER (WHERE p.monthly_cents>0))::int AS member_count,
      min(b.occurrence_id) FILTER (WHERE p.monthly_cents>0) AS first_occurrence,
      CASE WHEN count(*)=count(p.monthly_cents) AND sum(p.monthly_cents)<=9223372036854775807::numeric
        THEN sum(p.monthly_cents)::bigint END AS monthly_cents
    FROM catalog_world_player_base b LEFT JOIN catalog_initial_player_salary p
      ON p.source_sha256=b.source_sha256 AND p.occurrence_id=b.occurrence_id
    WHERE b.source_sha256=p_source AND b.projection_version=p_projection AND b.original_club_id IS NOT NULL
      AND NOT (SELECT complete FROM coverage)
    GROUP BY b.original_club_id
  )
  INSERT INTO catalog_monthly_payroll_projection AS saved
    (source_sha256, projection_version, club_id, epoch, monthly_cents, member_count, first_occurrence)
  SELECT c.source_sha256,p_projection,c.id,COALESCE(e.epoch,0),
    CASE WHEN g.club_id IS NULL THEN 0 ELSE g.monthly_cents END,COALESCE(g.member_count,0),g.first_occurrence
  FROM catalog_clubs c LEFT JOIN groups g ON g.club_id=c.id
  LEFT JOIN catalog_payroll_projection_epochs e ON e.source_sha256=c.source_sha256
  WHERE c.source_sha256=p_source AND NOT (SELECT complete FROM coverage)
  ON CONFLICT (source_sha256,projection_version,club_id) DO UPDATE SET
    epoch=EXCLUDED.epoch,monthly_cents=EXCLUDED.monthly_cents,member_count=EXCLUDED.member_count,
    first_occurrence=EXCLUDED.first_occurrence
  WHERE saved.epoch<=EXCLUDED.epoch;
$$;

DO $$
DECLARE base record;
BEGIN
  FOR base IN SELECT source_sha256,projection_version FROM catalog_world_base_versions LOOP
    PERFORM refresh_catalog_monthly_payroll(base.source_sha256,base.projection_version);
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION invalidate_catalog_monthly_payroll(),refresh_catalog_monthly_payroll(text,smallint) FROM PUBLIC,futebas_app;
REVOKE ALL ON catalog_payroll_projection_epochs,catalog_monthly_payroll_projection FROM PUBLIC,futebas_app;
GRANT SELECT ON catalog_payroll_projection_epochs,catalog_monthly_payroll_projection TO futebas_app;
