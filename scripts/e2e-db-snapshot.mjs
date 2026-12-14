import {mkdir,writeFile} from "node:fs/promises";
import {dirname,resolve} from "node:path";
import console from "node:console";
import pg from "pg";
import process from "node:process";

const label=process.argv[2];
if(!label||!/^[a-z0-9-]+$/i.test(label))throw new Error("Provide a safe snapshot label using letters, numbers or hyphens.");
const outputPath=resolve(`docs/entregas/evidencias/TASK-019.1/${label}.json`);
const snapshots=[];

for(const [name,variable,expectedDatabase] of [["development","MIGRATOR_DATABASE_URL","gestor_futebol_dev"],["test","TEST_MIGRATOR_DATABASE_URL","gestor_futebol_test"]]){
  const pool=new pg.Pool({connectionString:process.env[variable],max:1,application_name:"futebas-e2e-readonly-snapshot"});
  try{
    const identity=(await pool.query("select current_database() as database,current_user as role,version() as version")).rows[0];
    if(identity.database!==expectedDatabase||identity.role!=="futebas_migrator")throw new Error(`Refusing snapshot for unexpected ${name} connection identity.`);
    const active=(await pool.query("select source_sha256,status from catalog_import_versions where is_active")).rows[0]??null;
    const counts=(await pool.query(`select
        (select count(*)::int from accounts) as accounts,
        (select count(*)::int from saves) as saves,
        (select count(*)::int from schema_migrations) as migrations,
        (select max(version) from schema_migrations) as latest_migration,
        (select count(*)::int from catalog_import_versions where status='complete') as complete_catalog_versions,
        (select count(*)::int from save_world_initializations where status in ('pending','running')) as active_initialization_jobs`)).rows[0];
    const jobStates=(await pool.query("select status,count(*)::int as count from save_world_initializations group by status order by status")).rows;
    const officialSha="d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
    const official=(await pool.query(`select
        (select count(*)::int from catalog_countries where source_sha256=$1) as countries,
        (select count(*)::int from catalog_divisions where source_sha256=$1) as divisions,
        (select count(*)::int from catalog_clubs where source_sha256=$1) as clubs,
        (select count(*)::int from catalog_players where source_sha256=$1) as players,
        (select count(*)::int from catalog_player_positions where source_sha256=$1) as player_positions`,[officialSha])).rows[0];
    snapshots.push({name,database:identity.database,role:identity.role,postgresVersion:identity.version.match(/PostgreSQL ([^ ]+)/)?.[1]??"unknown",
      activeCatalog:active?{sha256:active.source_sha256,status:active.status}:null,counts,jobStates,officialCatalog:official});
  }finally{await pool.end();}
}

const admin=new pg.Pool({connectionString:process.env.DATABASE_ADMIN_URL,max:1,application_name:"futebas-e2e-readonly-snapshot"});
try{
  const identity=(await admin.query("select current_database() as database,current_user as role,version() as version")).rows[0];
  if(identity.database!=="postgres"||identity.role!=="postgres")throw new Error("Refusing metadata snapshot for unexpected administrative connection identity.");
  const metadata=(await admin.query(`select datname,pg_get_userbyid(datdba) as owner,shobj_description(oid,'pg_database') as marker,
      pg_size_pretty(pg_database_size(oid)) as size
    from pg_database where datname in ('gestor_futebol_dev','gestor_futebol_test') order by datname`)).rows;
  const activity=(await admin.query(`select datname,application_name,state,count(*)::int as count from pg_stat_activity
    where datname in ('gestor_futebol_dev','gestor_futebol_test') and pid<>pg_backend_pid()
    group by datname,application_name,state order by datname,application_name,state`)).rows;
  const report={capturedAt:new Date().toISOString(),label,observer:{database:identity.database,role:identity.role,postgresVersion:identity.version.match(/PostgreSQL ([^ ]+)/)?.[1]??"unknown"},databases:metadata,snapshots,activity};
  await mkdir(dirname(outputPath),{recursive:true});
  await writeFile(outputPath,`${JSON.stringify(report,null,2)}\n`,"utf8");
  console.log(JSON.stringify({output:outputPath,...report}));
}finally{await admin.end();}
