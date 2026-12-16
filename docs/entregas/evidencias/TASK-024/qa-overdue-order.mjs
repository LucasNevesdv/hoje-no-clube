import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};
let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players`,[official])).rows[0];}
async function stateOf(context){const state=await app.worldAdvance.state(context);
 const rows=(await db.query(`SELECT source_id,beneficiary_name,state,amount_cents::text amount_cents,
  due_date::text due_date,settled_game_date::text settled_game_date,settlement_transaction_id
  FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='qa.task024.order'
  ORDER BY beneficiary_name,source_id`,[context.accountId,context.saveId])).rows;
 const cash=(await db.query(`SELECT (SELECT opening_balance_cents::text FROM save_finance_openings
  WHERE account_id=$1 AND save_id=$2 AND club_id=$3) opening,
  (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries
  WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND account_code='cash') delta,
  (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions`,
  [context.accountId,context.saveId,club])).rows[0];
 return{worldDate:state.worldDate,revision:state.revision,job:state.job?.status,rows,cash};}
async function advance(context,target){const state=await app.worldAdvance.state(context);
 const requested=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),target);
 let last,steps=0;for(;steps<30;steps++){last=await app.worldAdvance.runStep(context.saveId);
  if(last.status==='completed'||last.status==='manual_stop'||last.status==='diagnostic')break;}
 check(requested.job?.targetDate===target&&last.status==='completed',`advance-${target}`,{steps,last});
 return steps;}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
  (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
  identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
  report.before.active===fixture&&report.before.official_players===78405,'qa-before',report.before);
 const login=`qa_order_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Order',
  catalogVersion:fixture,clubId:club,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 async function create(direction,name,amount,due){const state=await app.worldAdvance.state(context);
  return app.financeApplication.createObligation(context,randomUUID(),BigInt(state.revision),{
   direction,clubId:club,counterpartyType:'person',counterpartyId:null,counterpartyName:'Pessoa QA',
   beneficiaryId:`qa-${name.toLowerCase()}`,beneficiaryName:name,category:'QA Ordenação',
   sourceType:'qa.task024.order',sourceId:`qa-${name}-${randomUUID()}`,
   installmentNumber:1,amountCents:String(amount),dueDate:due,currency:'BRL'});}
 await create('payable','Ana',60,'2027-01-01');
 await create('payable','Bruno',50,'2027-01-01');
 await create('payable','Carlos',10,'2027-01-01');
 const changed=await db.query('UPDATE save_finance_openings SET opening_balance_cents=100 WHERE account_id=$1 AND save_id=$2 AND club_id=$3',
  [accountId,context.saveId,club]);
 check(changed.rowCount===1,'qa-opening-100',{rows:changed.rowCount});
 report.materialized=await stateOf(context);
 check(report.materialized.rows.length===3&&report.materialized.rows.every(row=>row.state==='scheduled'),
  'three-pre-materialized-due-same-day',report.materialized);
 await advance(context,'2027-01-02');
 report.overdue=await stateOf(context);
 check(report.overdue.worldDate==='2027-01-02'&&report.overdue.rows.length===3&&
  report.overdue.rows.every(row=>row.state==='overdue'&&row.settlement_transaction_id===null)&&
  report.overdue.cash.delta==='0','insufficient-batch-overdue-without-partial-debit',report.overdue);
 let state=await app.worldAdvance.state(context);
 const firstPay=await app.financeApplication.payCategory(context,randomUUID(),BigInt(state.revision),club,'QA Ordenação');
 report.firstPay={paid:firstPay.paid,pending:firstPay.pending,firstUnpaid:firstPay.firstUnpaid,
  initialCashCents:firstPay.initialCashCents,finalCashCents:firstPay.finalCashCents};
 check(firstPay.paid.length===1&&firstPay.paid[0].beneficiaryName==='Ana'&&
  firstPay.firstUnpaid?.beneficiaryName==='Bruno'&&firstPay.pending.length===2&&
  firstPay.pending[0].beneficiaryName==='Bruno'&&firstPay.pending[1].beneficiaryName==='Carlos'&&
  firstPay.initialCashCents==='100'&&firstPay.finalCashCents==='40',
  'stop-at-first-impayable-do-not-skip-cheaper-carlos',report.firstPay);
 await create('receivable','Receita QA',100,'2027-01-03');
 await advance(context,'2027-01-03');
 report.afterCredit=await stateOf(context);
 check(report.afterCredit.cash.opening==='100'&&report.afterCredit.cash.delta==='40'&&
  report.afterCredit.rows.find(row=>row.beneficiary_name==='Receita QA')?.state==='settled'&&
  report.afterCredit.rows.filter(row=>row.state==='overdue').length===2,
  'later-credit-does-not-backdate-overdue-payment',report.afterCredit);
 state=await app.worldAdvance.state(context);
 const secondPay=await app.financeApplication.payCategory(context,randomUUID(),BigInt(state.revision),club,'QA Ordenação');
 report.secondPay={paid:secondPay.paid,finalCashCents:secondPay.finalCashCents};
 const final=await stateOf(context);report.final=final;
 check(secondPay.paid.map(row=>row.beneficiaryName).join(',')==='Bruno,Carlos'&&
  secondPay.finalCashCents==='80'&&final.cash.delta==='-20'&&
  final.rows.filter(row=>row.state==='settled').length===4&&
  final.rows.every(row=>row.due_date<=row.settled_game_date),
  'overdue-repaid-after-credit-with-civil-settlement-dates',{secondPay:report.secondPay,final});
 const overview=await app.financeApplication.overview(context,club,'month','summary');
 check(BigInt(final.cash.opening)+BigInt(final.cash.delta)===BigInt(overview.summary.cashCents)&&
  overview.summary.cashCents==='80','cash-and-ledger-reconcile-after-later-credit',
  {opening:final.cash.opening,delta:final.cash.delta,overview:overview.summary.cashCents});
 await advance(context,'2027-01-04');
 const replayed=await stateOf(context);report.afterNextDay=replayed;
 check(replayed.worldDate==='2027-01-04'&&replayed.cash.transactions===final.cash.transactions&&
  replayed.cash.delta===final.cash.delta&&replayed.rows.length===final.rows.length&&
  replayed.rows.every(row=>row.state==='settled'),
  'already-paid-obligations-not-debited-on-next-world-day',{before:final.cash,after:replayed.cash,
   obligationCount:replayed.rows.length});
 check(new Set(replayed.rows.map(row=>row.source_id)).size===4&&
  new Set(replayed.rows.map(row=>row.settlement_transaction_id)).size===4,
  'pre-materialized-sources-and-settlement-identities-unique');
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&
  report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405;
 if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/qa-overdue-order.json',JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}
