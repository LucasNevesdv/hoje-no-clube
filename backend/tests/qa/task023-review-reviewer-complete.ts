/** Correct-oracle regression with complete faithful snapshot fixtures, preserving prior incomplete fixtures separately. */
import { strict as assert } from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createBackendComposition } from '../../src/shared/composition.js';
import { makeSnapshot } from './task023-review-snapshot-fixture.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH, 'isolated-5435');
for (const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']) {
  const url=new URL(process.env[key]!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5435');assert.equal(url.pathname,'/gestor_futebol_test');
}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';
const source=JSON.parse(await readFile(`${path}/qa-final-player-trajectory.json`,'utf8')).models[0].catalogVersion as string;
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL});
const app=createBackendComposition('test');
const clubA='alignment-0-0',clubB='alignment-0-1',player='player-alignment-0-0-0';
const report:{fixtures:unknown[];failure?:string}={fixtures:[]};
try {
 await app.verifyRuntimeDatabase();
 const login='qa023_review_'+randomUUID().replaceAll('-','');
 await app.authApplication.createInitialAccount(login,randomUUID()+randomUUID());
 const accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id as string;
 const create=async(model:1|2,slot:number,selectedClub=clubA)=>{
  const save=await app.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA reviewer '+slot,catalogVersion:source,clubId:selectedClub,slotNumber:slot});
  const context={accountId,saveId:save.save.id};
  for(let i=0;i<100;i++)if(!(await app.worldInitializationWorker.runStep({saveId:context.saveId,batchSize:500})).claimed)break;
  if(model===1)await makeSnapshot(db,context,source);
  await db.query("UPDATE saves SET world_date='2027-01-16' WHERE account_id=$1 AND id=$2",[accountId,context.saveId]);
  await db.query("UPDATE save_worlds SET world_date='2027-01-16' WHERE account_id=$1 AND save_id=$2",[accountId,context.saveId]);
  return context;
 };
 for(const model of [2,1] as const){
  const context=await create(model,model,clubB);
  await db.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
    VALUES($1,$2,'future-B','player',$3,'Alex QA Homonym',$4,'2027-07-01','2028-01-01',620000,'qa.task023.review','future-B')`,[accountId,context.saveId,player,clubB]);
  let error='';try{await app.financeApplication.overview(context,clubB);}catch(failure){error=String(failure);}
  assert.equal(error,'','Future contracted arrival must remain queryable before arrival');
  const projected=(await app.financeApplication.overview(context,clubB))!.projections!.find(row=>row.end==='2027-12-31')!.payablesCents;
  assert.equal(projected,'3720000');
  report.fixtures.push({case:'future-B-current-A',model,...context,expected:'Successful read: original A until July, B after July',observed:error||'read succeeded, future B=3720000 cents'});
 }
 const context=await create(1,3);
 await db.query(`UPDATE save_world_players SET club_id=$4 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,[accountId,context.saveId,player,clubB]);
 await db.query(`UPDATE save_world_player_contracts SET club_id=$4,monthly_salary_cents=620000 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`,[accountId,context.saveId,player,clubB]);
 await db.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
   VALUES($1,$2,'current-B','player',$3,'Alex QA Homonym',$4,'2027-01-16','2028-01-01',620000,'qa.task023.review','current-B')`,[accountId,context.saveId,player,clubB]);
 const view=await app.financeApplication.overview(context,clubA);
 const observed=view!.projections!.find(row=>row.end==='2027-12-31')!.payablesCents;
 assert.equal(observed,'3870000','Initial A responsibility must survive snapshot transfer');
 report.fixtures.push({case:'snapshot-current-B-loses-initial-A',model:1,...context,expectedAnnualPayablesCents:'3870000',observedAnnualPayablesCents:observed,
   oracle:'150000 initial A Jan1–16 +3720000 other initial athlete; B dated term only; no redundant initial A term'});
 for(const [slot,variant] of [[4,'future-term'],[5,'future-cut']] as const){
  const zero=await create(1,slot);
  await db.query('UPDATE save_world_player_contracts SET monthly_salary_cents=0 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3',[accountId,zero.saveId,player]);
  if(variant==='future-term') await db.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
   VALUES($1,$2,'future-zero-B','player',$3,'Alex QA Homonym',$4,'2027-07-01','2028-01-01',620000,'qa.task023.review','future-zero-B')`,[accountId,zero.saveId,player,clubB]);
  else await db.query(`INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
   VALUES($1,$2,'player',$3,'2027-07-01','qa.task023.review','future-zero-cut')`,[accountId,zero.saveId,player]);
  const zeroView=await app.financeApplication.overview(zero,clubA);
  assert.equal(zeroView!.projections!.find(row=>row.end==='2027-01-31')!.payablesCents,'310000','Only the other homonym has January salary; explicit zero must prevail');
  assert.equal(zeroView!.projections!.find(row=>row.end==='2027-12-31')!.payablesCents,'3720000','Only other homonym salary contributes to club A');
  report.fixtures.push({case:'explicit-zero-'+variant,model:1,...zero,januaryPayablesCents:'310000',annualPayablesCents:'3720000',zeroSalaryRespected:true});
 }
 console.log(JSON.stringify(report));
}catch(error){report.failure=error instanceof Error?error.stack:String(error);throw error;}
finally{await writeFile(`${path}/qa-complete-review-fixtures.json`,JSON.stringify(report,null,2));await Promise.all([db.end(),app.close()]);}
