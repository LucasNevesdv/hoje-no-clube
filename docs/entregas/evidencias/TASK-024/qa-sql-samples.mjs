import pg from 'pg';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { setTimeout } from 'node:timers/promises';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
const samples = new Map();
const started = performance.now();
try {
  while (performance.now() - started < 15_000) {
    const { rows } = await pool.query(`SELECT state,wait_event_type,wait_event,
      extract(epoch from clock_timestamp()-query_start)::numeric(10,3) AS query_seconds,
      left(regexp_replace(query,'[[:space:]]+',' ','g'),100) AS query
      FROM pg_stat_activity WHERE datname='gestor_futebol_test' AND application_name='gestor-de-futebol'`);
    for (const row of rows) {
      const key = `${row.state}|${row.wait_event_type ?? ''}|${row.wait_event ?? ''}|${row.query ?? ''}`;
      const sample = samples.get(key) ?? { count: 0, maxQuerySeconds: 0 };
      sample.count += 1;
      sample.maxQuerySeconds = Math.max(sample.maxQuerySeconds, Number(row.query_seconds) || 0);
      samples.set(key, sample);
    }
    await setTimeout(25);
  }
  process.stdout.write(JSON.stringify({ at:new Date().toISOString(), durationMs:Math.round(performance.now()-started),
    samples:[...samples].map(([key,value])=>({ key,...value })).sort((a,b)=>b.count-a.count) },null,2));
} finally { await pool.end(); }
