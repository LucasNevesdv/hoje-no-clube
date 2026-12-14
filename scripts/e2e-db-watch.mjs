import {appendFileSync, mkdirSync} from "node:fs";
import console from "node:console";
import {dirname, resolve} from "node:path";
import pg from "pg";
import process from "node:process";
import {clearInterval, setInterval} from "node:timers";

const databaseUrl=process.env.DATABASE_ADMIN_URL;
if(!databaseUrl)throw new Error("DATABASE_ADMIN_URL is required for read-only lock diagnostics.");
const outputPath=resolve(process.env.E2E_DB_DIAGNOSTICS_FILE??"test-results/e2e-postgres.ndjson");
mkdirSync(dirname(outputPath),{recursive:true});
const pool=new pg.Pool({connectionString:databaseUrl,max:1,application_name:"futebas-e2e-readonly-watcher"});
let closing=false;

function write(event,details={}){
  const row={at:new Date().toISOString(),event,...details};
  appendFileSync(outputPath,`${JSON.stringify(row)}\n`,"utf8");
  console.log(JSON.stringify(row));
}

function redactSql(query){
  return query.replace(/\s+/g," ").replace(/'(?:''|[^'])*'/g,"'<literal>'").replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi,"<uuid>").slice(0,240);
}

const identity=await pool.query("select current_database() as database,current_user as role,version() as version");
if(identity.rows[0]?.database!=="postgres"||identity.rows[0]?.role!=="postgres"){
  await pool.end();
  throw new Error("Readonly watcher refused: expected the local postgres administrator connection.");
}
write("watch-start",{database:"gestor_futebol_test",observerDatabase:identity.rows[0].database,observerRole:identity.rows[0].role,postgresVersion:identity.rows[0].version.match(/PostgreSQL ([^ ]+)/)?.[1]??"unknown"});

async function sample(){
  const activity=await pool.query(`SELECT pid,application_name,state,wait_event_type,wait_event,
      EXTRACT(EPOCH FROM (clock_timestamp()-query_start))::int AS query_age_seconds,
      pg_blocking_pids(pid) AS blocking_pids,left(query,500) AS query
    FROM pg_stat_activity
    WHERE datname='gestor_futebol_test' AND pid<>pg_backend_pid() AND state<>'idle'
    ORDER BY query_start NULLS LAST`);
  const locks=await pool.query(`SELECT activity.pid,relation::regclass::text AS relation,mode,granted,
      activity.wait_event_type,activity.wait_event
    FROM pg_locks lock
    LEFT JOIN pg_stat_activity activity ON activity.pid=lock.pid
    WHERE activity.datname='gestor_futebol_test' AND activity.pid<>pg_backend_pid() AND NOT lock.granted
    ORDER BY activity.pid,relation::regclass::text`);
  const rows=activity.rows.map(row=>({...row,query:redactSql(row.query??"")}));
  const result={activity:rows,ungrantedLocks:locks.rows};
  if(rows.length||locks.rowCount)write("activity",result);
  return {activeQueries:rows.length,blockedLocks:locks.rowCount};
}

const timer=setInterval(()=>{void sample().catch(error=>write("watch-error",{errorType:error instanceof Error?error.name:"unknown"}));},2000);
const shutdown=async()=>{
  if(closing)return;closing=true;clearInterval(timer);
  try{await sample();}catch(error){write("watch-error",{errorType:error instanceof Error?error.name:"unknown"});}
  write("watch-end");await pool.end();
};
process.once("SIGINT",()=>void shutdown().finally(()=>process.exit(0)));
process.once("SIGTERM",()=>void shutdown().finally(()=>process.exit(0)));
