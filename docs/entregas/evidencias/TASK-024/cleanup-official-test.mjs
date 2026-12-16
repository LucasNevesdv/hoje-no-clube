import pg from 'pg';
import process from 'node:process';
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
const client = await pool.connect();
try {
  await client.query('BEGIN');
  const { rows: accounts } = await client.query(`SELECT a.id,c.login_normalized FROM accounts a JOIN account_credentials c ON c.account_id=a.id ORDER BY a.id`);
  const { rows: saves } = await client.query(`SELECT account_id,id,manager_name,catalog_version_sha256,club_id,world_date::text
    FROM saves ORDER BY id`);
  if (accounts.length !== 1 || saves.length !== 2 || !accounts[0].login_normalized.startsWith('task024_') ||
      saves.some(s => s.account_id !== accounts[0].id || !s.manager_name.startsWith('TASK-024 ') ||
        s.catalog_version_sha256 !== 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') ||
      new Set(saves.map(s => s.club_id)).size !== 2) throw new Error('Disposable test identity does not match exactly; refusing cleanup');
  const { rows: copies } = await client.query('SELECT count(*)::int AS n FROM save_recovery_copies WHERE source_account_id=$1',[accounts[0].id]);
  if (copies[0].n !== 0) throw new Error('Recovery copies exist; refusing cleanup');
  process.stdout.write(`${JSON.stringify({ verifiedAccountId: accounts[0].id, saves: saves.map(s => ({ id:s.id,clubId:s.club_id,worldDate:s.world_date })) })}\n`);
  const deletion = await client.query('DELETE FROM accounts WHERE id=$1',[accounts[0].id]);
  if (deletion.rowCount !== 1) throw new Error('Account cleanup did not delete exactly one row');
  await client.query('COMMIT');
  process.stdout.write('Disposable TASK-024 account and its two saves removed.\n');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally { client.release(); await pool.end(); }
