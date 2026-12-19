import {evidencePath} from './qa-artifacts.mjs';
import {expectedPort,expectedCluster} from './qa-guard.mjs';
import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale',a='fixture-player-homonym-a',
 b='fixture-player-homonym-b',c='fixture-player-crossed';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
let app=createBackendComposition('test'),accountId;
const report={at:new Date().toISOString(),checks:[]};
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
async function effects(context){return(await db.query(`SELECT
 (SELECT count(*)::int FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2) alerts,
 (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) events,
 (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) receipts`,
 [context.accountId,context.saveId])).rows[0];}
async function alerts(context){return(await db.query(`SELECT occurrence_id,term_key,threshold_date::text,ends_on::text,
 created_game_date::text,active FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2
 ORDER BY occurrence_id,ends_on`,[context.accountId,context.saveId])).rows;}
async function ready(context){for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')return true;
 await app.worldInitializationWorker.runStep({saveId:context.saveId});}return false;}
async function override(context,player,owner,startsOn,endsOn,birthDate,moved=false){
 await db.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id,state_overrides)
 VALUES($1,$2,$3,$4,$5,$6::jsonb)`,[accountId,context.saveId,player,moved,moved?owner:null,
 JSON.stringify({contractData:{startsOn,endsOn},birthDate})]);
 await db.query(`INSERT INTO save_world_player_contract_overrides
 (account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
 VALUES($1,$2,$3,'active',$4,1,0)`,[accountId,context.saveId,player,owner]);}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0&&report.before.migrations>=30,'qa-before',report.before);
 const login=`qa_contract_identity_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const first=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Contract Identity',
  catalogVersion:fixture,clubId:club,slotNumber:1});
 const second=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Other Career',
  catalogVersion:fixture,clubId:club,slotNumber:2});
 const one={accountId,saveId:first.save.id},two={accountId,saveId:second.save.id};
 check(await ready(one)&&await ready(two),'two-saves-ready');
 await override(one,a,club,'2027-01-01','2027-07-01','2003-01-02');
 await override(one,b,club,'2027-01-01','2027-07-01','2003-01-01',true);
 await override(one,c,'fixture-club-lakeside','2027-01-01','2027-07-01','2000-01-01');
 await override(two,a,club,'2027-01-01','2027-07-01','2003-01-02');
 const roster=await app.worldStateReader.getRoster(one,club);
 const firstState=await app.worldAdvance.state(one);
 const [aPlayer,bPlayer]=[a,b].map(id=>roster.players.find(p=>p.occurrenceId===id));
 report.initial={worldDate:firstState.worldDate,next:firstState.nextCommitment,
  athletes:[aPlayer,bPlayer].map(p=>({id:p?.occurrenceId,name:p?.name,age:p?.ageYears,contract:p?.contract}))};
 check(Boolean(aPlayer&&bPlayer)&&aPlayer.name===bPlayer.name&&
  aPlayer.ageYears===23&&bPlayer.ageYears===24&&
  !aPlayer.contract.precontractEligible&&bPlayer.contract.precontractEligible,
  'homonyms-ages-23-24-identity-and-precontract',report.initial);
 check(firstState.nextCommitment?.kind==='contract'&&firstState.nextCommitment.date==='2027-01-01',
  'same-day-contract-alert-due',report.initial);
 const requested=await app.worldAdvance.request(one,randomUUID(),BigInt(firstState.revision));
 const janAlerts=await alerts(one),otherBefore=await effects(two);
 report.janAlerts=janAlerts;
 check(requested.alertsUpdated===true&&!requested.job&&janAlerts.filter(x=>x.active).length===2&&
  janAlerts.some(x=>x.occurrence_id===a&&x.active)&&janAlerts.some(x=>x.occurrence_id===b&&x.active)&&
  janAlerts.every(x=>x.occurrence_id!==c)&&otherBefore.alerts===0,
  'two-homonym-alerts-distinct-other-club-and-save-isolated',{request:requested,janAlerts,otherBefore});
 await app.close();app=createBackendComposition('test');
 const stable=await app.worldAdvance.state(one),beforeReads=await effects(one);
 const reads=[];for(let i=0;i<5;i++)reads.push(await app.worldAdvance.state(one));
 const afterReads=await effects(one);
 check(stable.contractAlerts.filter(x=>x.occurrenceId===a||x.occurrenceId===b).length===2&&
  reads.every(x=>x.contractAlerts.length===stable.contractAlerts.length)&&
  JSON.stringify(beforeReads)===JSON.stringify(afterReads),
  'restart-and-five-gets-read-only',{stable:stable.contractAlerts,beforeReads,afterReads});
 await db.query(`UPDATE save_world_player_overrides SET state_overrides=jsonb_set(state_overrides,
 '{contractData,endsOn}','"2027-07-02"'::jsonb)
 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,[accountId,one.saveId,a]);
 const next=await app.worldAdvance.state(one);
 const nextRequest=await app.worldAdvance.requestUntilForTest(one,randomUUID(),BigInt(next.revision),'2027-01-02');
 check(Boolean(nextRequest.job),'next-day-requested',{next:next.nextCommitment,job:nextRequest.job?.id});
 let terminal,steps=0;for(;steps<80;steps++){terminal=await app.worldAdvance.runStep(one.saveId);
  if(terminal.status==='completed'||terminal.status==='manual_stop'||terminal.status==='diagnostic')break;}
 const jan2=await app.worldAdvance.state(one),roster2=await app.worldStateReader.getRoster(one,club),
  finalAlerts=await alerts(one),otherAfter=await effects(two);
 const renewed=roster2.players.find(p=>p.occurrenceId===a);
 report.final={worldDate:jan2.worldDate,steps,terminal,
  athlete:{age:renewed?.ageYears,contract:renewed?.contract},alerts:finalAlerts,otherBefore,otherAfter};
 check(terminal.status==='completed'&&jan2.worldDate==='2027-01-02'&&renewed?.ageYears===24&&
  renewed.contract.precontractEligible,'birthday-24-and-world-date-confirmed',report.final);
 check(finalAlerts.filter(x=>x.occurrence_id===a).length===2&&
  finalAlerts.some(x=>x.occurrence_id===a&&x.ends_on==='2027-07-01'&&!x.active)&&
  finalAlerts.some(x=>x.occurrence_id===a&&x.ends_on==='2027-07-02'&&x.active&&
    x.threshold_date==='2027-01-02'&&x.created_game_date==='2027-01-02')&&
  finalAlerts.some(x=>x.occurrence_id===b&&x.active)&&
  JSON.stringify(otherBefore)===JSON.stringify(otherAfter),
  'renewal-deactivates-old-term-and-new-threshold-alert-isolated',report.final);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
 report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players&&
 report.after.migrations===report.before.migrations;if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-contract-identity.json'),JSON.stringify(report,null,2)+'\n');
 await app?.close();await db.end();}
