/* global process */
import pg from 'pg';
import {randomBytes,randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {writeFile} from 'node:fs/promises';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[key]);if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw Error('unsafe-target');}
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const report={at:new Date().toISOString(),checks:[]};let app,accountId,saveId,selected,clubs;
const check=(ok,name,extra={})=>{report.checks.push({name,passed:!!ok,...extra});if(!ok)throw Error(name);};
const inventory=async()=>(await pool.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,(SELECT count(*)::int FROM schema_migrations) migrations,(SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,(SELECT count(*)::int FROM finance_validation_queue) queue,(SELECT count(*)::int FROM finance_validation_arm) arm`,[official])).rows[0];
const cfg={payroll:{sourceType:'salary.ai-payroll-group',detailTypes:['salary.player','salary.player'],categories:['salario_jogadores','salario_jogadores'],groupCategory:'salario_jogadores',direction:'payable'},revenue:{sourceType:'revenue.ai-catalog-group',detailTypes:['tv.initial-catalog','sponsor.initial-catalog'],categories:['direitos_tv','patrocinio'],groupCategory:'receitas_ia',direction:'receivable'}};
async function revisionReceiptEvent(c,obligationId,sourceType,sourceId,amount,clubId){
 const revision=(await c.query('UPDATE saves SET revision=revision+1 WHERE account_id=$1 AND id=$2 RETURNING revision::text',[accountId,saveId])).rows[0].revision;
 const commandId=randomUUID(),eventId=randomUUID();
 await c.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result) VALUES($1,$2,$3,$4,'qa.e4b.m44',1,$5,$6,'{}'::jsonb)`,[commandId,accountId,saveId,randomUUID(),String(BigInt(revision)-1n),'a'.repeat(64)]);
 await c.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload) VALUES($1,$2,$3,$4,$4,$5,0,'finance.obligation-recorded',1,'2027-01-01',jsonb_build_object('obligationId',$6::text,'sourceType',$7::text,'sourceId',$8::text,'installmentNumber',1,'amountCents',$9::text,'clubId',$10::text))`,[eventId,accountId,saveId,commandId,revision,obligationId,sourceType,sourceId,String(amount),clubId]);
 await c.query('INSERT INTO event_outbox(event_id,account_id,save_id) VALUES($1,$2,$3)',[eventId,accountId,saveId]);return eventId;
}
async function group(c,kind,clubId,{sourceIds=[randomUUID(),randomUUID()]}={}){
 const v=cfg[kind],id=randomUUID(),sourceId=randomUUID(),amount=3;
 const eventId=await revisionReceiptEvent(c,id,v.sourceType,sourceId,amount,clubId);
 await c.query(`INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,club_id,direction,counterparty_type,counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,category,source_type,source_id,installment_number,amount_cents,due_date,origin_fingerprint,created_game_date,created_by_type,created_by_id,created_event_id,state) VALUES($1,$2,$3,$4,$5,$6,'organization','QA','qa','QA','qa',$7,$8,$9,1,$10,'2027-01-31',$11,'2027-01-01','system','qa:m44',$12,'scheduled')`,[id,accountId,saveId,official,clubId,v.direction,v.groupCategory,v.sourceType,sourceId,amount,'b'.repeat(64),eventId]);
 if(kind==='payroll')await c.query(`INSERT INTO save_finance_ai_payroll_groups(account_id,save_id,group_obligation_id,source_sha256,club_id,category,competence,due_date,expected_count,expected_amount_cents,created_xid) VALUES($1,$2,$3,$4,$5,'salario_jogadores','2027-01-01','2027-01-31',2,3,pg_current_xact_id())`,[accountId,saveId,id,official,clubId]);
 else await c.query(`INSERT INTO save_finance_ai_revenue_groups(account_id,save_id,group_obligation_id,source_sha256,club_id,competence,due_date,expected_count,expected_amount_cents,created_xid) VALUES($1,$2,$3,$4,$5,'2027-01-01','2027-01-31',2,3,pg_current_xact_id())`,[accountId,saveId,id,official,clubId]);
 for(let i=0;i<2;i++)await detail(c,kind,id,clubId,sourceIds[i],i,1+i);
 return{id,sourceIds,clubId};
}
async function detail(c,kind,id,clubId,sourceId,index,amount){const v=cfg[kind],type=v.detailTypes[index%2],cat=v.categories[index%2];
 if(kind==='payroll')await c.query(`INSERT INTO save_finance_ai_payroll_details(account_id,save_id,group_obligation_id,source_type,source_id,installment_number,club_id,category,due_date,beneficiary_id,beneficiary_name,amount_cents,origin_fingerprint) VALUES($1,$2,$3,$4,$5,1,$6,$7,'2027-01-31',$8,'QA',$9,$10)`,[accountId,saveId,id,type,sourceId,clubId,cat,`qa-${index}`,amount,'c'.repeat(64)]);
 else await c.query(`INSERT INTO save_finance_ai_revenue_details(account_id,save_id,group_obligation_id,source_type,source_id,installment_number,club_id,category,due_date,counterparty_name,amount_cents,origin_fingerprint) VALUES($1,$2,$3,$4,$5,1,$6,$7,'2027-01-31','QA',$8,$9)`,[accountId,saveId,id,type,sourceId,clubId,cat,amount,'c'.repeat(64)]);
}
async function individual(c,kind,sourceType,sourceId){const v=cfg[kind],clubId=selected,id=randomUUID(),cat=kind==='payroll'?'salario_jogadores':sourceType==='tv.initial-catalog'?'direitos_tv':'patrocinio';
 const eventId=await revisionReceiptEvent(c,id,sourceType,sourceId,1,clubId);
 await c.query(`INSERT INTO save_finance_obligations(obligation_id,account_id,save_id,source_sha256,club_id,direction,counterparty_type,counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,category,source_type,source_id,installment_number,amount_cents,due_date,origin_fingerprint,created_game_date,created_by_type,created_by_id,created_event_id,state) VALUES($1,$2,$3,$4,$5,$6,'organization','QA','qa','QA','qa',$7,$8,$9,1,1,'2027-01-31',$10,'2027-01-01','system','qa:m44',$11,'scheduled')`,[id,accountId,saveId,official,clubId,v.direction,cat,sourceType,sourceId,'d'.repeat(64),eventId]);return id;
}
async function tx(name,fn,expected){const c=await pool.connect(),start=performance.now();let observed=null,message=null,result;
 try{await c.query('BEGIN');result=await fn(c);await c.query('COMMIT');}
 catch(e){observed=e.code??'NO_SQLSTATE';message=e.message;await c.query('ROLLBACK');}
 finally{c.release();}
 check(observed===expected,name,{sqlstate:observed,expected,message,elapsedMs:Math.round(performance.now()-start)});return result;
}
try{
 const id=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 check(id.db==='gestor_futebol_test'&&id.role==='futebas_migrator'&&id.port===5433&&id.cluster==='7719575185206327136'&&id.owner==='futebas_migrator'&&id.marker==='futebas:task-004:test','qa-identity');
 report.before=await inventory();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&report.before.migrations===44&&report.before.players===78405&&report.before.queue===0&&report.before.arm===0,'qa-empty-m44');
 app=createBackendComposition('test');const login=`qa_m44_${randomUUID().replaceAll('-','')}`;await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex')+'A!');
 accountId=(await pool.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 clubs=(await pool.query('SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id COLLATE "C" LIMIT 8',[official])).rows.map(x=>x.id);selected=clubs[0];
 const save=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA m44 negative',catalogVersion:official,clubId:selected,slotNumber:1});saveId=save.save.id;
 for(let i=0;i<100&&(await app.savesApplication.get({accountId,saveId}))?.status!=='ready';i++)await app.worldInitializationWorker.runStep({saveId});
 check((await app.savesApplication.get({accountId,saveId}))?.status==='ready','save-ready');
 for(const clubId of clubs)await pool.query(`INSERT INTO save_finance_openings(account_id,save_id,source_sha256,club_id,opening_balance_cents,opening_source,source_reference) VALUES($1,$2,$3,$4,100,'catalog_base_v2','{}') ON CONFLICT DO NOTHING`,[accountId,saveId,official,clubId]);
 await tx('R2-payroll-late-detail-after-immediate',async c=>{const g=await group(c,'payroll',clubs[1]);await c.query('SET CONSTRAINTS ALL IMMEDIATE');await detail(c,'payroll',g.id,g.clubId,randomUUID(),0,1);},'23514');
 await tx('R2-revenue-late-detail-after-immediate',async c=>{const g=await group(c,'revenue',clubs[2]);await c.query('SET CONSTRAINTS ALL IMMEDIATE');await detail(c,'revenue',g.id,g.clubId,randomUUID(),0,1);},'23514');
 const p=await tx('R3-payroll-group-commit',c=>group(c,'payroll',clubs[3]),null);
 await tx('R3-payroll-group-then-individual',c=>individual(c,'payroll','salary.player',p.sourceIds[0]),'23505');
 const r=await tx('R3-revenue-group-commit',c=>group(c,'revenue',clubs[4]),null);
 await tx('R3-revenue-group-then-individual',c=>individual(c,'revenue','tv.initial-catalog',r.sourceIds[0]),'23505');
 const salarySource=randomUUID();await tx('R3-payroll-individual-commit',c=>individual(c,'payroll','salary.player',salarySource),null);
 await tx('R3-payroll-individual-then-group',c=>group(c,'payroll',clubs[5],{sourceIds:[salarySource,randomUUID()]}),'23505');
 const tvSource=randomUUID();await tx('R3-revenue-individual-commit',c=>individual(c,'revenue','tv.initial-catalog',tvSource),null);
 await tx('R3-revenue-individual-then-group',c=>group(c,'revenue',clubs[6],{sourceIds:[tvSource,randomUUID()]}),'23505');
 const counts=(await pool.query(`SELECT (SELECT count(*)::int FROM save_finance_ai_payroll_groups WHERE account_id=$1 AND save_id=$2) payroll_groups,(SELECT count(*)::int FROM save_finance_ai_revenue_groups WHERE account_id=$1 AND save_id=$2) revenue_groups,(SELECT count(*)::int FROM save_finance_ai_payroll_details WHERE account_id=$1 AND save_id=$2) payroll_details,(SELECT count(*)::int FROM save_finance_ai_revenue_details WHERE account_id=$1 AND save_id=$2) revenue_details`,[accountId,saveId])).rows[0];
 check(counts.payroll_groups===1&&counts.revenue_groups===1&&counts.payroll_details===2&&counts.revenue_details===2,'rollback-preserved-only-valid-groups',counts);
}catch(e){report.failure={message:e.message,sqlstate:e.code};process.exitCode=1;}
finally{try{if(app)await app.close();if(accountId)await pool.query('DELETE FROM accounts WHERE id=$1',[accountId]);report.after=await inventory();check(report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&report.after.migrations===44&&report.after.players===78405&&report.after.queue===0&&report.after.arm===0,'qa-clean-after');}catch(e){report.cleanupError={message:e.message,sqlstate:e.code};process.exitCode=1;}await pool.end();await writeFile(new URL('./qa-e4b-m44-negative.json',import.meta.url),JSON.stringify(report,null,2)+'\n');}
