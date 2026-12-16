import process from 'node:process';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const report={at:new Date().toISOString(),deleted:[]};
try{
 const gate=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,
  (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
  (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
  (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];
 report.gate=gate;
 if(gate.db!=='gestor_futebol_test'||gate.role!=='futebas_migrator'||gate.port!==5433||gate.cluster!=='7719575185206327136'||gate.accounts||gate.saves||gate.copies||gate.active!==fixture||gate.official_players!==78405)throw Error('qa-gate');
 const versions=(await pool.query(`SELECT source_sha256,source_file,is_active FROM catalog_import_versions WHERE source_file='qa/task024-revenue-agenda'`)).rows;
 report.versions=versions;
 if(versions.length!==1||versions[0].is_active||versions[0].source_sha256===fixture||versions[0].source_sha256===official)throw Error('variant-gate');
 const sha=versions[0].source_sha256;
 const client=await pool.connect();
 try{await client.query('BEGIN');
  for(const table of ['catalog_world_match_templates','catalog_world_edition_templates','catalog_world_calendar_templates','catalog_world_player_base','catalog_world_club_base','catalog_world_base_versions','catalog_alignment_editions','catalog_players','catalog_import_versions']){
   const result=await client.query(`DELETE FROM ${table} WHERE source_sha256=$1`,[sha]);report.deleted.push({table,count:result.rowCount});
  }
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 report.after=(await pool.query(`SELECT (SELECT count(*)::int FROM catalog_import_versions WHERE source_sha256=$1) variant_versions,
  (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
  (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
  (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$2) official_players`,[sha,official])).rows[0];
 if(report.after.variant_versions||report.after.accounts||report.after.saves||report.after.copies||report.after.active!==fixture||report.after.official_players!==78405)throw Error('postflight');
 report.cleanupPassed=true;
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{await writeFile('docs/entregas/evidencias/TASK-024/qa-revenue-cleanup.json',JSON.stringify(report,null,2)+'\n');await pool.end();}
