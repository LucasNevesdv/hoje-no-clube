import pg from 'pg'; const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1}); try { await db.query('BEGIN READ ONLY'); const r=await db.query(`SELECT (SELECT count(*)::int FROM catalog_import_versions WHERE is_active AND source_sha256=$1) active_official,
(SELECT count(*)::int FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=1 AND is_current) ready_projection_v1,
(SELECT count(*)::int FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=1) prepared_players,
(SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) match_templates`,['d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987']); await db.query('ROLLBACK'); console.log(JSON.stringify(r.rows[0])); } finally {await db.end();}

/* global process, console */
