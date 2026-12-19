import {evidencePath} from './qa-artifacts.mjs';
import {expectedPort,expectedCluster} from './qa-guard.mjs';
import process from 'node:process';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import pg from 'pg';
import { createBackendComposition } from '../../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[],scenarios:[]};
let accountId;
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
 const login=`qa_cash_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 for(const [index,cash] of [99,0].entries()){
  const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:`QA Cash ${cash}`,
   catalogVersion:fixture,clubId:club,slotNumber:index+1});
  const context={accountId,saveId:created.save.id};
  for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
   await app.worldInitializationWorker.runStep({saveId:context.saveId});}
  check((await app.savesApplication.get(context))?.status==='ready',`save-${cash}-ready`);
  const before=await app.worldAdvance.state(context);
  const sourceId=`qa-cash-${cash}-${randomUUID()}`;
  await app.financeApplication.createObligation(context,randomUUID(),BigInt(before.revision),{
   direction:'payable',clubId:club,counterpartyType:'person',counterpartyId:null,counterpartyName:'Credor QA',
   beneficiaryId:`qa-beneficiary-${cash}`,beneficiaryName:'Credor QA',category:'Teste de caixa',
   sourceType:'qa.task024.cash-boundary',sourceId,installmentNumber:1,amountCents:'100',
   dueDate:'2027-01-01',currency:'BRL'
  });
  const changed=await db.query(`UPDATE save_finance_openings SET opening_balance_cents=$3
   WHERE account_id=$1 AND save_id=$2 AND club_id=$4`,[accountId,context.saveId,cash,club]);
  check(changed.rowCount===1,`opening-own-save-${cash}`,{rows:changed.rowCount});
  const state=await app.worldAdvance.state(context);
  const request=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),'2027-01-02');
  check(request.job?.targetDate==='2027-01-02',`request-${cash}-accepted`,{target:request.job?.targetDate});
  let terminal,steps=0;
  for(;steps<25;steps++){terminal=await app.worldAdvance.runStep(context.saveId);
   if(terminal.status==='completed'||terminal.status==='diagnostic'||terminal.status==='manual_stop')break;}
  const after=await app.worldAdvance.state(context);
  const rows=(await db.query(`SELECT o.state,o.amount_cents::text amount_cents,o.settlement_transaction_id,
   (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
     AND club_id=$3 AND account_code='cash') cash_delta,
   (SELECT count(*)::int FROM save_finance_obligation_alerts WHERE account_id=$1 AND save_id=$2
     AND club_id=$3 AND state='open') open_alerts,
   (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions
   FROM save_finance_obligations o WHERE o.account_id=$1 AND o.save_id=$2 AND o.source_id=$4`,
   [accountId,context.saveId,club,sourceId])).rows;
  report.scenarios.push({cash,steps,terminal,worldDate:after.worldDate,jobStatus:after.job?.status,obligation:rows[0]});
  check(after.worldDate==='2027-01-02'&&after.job?.status==='completed'&&terminal.status==='completed',
   `world-progresses-with-insufficient-${cash}`,{worldDate:after.worldDate,status:after.job?.status});
  check(rows.length===1&&rows[0].state==='overdue'&&rows[0].amount_cents==='100'&&
   rows[0].settlement_transaction_id===null&&rows[0].cash_delta==='0'&&rows[0].transactions===0&&
   rows[0].open_alerts===1,`no-partial-or-impossible-debit-${cash}`,{obligation:rows[0]});
 }
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
 report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players;
 if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-insufficient-cash.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}
