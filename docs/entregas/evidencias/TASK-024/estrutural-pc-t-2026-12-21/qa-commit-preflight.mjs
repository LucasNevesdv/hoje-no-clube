/* global process, console */
import pg from 'pg';

const expected = {
  cluster: '7719575185206327136',
  port: 5433,
  owner: 'futebas_migrator',
  catalog: 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'
};
const reports = [];
for (const [database, variable, marker] of [
  ['gestor_futebol_test', 'TEST_MIGRATOR_DATABASE_URL', 'futebas:task-004:test'],
  ['gestor_futebol_dev', 'MIGRATOR_DATABASE_URL', 'futebas:task-004:development']
]) {
  const pool = new pg.Pool({ connectionString: process.env[variable], max: 1 });
  try {
    const { rows: [identity] } = await pool.query(`SELECT current_database() db, current_user role,
      inet_server_port() port, (SELECT system_identifier::text FROM pg_control_system()) cluster,
      pg_get_userbyid(datdba) owner, shobj_description(oid, 'pg_database') marker
      FROM pg_database WHERE datname=current_database()`);
    if (identity.db !== database || identity.role !== expected.owner || identity.port !== expected.port ||
      identity.cluster !== expected.cluster || identity.owner !== expected.owner || identity.marker !== marker) {
      throw new Error(`${database}: identity mismatch`);
    }
    const { rows: [counts] } = await pool.query(`SELECT
      (SELECT count(*)::int FROM accounts) accounts,
      (SELECT count(*)::int FROM saves) saves,
      (SELECT count(*)::int FROM save_recovery_copies) copies,
      (SELECT count(*)::int FROM schema_migrations) migrations,
      (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
      (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256=$1) clubs,
      (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches,
      (SELECT count(*)::int FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=1) projections,
      (SELECT md5(coalesce(string_agg(row_to_json(s)::text, '|' ORDER BY s.id), '')) FROM saves s) saves_digest,
      (SELECT md5(coalesce(string_agg(row_to_json(w)::text, '|' ORDER BY w.save_id), '')) FROM save_worlds w) worlds_digest`,
    [expected.catalog]);
    const { rows: activity } = await pool.query(`SELECT state, count(*)::int count FROM pg_stat_activity
      WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend'
      GROUP BY state ORDER BY state`);
    if (counts.migrations !== (database === 'gestor_futebol_test' ? 31 : 30) || counts.players !== 78405 || counts.clubs !== 3326 ||
      counts.matches !== 8232 || counts.projections !== 1) throw new Error(`${database}: catalog/migrations mismatch`);
    if (database === 'gestor_futebol_test' && (counts.accounts !== 0 || counts.saves !== 0 || counts.copies !== 0)) {
      throw new Error('QA test contains protected accounts, saves or copies');
    }
    if (database === 'gestor_futebol_dev' && (counts.accounts !== 1 || counts.saves !== 1 || counts.copies !== 0)) {
      throw new Error('QA dev protected save inventory changed');
    }
    reports.push({ database, identity, counts, activity });
  } finally {
    await pool.end();
  }
}
console.log(JSON.stringify({ at: new Date().toISOString(), reports }));
