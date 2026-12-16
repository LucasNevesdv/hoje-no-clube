import process from 'node:process';
import {randomUUID,randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';
import {parseApiConfig} from '../../../../backend/src/presentation/http/api-config.ts';
import {buildServer} from '../../../../backend/src/presentation/http/server.ts';
import {nodePayloadHasher} from '../../../../backend/src/modules/save-context/infrastructure/postgres/node-runtime-services.ts';
const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const clubId='fixture-club-northvale',occurrenceId='fixture-player-homonym-a',origin='http://127.0.0.1:5185';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const server=buildServer(parseApiConfig({...process.env,API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:origin}),undefined,
  app.authApplication,app.savesApplication,undefined,app.worldStateReader,undefined,undefined,app.worldAdvance);
const report={at:new Date().toISOString(),checks:[]};let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
try{
 const identity=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&report.before.active===fixture&&report.before.official_players===78405,'qa-before',report.before);
 const login=`qa_premature_${randomUUID().replaceAll('-','')}`,password=`${randomBytes(24).toString('base64url')}A7!`;
 await app.authApplication.createInitialAccount(login,password);
 accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Premature Alert',catalogVersion:fixture,clubId,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const startsOn='2027-03-01',endsOn='2027-04-01';
 await pool.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4::jsonb)`,
  [accountId,context.saveId,occurrenceId,JSON.stringify({contractData:{startsOn,endsOn}})]);
 const state=await app.worldAdvance.state(context);
 await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),'2027-01-02');
 for(let i=0;i<10;i++){const step=await app.worldAdvance.runStep(context.saveId);if(step.status==='completed')break;}
 check((await app.worldAdvance.state(context)).worldDate==='2027-01-02','actual-world-date-before-start');
 const key=nodePayloadHasher.hash({clubId,occurrenceId,startsOn,endsOn});
 await pool.query(`INSERT INTO save_contract_expiry_alerts(account_id,save_id,occurrence_id,term_key,threshold_date,ends_on,created_game_date,active)
  VALUES($1,$2,$3,$4,'2026-10-01','2027-04-01','2027-01-02',true)`,[accountId,context.saveId,occurrenceId,key]);
 const loginResponse=await server.inject({method:'POST',url:'/auth/login',headers:{origin},payload:{login,password}});
 check(loginResponse.statusCode===200,'login',{http:loginResponse.statusCode});
 const cookie=String(loginResponse.headers['set-cookie']).split(';')[0];
 const response=await server.inject({method:'GET',url:`/saves/${context.saveId}/world-time`,headers:{cookie}});
 report.http={status:response.statusCode,worldDate:response.json().worldDate,contractAlerts:response.json().contractAlerts};
 check(response.statusCode===200&&report.http.worldDate==='2027-01-02','world-time-get',report.http);
 check(!report.http.contractAlerts.some(alert=>alert.occurrenceId===occurrenceId),
  'legacy-premature-alert-not-visible-before-checkpoint',report.http);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 try{if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);report.after=await counts();
  report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/desenvolvedor-premature-alert-get.json',JSON.stringify(report,null,2)+'\n');
 await server.close();await app.close();await pool.end();
}
