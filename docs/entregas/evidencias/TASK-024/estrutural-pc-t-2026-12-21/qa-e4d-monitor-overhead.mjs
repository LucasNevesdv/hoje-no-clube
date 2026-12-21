import pg from 'pg';
import {performance} from 'node:perf_hooks';
import {writeFile} from 'node:fs/promises';

const url=new URL(process.env.DATABASE_ADMIN_URL);
if(url.hostname!=='127.0.0.1'||url.port!=='5433'||url.username!=='postgres')throw Error('Unsafe admin target');
url.pathname='/gestor_futebol_test';
const c=new pg.Client({connectionString:url.toString()});
const output={at:new Date().toISOString(),samples:[]};
try{
 await c.connect();
 const id=(await c.query(`SELECT current_database() db,inet_server_port() port,
  (SELECT system_identifier::text FROM pg_control_system()) cluster,
  (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) marker`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136'||id.marker!=='futebas:task-004:test')throw Error('QA identity mismatch');
 output.identity=id;
 const counts=(await c.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
  (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies`)).rows[0];
 if(Object.values(counts).some(Number))throw Error('QA not empty');
 output.before=counts;
 await c.query('BEGIN');
 await c.query(`CREATE TEMP TABLE monitor_parent(account_id uuid,save_id uuid,group_id uuid,
  PRIMARY KEY(account_id,save_id,group_id)) ON COMMIT DROP`);
 await c.query(`INSERT INTO monitor_parent SELECT '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  ('00000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid FROM generate_series(1,3325)i`);
 await c.query(`CREATE TEMP TABLE monitor_child(account_id uuid,save_id uuid,group_id uuid,
  source_type text,source_id text,installment integer,amount bigint,
  PRIMARY KEY(account_id,save_id,source_type,source_id,installment),
  FOREIGN KEY(account_id,save_id,group_id) REFERENCES monitor_parent(account_id,save_id,group_id)) ON COMMIT DROP`);
 await c.query(`CREATE INDEX monitor_child_group_idx ON monitor_child(group_id,account_id,save_id)`);
 for(const [track,functions] of [['all','all'],['top','none'],['top','none'],['all','all']]){
  await c.query('TRUNCATE monitor_child');
  await c.query(`SET LOCAL pg_stat_statements.track='${track}'`);
  await c.query(`SET LOCAL track_functions='${functions}'`);
  const started=performance.now();
  const inserted=await c.query(`INSERT INTO monitor_child SELECT
    '00000000-0000-0000-0000-000000000001'::uuid,
    '00000000-0000-0000-0000-000000000002'::uuid,
    ('00000000-0000-0000-0000-'||lpad(((i-1)%3325+1)::text,12,'0'))::uuid,
    'salary.player','player-'||i,1,10000 FROM generate_series(1,78328)i`);
  output.samples.push({track,functions,rows:inserted.rowCount,elapsedMs:performance.now()-started});
 }
 await c.query('ROLLBACK');
 output.after=(await c.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
  (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies`)).rows[0];
 await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4d-monitor-overhead.json',JSON.stringify(output,null,2));
 console.log(JSON.stringify(output));
}finally{await c.end();}
