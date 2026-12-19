import {evidencePath} from './qa-artifacts.mjs';
import {expectedPort,expectedCluster} from './qa-guard.mjs';
import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {parseApiConfig} from '../../../../../backend/src/presentation/http/api-config.ts';
import {buildServer} from '../../../../../backend/src/presentation/http/server.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale',player='fixture-player-homonym-a';
const origin='http://127.0.0.1:5187';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const server=buildServer(parseApiConfig({...process.env,API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:origin}),
 undefined,app.authApplication,app.savesApplication,undefined,app.worldStateReader,
 app.tacticsApplication,undefined,app.worldAdvance);
const report={at:new Date().toISOString(),checks:[]};let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0,'qa-before',report.before);
 const login=`qa_unknown_contract_${randomUUID().replaceAll('-','')}`;
 const password=`${randomBytes(24).toString('base64url')}A7!`;
 await app.authApplication.createInitialAccount(login,password);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Unknown Contract',
  catalogVersion:fixture,clubId:club,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 await db.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
  VALUES($1,$2,$3,$4::jsonb)`,[accountId,context.saveId,player,
  JSON.stringify({contractData:{endsOn:'2027-06-01'},birthDate:'2002-01-01'})]);
 await db.query(`INSERT INTO save_world_player_contract_overrides
  (account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
  VALUES($1,$2,$3,'active',$4,1,400000)`,[accountId,context.saveId,player,club]);
 const loginResponse=await server.inject({method:'POST',url:'/auth/login',headers:{origin},payload:{login,password}});
 check(loginResponse.statusCode===200,'http-login',{status:loginResponse.statusCode});
 const cookie=String(loginResponse.headers['set-cookie']).split(';')[0];
 const [rosterResponse,profileResponse,directoryResponse,tacticsResponse]=await Promise.all([
  server.inject({method:'GET',url:`/saves/${context.saveId}/world/roster?clubId=${club}`,headers:{cookie}}),
  server.inject({method:'GET',url:`/saves/${context.saveId}/world/players/${player}`,headers:{cookie}}),
  server.inject({method:'GET',url:`/saves/${context.saveId}/world/players?clubId=${club}&name=Alex`,headers:{cookie}}),
  server.inject({method:'GET',url:`/saves/${context.saveId}/tactics?base=true`,headers:{cookie}})
 ]);
 check([rosterResponse,profileResponse,directoryResponse,tacticsResponse].every(response=>response.statusCode===200),
  'all-existing-readers-http-200',{statuses:[rosterResponse.statusCode,profileResponse.statusCode,
   directoryResponse.statusCode,tacticsResponse.statusCode]});
 const roster=rosterResponse.json().players.find(item=>item.occurrenceId===player);
 const profile=profileResponse.json();
 const directory=directoryResponse.json();
 const tactics=tacticsResponse.json();
 const state=await app.worldAdvance.state(context);
 report.readers={rosterContract:roster?.contract,profileContract:profile.contract,
  directoryKeys:Object.keys(directory),directoryFirst:directory.items?.find(item=>item.occurrenceId===player),
  tacticsPlayer:tactics.players?.find(item=>item.occurrenceId===player),worldTime:state};
 check(roster?.contract?.assignmentKind==='career-change'&&roster.contract.remaining.startsOn===null&&
  roster.contract.remaining.endsOn==='2027-06-01',
  'fixture-uses-later-contract-with-unknown-start-and-explicit-end',report.readers.rosterContract);
 const alertBefore=(await db.query(`SELECT count(*)::int n FROM save_contract_expiry_alerts
  WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,[accountId,context.saveId,player])).rows[0].n;
 const attempted=await app.worldAdvance.request(context,randomUUID(),BigInt(state.revision));
 const alertAfter=(await db.query(`SELECT count(*)::int n FROM save_contract_expiry_alerts
  WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,[accountId,context.saveId,player])).rows[0].n;
 report.alert={before:alertBefore,after:alertAfter,request:{job:attempted.job?.id,
  alertsUpdated:attempted.alertsUpdated,noCommitment:attempted.noCommitment}};
 check(profile.contract.remaining.state==='unknown'&&!profile.contract.precontractEligible&&
  roster.contract.remaining.state==='unknown'&&!roster.contract.precontractEligible&&
  state.nextCommitment?.kind!=='contract'&&alertAfter===alertBefore,
  'unknown-start-must-not-create-eligible-precontract-or-alert',
  {roster:roster.contract,profile:profile.contract,worldTime:state.nextCommitment,alert:report.alert});
 check(report.readers.directoryFirst?.contract?.remaining?.state==='unknown'&&
  report.readers.directoryFirst?.contract?.precontractEligible===false,
  'directory-agrees-with-roster-and-profile-on-unknown-contract',
  {directory:report.readers.directoryFirst});
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
 report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players;
 if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-unknown-contract.json'),JSON.stringify(report,null,2)+'\n');
 await server.close();await app.close();await db.end();}
