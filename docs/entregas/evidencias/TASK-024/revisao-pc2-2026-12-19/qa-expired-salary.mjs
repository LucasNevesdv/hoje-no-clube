import {evidencePath} from './qa-artifacts.mjs';
import {expectedPort,expectedCluster} from './qa-guard.mjs';
import process from 'node:process';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {salaryForCompetence} from '../../../../../backend/src/modules/finance/domain/recurring-contracts.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale',player='fixture-player-homonym-a';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};let accountId;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===expectedPort&&
  identity.cluster===expectedCluster,'qa-identity',identity);
 report.before=await counts();check(Number.isInteger(report.before.accounts)&&Number.isInteger(report.before.saves)&&Number.isInteger(report.before.copies)&&
  report.before.active===fixture&&report.before.official_players>=0&&report.before.migrations>=30,'qa-before',report.before);
 const login=`qa_expired_salary_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA Expired Salary',
  catalogVersion:fixture,clubId:club,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 await db.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
 VALUES($1,$2,$3,$4::jsonb)`,[accountId,context.saveId,player,
 JSON.stringify({contractData:{startsOn:'2027-01-01',endsOn:'2027-01-15'}})]);
 await db.query(`INSERT INTO save_world_player_contract_overrides
 (account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
 VALUES($1,$2,$3,'active',$4,1,10000)`,[accountId,context.saveId,player,club]);
 await db.query(`INSERT INTO save_finance_salary_terms
 (account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,
 monthly_salary_cents,source_type,source_id)
 VALUES($1,$2,$3,'player',$4,'Alex Example',$5,'2027-01-01','2027-01-15',10000,'qa.contract-term',$3)`,
 [accountId,context.saveId,`qa-expired-${randomUUID()}`,player,club]);
 const term={termId:'qa-probe',kind:'player',subjectId:player,subjectName:'Alex Example',
  clubId:club,startsOn:'2027-01-01',endsOn:'2027-01-15',monthlySalaryCents:'10000'};
 const expectedJan=salaryForCompetence(term,'2027-01'),expectedFeb=salaryForCompetence(term,'2027-02');
 check(expectedJan?.amountCents==='4516'&&expectedFeb===null,'domain-exclusive-end-and-prorata',
  {expectedJan,expectedFeb});
 const initial=await app.worldAdvance.state(context);
 const request=await app.worldAdvance.requestUntilForTest(context,randomUUID(),BigInt(initial.revision),'2027-03-01');
 check(Boolean(request.job),'two-month-requested',{target:request.job?.targetDate});
 let terminal,steps=0;for(;steps<180;steps++){terminal=await app.worldAdvance.runStep(context.saveId);
  if(terminal.status==='completed'||terminal.status==='manual_stop'||terminal.status==='diagnostic')break;}
 const state=await app.worldAdvance.state(context);
 const profile=await app.worldStateReader.getPlayerProfile(context,player);
 const obligations=(await db.query(`SELECT source_type,beneficiary_id,amount_cents::text,due_date::text,
 state,settled_game_date::text FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
 AND source_type='salary.player' AND beneficiary_id=$3 ORDER BY due_date`,[accountId,context.saveId,player])).rows;
 const transactions=(await db.query(`SELECT count(*)::int n FROM save_finance_transactions t JOIN save_finance_obligations o
 ON o.account_id=t.account_id AND o.save_id=t.save_id AND o.settlement_transaction_id=t.transaction_id
 WHERE o.account_id=$1 AND o.save_id=$2 AND o.source_type='salary.player' AND o.beneficiary_id=$3`,
 [accountId,context.saveId,player])).rows[0].n;
 report.result={steps,terminal,worldDate:state.worldDate,remaining:profile.contract.remaining,
  obligations,transactions};
 check(terminal.status==='completed'&&state.worldDate==='2027-03-01'&&
  profile.contract.remaining.state==='expired','world-after-expiration',report.result);
 check(obligations.length===1&&obligations[0].due_date==='2027-01-31'&&
  obligations[0].amount_cents==='4516'&&obligations[0].state==='settled'&&
  obligations[0].settled_game_date==='2027-01-31'&&transactions===1,
  'worker-pays-prorata-once-and-zero-next-competence',report.result);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 report.after=await counts();report.cleanupPassed=report.after.accounts===report.before.accounts&&report.after.saves===report.before.saves&&
 report.after.copies===report.before.copies&&report.after.active===fixture&&report.after.official_players===report.before.official_players&&
 report.after.migrations===report.before.migrations;if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile(evidencePath('qa-expired-salary.json'),JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}
