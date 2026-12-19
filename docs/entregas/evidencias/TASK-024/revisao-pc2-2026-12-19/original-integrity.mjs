import pg from 'pg';
import process from 'node:process';

// Read-only verification of original PC2 data. No row contents or credentials leave PostgreSQL.
const reports = [];
for (const [name, key] of [['gestor_futebol_dev', 'MIGRATOR_DATABASE_URL'], ['gestor_futebol_test', 'TEST_MIGRATOR_DATABASE_URL']]) {
  const pool = new pg.Pool({ connectionString: process.env[key], max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const identity = (await client.query(`SELECT current_database() db,current_user role,inet_server_port() port,
      (SELECT system_identifier::text FROM pg_control_system()) cluster,
      pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker
      FROM pg_database WHERE datname=current_database()`)).rows[0];
    if (identity.cluster !== '7693707778594683308' || identity.port !== 5432 || identity.db !== name ||
        identity.role !== 'futebas_migrator' || identity.owner !== 'futebas_migrator' ||
        identity.marker !== `futebas:task-004:${name.endsWith('_dev') ? 'development' : 'test'}`) {
      throw Error('Original PC2 identity mismatch; no mutation performed');
    }
    const tables = (await client.query(`SELECT tablename FROM pg_tables WHERE schemaname='public'
      AND (tablename IN ('accounts','saves','save_recovery_copies','events','event_outbox','command_receipts')
        OR tablename LIKE 'save_world%' OR tablename LIKE 'save_finance%' OR tablename LIKE 'save_tactics%'
        OR tablename LIKE 'catalog_%') ORDER BY tablename`)).rows;
    const inventory = [];
    for (const { tablename } of tables) {
      if (!/^[a-z_]+$/.test(tablename)) throw Error('Unexpected table identifier');
      const result = (await client.query(`SELECT count(*)::text count,
        md5(coalesce(string_agg(row_digest, '' ORDER BY row_digest),'')) digest
        FROM (SELECT md5(to_jsonb(t)::text) row_digest FROM "${tablename}" t) rows`)).rows[0];
      inventory.push({ table: tablename, ...result });
    }
    reports.push({ identity, inventory });
    await client.query('ROLLBACK');
  } finally { client.release(); await pool.end(); }
}
process.stdout.write(JSON.stringify({ at: new Date().toISOString(), reports }, null, 2) + '\n');
