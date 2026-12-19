import {evidencePath} from './qa-artifacts.mjs';
import {expectedPort,expectedCluster} from './qa-guard.mjs';
import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
async function effects(context,club){const overview=await app.financeApplication.overview(context,club,'month','full');
 const dbRows=(await db.query(`SELECT
  (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
   AND club_id=$3 AND source_type='salary.player') obligations,
  (SELECT count(*)::int FROM save_finance_transactions t JOIN save_finance_obligations o
   ON o.account_id=t.account_id AND o.save_id=t.save_id AND o.settlement_transaction_id=t.transaction_id
   WHERE o.account_id=$1 AND o.save_id=$2 AND o.club_id=$3) transactions,
  (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=$1
   AND save_id=$2 AND club_id=$3 AND account_code='cash') cash_delta`,
 [context.accountId,context.saveId,club])).rows[0];
 return{gameDate:overview.gameDate,cash:overview.summary.cashCents,opening:overview.summary.openingCents,
  contracted:overview.projections.find(p=>p.end==='2027-01-31')?.contractedCents,
  payables:overview.projections.find(p=>p.end==='2027-01-31')?.payablesCents,...dbRows};}
async function advance(context){const state=await app.worldAdvance.state(context);
 const request=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),'2027-01-31');
 let status,steps=0;for(;steps<100;steps++){const run=await app.worldAdvance.runStep(context.saveId);status=run.status;
  if(status==='completed'||status==='manual_stop'||status==='diagnostic')break;}
 return{job:request.job?.id,status,steps:steps+1};}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0&&report.before.migrations>=30,'qa-before',report.before);
 const login=`qa_two_finance_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const careers=[];
 for(const [club,slot] of [['fixture-club-northvale',1],['fixture-club-eastfield',2]]){
  const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Two Finance',
   catalogVersion:fixture,clubId:club,slotNumber:slot});
  const context={accountId,saveId:created.save.id};
  for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
   await app.worldInitializationWorker.runStep({saveId:context.saveId});}
  check((await app.savesApplication.get(context))?.status==='ready',`save-${slot}-ready`);
  careers.push({club,context});
 }
 const [first,second]=careers;
 const beforeA=await effects(first.context,first.club),beforeB=await effects(second.context,second.club);
 report.beforeFinances={a:beforeA,b:beforeB};
 check(beforeA.gameDate==='2027-01-01'&&beforeB.gameDate==='2027-01-01'&&
  BigInt(beforeA.payables)>0n&&BigInt(beforeB.payables)>0n&&
  beforeA.transactions===0&&beforeB.transactions===0,
  'two-projections-before-without-realized-transactions',report.beforeFinances);
 const firstJob=await advance(first.context);
 const afterA=await effects(first.context,first.club),middleB=await effects(second.context,second.club);
 check(firstJob.status==='completed'&&afterA.gameDate==='2027-01-31'&&
  afterA.cash===beforeA.contracted&&afterA.transactions>0&&
  BigInt(afterA.opening)+BigInt(afterA.cash_delta)===BigInt(afterA.cash),
  'first-save-realized-equals-contracted-projection',{beforeA,afterA,firstJob});
 check(JSON.stringify(beforeB)===JSON.stringify(middleB),
  'other-save-finance-unchanged-while-first-advanced',{beforeB,middleB});
 const secondJob=await advance(second.context);
 const afterB=await effects(second.context,second.club),finalA=await effects(first.context,first.club);
 report.final={beforeA,beforeB,afterA,afterB,firstJob,secondJob};
 check(secondJob.status==='completed'&&afterB.gameDate==='2027-01-31'&&
  afterB.cash===beforeB.contracted&&afterB.transactions>0&&
  BigInt(afterB.opening)+BigInt(afterB.cash_delta)===BigInt(afterB.cash)&&
  JSON.stringify(afterA)===JSON.stringify(finalA)&&firstJob.job!==secondJob.job,
  'second-save-realized-separately-and-first-unchanged',report.final);
 const sameDay=(await db.query(`SELECT save_id,club_id,beneficiary_id,due_date::text,settled_game_date::text,
 count(*)::int n FROM save_finance_obligations WHERE account_id=$1 AND source_type='salary.player'
 AND due_date='2027-01-31' GROUP BY save_id,club_id,beneficiary_id,due_date,settled_game_date
 ORDER BY save_id,club_id,beneficiary_id`,[accountId])).rows;
 report.sameDay=sameDay;
 check(sameDay.length>=2&&sameDay.every(x=>x.n===1&&x.settled_game_date==='2027-01-31')&&
  new Set(sameDay.map(x=>x.save_id)).size===2,
  'same-day-identities-unique-across-two-saves',report.sameDay);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
 report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players&&
 report.after.migrations===report.before.migrations;if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-finance-two-saves.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}
