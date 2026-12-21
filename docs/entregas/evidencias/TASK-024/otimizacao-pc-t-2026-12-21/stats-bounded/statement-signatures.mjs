/* global process, URL */
import pg from 'pg';
import { createHash } from 'node:crypto';

const url = new URL(process.env.DATABASE_ADMIN_URL);
url.pathname = '/gestor_futebol_test';
const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
try {
  const { rows: [identity] } = await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster`);
  if (identity.db !== 'gestor_futebol_test' || identity.role !== 'postgres' || identity.port !== 5433 ||
      identity.cluster !== '7719575185206327136') throw new Error('QA identity mismatch');
  const { rows } = await pool.query(`SELECT queryid::text,query,calls::text,total_exec_time,rows::text
    FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database())
    ORDER BY total_exec_time DESC LIMIT 30`);
  const result = rows.map(row => {
    const normalized = row.query.replace(/\s+/g, ' ').trim();
    const withoutComments = normalized.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--.*?(?=\b(?:SELECT|INSERT|UPDATE|DELETE|WITH)\b)/gi, ' ').trim();
    const relations = [...withoutComments.matchAll(/\b(save_finance_obligations|save_finance_transactions|save_finance_entries|save_finance_openings|save_finance_recurring_cursors|events|event_outbox|save_world_advance_jobs|save_worlds|catalog_players|accounts)\b/gi)]
      .map(match => match[1].toLowerCase());
    return { queryid: row.queryid, signature: createHash('sha256').update(normalized).digest('hex'),
      verb: withoutComments.match(/^(SELECT|INSERT|UPDATE|DELETE|WITH)\b/i)?.[0].toUpperCase() ?? 'OTHER', relations: [...new Set(relations)].slice(0, 8),
      calls: row.calls, cumulativeMs: Math.round(row.total_exec_time), rows: row.rows };
  });
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), note: 'Cumulative after cleanup; no per-query deltas for null queryid', result }, null, 2)}\n`);
} finally { await pool.end(); }
