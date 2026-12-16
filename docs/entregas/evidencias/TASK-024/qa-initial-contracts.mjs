import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';
import {resolveCareerOrigin} from '../../../../backend/src/modules/tactics/domain/contract-dates.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const chosen='fixture-club-northvale';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
let app=createBackendComposition('test');
const accounts=[],report={at:new Date().toISOString(),checks:[]};
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
async function makeAccount(){const login=`qa_initial_contract_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 const id=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 accounts.push(id);return id;}
async function makeSave(accountId,slotNumber){const created=await app.savesApplication.create(accountId,randomUUID(),{
 managerName:'QA Initial Contract',catalogVersion:fixture,clubId:chosen,slotNumber});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')return context;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 throw Error('save-init-not-ready');}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
  identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
  report.before.active===fixture&&report.before.official_players===78405&&report.before.migrations===29,'qa-before',report.before);
 let oneYear,threeYears,fourYears;report.draws=[];
 for(let accountIndex=0;accountIndex<2&&(!oneYear||!threeYears||!fourYears);accountIndex++){
  const accountId=await makeAccount();
  for(let slot=1;slot<=5&&(!oneYear||!threeYears||!fourYears);slot++){
   const context=await makeSave(accountId,slot);
   const roster=await app.worldStateReader.getRoster(context,chosen);
   const east=await app.worldStateReader.getRoster(context,'fixture-club-eastfield');
   const lake=await app.worldStateReader.getRoster(context,'fixture-club-lakeside');
   const candidates=[...east.players,...lake.players];
   report.draws.push({slot,accountIndex,chosen:roster.players.map(p=>({id:p.occurrenceId,years:p.contract?.yearsRemaining})),
    other:candidates.map(p=>({id:p.occurrenceId,years:p.contract?.yearsRemaining,kind:p.contract?.assignmentKind}))});
   oneYear??=roster.players.find(p=>p.contract?.yearsRemaining===1&&
    p.contract.assignmentKind.startsWith('chosen-club'))?{context,player:roster.players.find(p=>p.contract?.yearsRemaining===1)}:null;
   threeYears??=candidates.find(p=>p.contract?.yearsRemaining===3&&p.contract.assignmentKind==='other-club-draw')
    ?{context,player:candidates.find(p=>p.contract?.yearsRemaining===3)}:null;
   fourYears??=candidates.find(p=>p.contract?.yearsRemaining===4&&p.contract.assignmentKind==='other-club-draw')
    ?{context,player:candidates.find(p=>p.contract?.yearsRemaining===4)}:null;
  }
 }
 check(Boolean(oneYear&&threeYears&&fourYears),'initial-draws-1-3-4-observed',{draws:report.draws});
 const originRows=(await db.query(`SELECT event_id,event_type,effective_game_date::text,payload,aggregate_revision::text
 FROM events WHERE account_id=$1 AND save_id=$2 AND event_type IN
 ('save.initialization-requested','save.initialization-completed')`,[oneYear.context.accountId,oneYear.context.saveId])).rows;
 const receiptRows=(await db.query(`SELECT command_id,command_type,expected_revision::text,result
 FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND command_type IN
 ('save.create','save.initialization-completed')`,[oneYear.context.accountId,oneYear.context.saveId])).rows;
 const origin=resolveCareerOrigin(oneYear.context.saveId,originRows,receiptRows);
 report.origin=origin;
 check(origin?.date==='2027-01-01'&&origin.source==='initialization_event',
  'legacy-origin-recoverable-from-immutable-event',{origin,eventCount:originRows.length,receiptCount:receiptRows.length});
 for(const [label,sample,years] of [['chosen-one',oneYear,1],['other-three',threeYears,3],['other-four',fourYears,4]]){
  const profile=await app.worldStateReader.getPlayerProfile(sample.context,sample.player.occurrenceId);
  const terms=profile.contract?.remaining;
  report[label]={occurrenceId:sample.player.occurrenceId,kind:profile.contract?.assignmentKind,years,terms};
  check(terms?.startsOn==='2027-01-01'&&terms.endsOn===`${2027+years}-01-01`&&
   terms.years===years&&terms.state==='active'&&
   (label==='chosen-one'?profile.contract.assignmentKind.startsWith('chosen-club'):
    profile.contract.assignmentKind==='other-club-draw'),
   `anchored-initial-contract-${label}`,report[label]);
 }
 const profile=await app.worldStateReader.getPlayerProfile(oneYear.context,oneYear.player.occurrenceId);
 const directory=await app.worldStateReader.searchPlayers(oneYear.context,{occurrenceIds:[oneYear.player.occurrenceId],pageSize:1});
 check(directory.items.length===1&&directory.items[0].contract?.remaining?.endsOn===profile.contract.remaining.endsOn&&
  directory.items[0].contract.remaining.text===oneYear.player.contract.remaining.text&&
  profile.contract.remaining.text===oneYear.player.contract.remaining.text,
  'roster-profile-directory-agree-before-advance',{roster:oneYear.player.contract.remaining,
   profile:profile.contract.remaining,directory:directory.items[0].contract.remaining});
 const state=await app.worldAdvance.state(oneYear.context);
 const request=await app.worldAdvance.requestUntilForTest(oneYear.context,randomUUID(),BigInt(state.revision),'2027-01-02');
 check(Boolean(request.job),'one-day-requested',{job:request.job?.id});
 let terminal,steps=0;for(;steps<80;steps++){terminal=await app.worldAdvance.runStep(oneYear.context.saveId);
  if(terminal.status==='completed'||terminal.status==='manual_stop'||terminal.status==='diagnostic')break;}
 await app.close();app=createBackendComposition('test');
 const afterState=await app.worldAdvance.state(oneYear.context);
 const afterProfile=await app.worldStateReader.getPlayerProfile(oneYear.context,oneYear.player.occurrenceId);
 report.afterAdvance={worldDate:afterState.worldDate,steps,terminal,remaining:afterProfile.contract.remaining};
 check(terminal.status==='completed'&&afterState.worldDate==='2027-01-02'&&
  afterProfile.contract.remaining.startsOn==='2027-01-01'&&
  afterProfile.contract.remaining.endsOn==='2028-01-01'&&
  afterProfile.contract.remaining.text!==profile.contract.remaining.text,
  'one-year-origin-anchored-after-advance-and-reopen',report.afterAdvance);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{for(const accountId of accounts)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&
 report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405&&
 report.after.migrations===29;if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/qa-initial-contracts.json',JSON.stringify(report,null,2)+'\n');
 await app?.close();await db.end();}
