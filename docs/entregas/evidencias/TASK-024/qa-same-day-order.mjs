import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale',category='QA Desempate';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
async function rows(context){return(await db.query(`SELECT obligation_id,beneficiary_id,beneficiary_name,
 beneficiary_sort_key,due_date::text,state,recorded_at::text,settled_game_date::text
 FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND source_type='qa.task024.tie'
 ORDER BY recorded_at,obligation_id`,[context.accountId,context.saveId])).rows;}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
  identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
  report.before.active===fixture&&report.before.official_players===78405&&report.before.migrations===29,'qa-before',report.before);
 const login=`qa_tie_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Tie',
  catalogVersion:fixture,clubId:club,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 async function create(id,name,amount){const state=await app.worldAdvance.state(context);
  return app.financeApplication.createObligation(context,randomUUID(),BigInt(state.revision),{
   direction:'payable',clubId:club,counterpartyType:'person',counterpartyId:null,counterpartyName:'Pessoa QA',
   beneficiaryId:id,beneficiaryName:name,category,sourceType:'qa.task024.tie',
   sourceId:`qa-tie-${id}-${randomUUID()}`,installmentNumber:1,
   amountCents:String(amount),dueDate:'2027-01-01',currency:'BRL'});}
 await create('qa-carlos','Carlos',10);
 await create('qa-z','Ana',50);
 await create('qa-a','Ana',60);
 const inserted=await rows(context);report.inserted=inserted;
 check(inserted.map(x=>x.beneficiary_id).join(',')==='qa-carlos,qa-z,qa-a'&&
  inserted.every(x=>x.due_date==='2027-01-01'&&x.state==='scheduled')&&
  inserted[1].beneficiary_sort_key===inserted[2].beneficiary_sort_key,
  'physical-order-reverse-to-collation-and-homonym-id',inserted);
 await db.query(`UPDATE save_finance_openings SET opening_balance_cents=100
 WHERE account_id=$1 AND save_id=$2 AND club_id=$3`,[accountId,context.saveId,club]);
 const state=await app.worldAdvance.state(context);
 const requested=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(state.revision),'2027-01-02');
 let last,steps=0;for(;steps<30;steps++){last=await app.worldAdvance.runStep(context.saveId);
  if(last.status==='completed'||last.status==='manual_stop'||last.status==='diagnostic')break;}
 check(requested.job?.targetDate==='2027-01-02'&&last.status==='completed','due-day-completed',{steps,last});
 const overdue=await rows(context);
 check(overdue.every(x=>x.state==='overdue'),'three-overdue-without-auto-partial-payment',overdue);
 const beforePay=await app.worldAdvance.state(context);
 const paid=await app.financeApplication.payCategory(context,randomUUID(),BigInt(beforePay.revision),club,category);
 const map=new Map(overdue.map(x=>[x.obligation_id,x.beneficiary_id]));
 const afterPay=await rows(context);
 report.result={paid:{paid:paid.paid,firstUnpaid:paid.firstUnpaid,pending:paid.pending,
  initialCashCents:paid.initialCashCents,finalCashCents:paid.finalCashCents},
  order:{paidId:map.get(paid.paid[0]?.obligationId),firstUnpaidId:map.get(paid.firstUnpaid?.obligationId),
   pendingIds:paid.pending.map(x=>map.get(x.obligationId))},afterPay};
 check(report.result.order.paidId==='qa-a'&&report.result.order.firstUnpaidId==='qa-z'&&
  report.result.order.pendingIds.join(',')==='qa-z,qa-carlos'&&
  paid.initialCashCents==='100'&&paid.finalCashCents==='40'&&
  afterPay.find(x=>x.beneficiary_id==='qa-a')?.state==='settled'&&
  afterPay.filter(x=>x.state==='overdue').length===2,
  'same-day-stable-sort-by-name-then-identity-stops-first-unpayable',report.result);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===0&&report.after.saves===0&&
 report.after.copies===0&&report.after.active===fixture&&report.after.official_players===78405&&
 report.after.migrations===29;if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/qa-same-day-order.json',JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}
