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
const club='fixture-club-northvale',player='fixture-player-homonym-a';
const origin='http://127.0.0.1:5185';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const server=buildServer(parseApiConfig({...process.env,API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:origin}),undefined,
  app.authApplication,app.savesApplication,undefined,app.worldStateReader,undefined,undefined,app.worldAdvance);
const report={at:new Date().toISOString(),checks:[]};
let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return (await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
 (SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
try{
 const identity=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&report.before.active===fixture&&report.before.official_players===78405,'qa-before',report.before);
 const login=`qa_future_${randomUUID().replaceAll('-','')}`,password=`${randomBytes(24).toString('base64url')}A7!`;
 await app.authApplication.createInitialAccount(login,password);
 accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Future Contract',catalogVersion:fixture,clubId:club,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 await pool.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
  VALUES($1,$2,$3,$4::jsonb)`,[accountId,context.saveId,player,JSON.stringify({contractData:{startsOn:'2027-07-01',endsOn:'2027-08-01'}})]);
 const initial=await app.worldAdvance.state(context);
 await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(initial.revision),'2027-03-01');
 let steps=0;for(;steps<280;steps++){const step=await app.worldAdvance.runStep(context.saveId);if(step.status==='completed')break;}
 const state=await app.worldAdvance.state(context);check(state.worldDate==='2027-03-01','advanced-to-before-start',{steps,date:state.worldDate});
 const loginResponse=await server.inject({method:'POST',url:'/auth/login',headers:{origin},payload:{login,password}});
 check(loginResponse.statusCode===200,'login',{http:loginResponse.statusCode});
 const cookie=String(loginResponse.headers['set-cookie']).split(';')[0];
 const rosterResponse=await server.inject({method:'GET',url:`/saves/${context.saveId}/world/roster?clubId=${club}`,headers:{cookie}});
 const profileResponse=await server.inject({method:'GET',url:`/saves/${context.saveId}/world/players/${player}`,headers:{cookie}});
 check(rosterResponse.statusCode===200&&profileResponse.statusCode===200,'http-roster-profile',
  {rosterHttp:rosterResponse.statusCode,profileHttp:profileResponse.statusCode});
 const roster=rosterResponse.json().players.find(x=>x.occurrenceId===player);
 const profile=profileResponse.json();
 const alerts=(await pool.query(`SELECT occurrence_id,threshold_date::text,ends_on::text,created_game_date::text,active
  FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,[accountId,context.saveId,player])).rows;
 report.scenario={date:state.worldDate,startsOn:'2027-07-01',endsOn:'2027-08-01',ageYears:profile.ageYears,
  rosterContract:roster?.contract,profileContract:profile.contract,alerts};
 check(roster?.contract?.remaining?.startsOn==='2027-07-01'&&profile.contract?.remaining?.startsOn==='2027-07-01','effective-future-term-in-api');
 check(roster.contract.remaining.state==='future'&&profile.contract.remaining.state==='future'&&
   !roster.contract.remaining.withinSixMonths&&!profile.contract.remaining.withinSixMonths,'future-state-before-start',report.scenario);
 check(!roster.contract.precontractEligible&&!profile.contract.precontractEligible&&!alerts.some(x=>x.active),
  'future-term-not-eligible-or-alerted-before-start',report.scenario);
 const termKey=nodePayloadHasher.hash({clubId:club,occurrenceId:player,startsOn:'2027-07-01',endsOn:'2027-08-01'});
 await pool.query(`INSERT INTO save_contract_expiry_alerts
  (account_id,save_id,occurrence_id,term_key,threshold_date,ends_on,created_game_date)
  VALUES($1,$2,$3,$4,'2027-02-01','2027-08-01','2027-02-01')`,[accountId,context.saveId,player,termKey]);
 await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),'2027-04-01');
 let legacyReached=false;for(let i=0;i<200;i++){const step=await app.worldAdvance.runStep(context.saveId);if(step.status==='completed'){legacyReached=true;break;}if(step.status==='manual_stop'||step.status==='diagnostic')throw Error(`legacy-step-${step.status}`);}
 const beforeStart=await app.worldAdvance.state(context);
 const legacyAlert=(await pool.query(`SELECT active,created_game_date::text FROM save_contract_expiry_alerts
   WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3 AND term_key=$4`,[accountId,context.saveId,player,termKey])).rows;
 report.legacy={date:beforeStart.worldDate,alert:legacyAlert};
 check(legacyReached&&beforeStart.worldDate==='2027-04-01'&&legacyAlert.length===1&&!legacyAlert[0].active,
   'premature-legacy-alert-inactivated',report.legacy);
 await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(beforeStart.revision),'2027-06-30');
 let eveReached=false;for(let i=0;i<700;i++){const step=await app.worldAdvance.runStep(context.saveId);if(step.status==='completed'){eveReached=true;break;}if(step.status==='manual_stop'||step.status==='diagnostic')throw Error(`eve-step-${step.status}`);}
 const eve=await app.worldAdvance.state(context);
 check(eveReached&&eve.worldDate==='2027-06-30','reached-day-before-effective-start',{date:eve.worldDate});
 await pool.query(`UPDATE save_contract_expiry_alerts SET active=true,threshold_date='2027-02-01',created_game_date='2027-02-01'
   WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3 AND term_key=$4`,[accountId,context.saveId,player,termKey]);
 const directBefore=await app.worldAdvance.state(context);
 check(!directBefore.contractAlerts.some(x=>x.occurrenceId===player),'active-legacy-metadata-hidden-on-eve',
   {date:directBefore.worldDate,alerts:directBefore.contractAlerts});
 await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(directBefore.revision),'2027-07-01');
 let startReached=false;for(let i=0;i<1000;i++){const step=await app.worldAdvance.runStep(context.saveId);if(step.status==='completed'){startReached=true;break;}if(step.status==='manual_stop'||step.status==='diagnostic')throw Error(`start-step-${step.status}`);}
 const atStart=await app.worldAdvance.state(context);
 const activeAlert=(await pool.query(`SELECT threshold_date::text,created_game_date::text,ends_on::text,active
   FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,[accountId,context.saveId,player])).rows;
 const activeProfile=(await server.inject({method:'GET',url:`/saves/${context.saveId}/world/players/${player}`,headers:{cookie}})).json();
 report.start={date:atStart.worldDate,alert:activeAlert,remaining:activeProfile.contract?.remaining};
 check(startReached&&atStart.worldDate==='2027-07-01'&&activeProfile.contract?.remaining.state==='active'&&
   activeProfile.contract.precontractEligible&&activeAlert.length===1&&activeAlert[0].active&&
   activeAlert[0].created_game_date==='2027-07-01'&&activeAlert[0].threshold_date==='2027-07-01'&&
   atStart.contractAlerts.some(x=>x.occurrenceId===player&&x.thresholdDate==='2027-07-01'),
   'alert-and-eligibility-at-effective-start',report.start);
 await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(atStart.revision),'2027-08-01');
 let endReached=false;for(let i=0;i<300;i++){const step=await app.worldAdvance.runStep(context.saveId);if(step.status==='completed'){endReached=true;break;}if(step.status==='manual_stop'||step.status==='diagnostic')throw Error(`end-step-${step.status}`);}
 const atEnd=await app.worldAdvance.state(context);
 const endedAlert=(await pool.query(`SELECT active FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,
   [accountId,context.saveId,player])).rows;
 const endedProfile=(await server.inject({method:'GET',url:`/saves/${context.saveId}/world/players/${player}`,headers:{cookie}})).json();
 report.end={date:atEnd.worldDate,alert:endedAlert,remaining:endedProfile.contract?.remaining};
 check(endReached&&atEnd.worldDate==='2027-08-01'&&endedProfile.contract?.remaining.state==='expired'&&
   !endedProfile.contract.precontractEligible&&endedAlert.length===1&&!endedAlert[0].active,'alert-inactive-at-end',report.end);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{
 try{if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);report.after=await counts();
  report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405;
  if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/desenvolvedor-future-contract-api.json',JSON.stringify(report,null,2)+'\n');
 await server.close();await app.close();await pool.end();
}
