import {evidencePath} from './qa-artifacts.mjs';
import './qa-guard.mjs';
import process from 'node:process';
import {randomUUID,randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {buildServer} from '../../../../../backend/src/presentation/http/server.ts';
import {parseApiConfig} from '../../../../../backend/src/presentation/http/api-config.ts';
import {PostgresSaveRecovery} from '../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-save-recovery.ts';

const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test'),club='fixture-club-northvale';
const source='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const origin='http://127.0.0.1:5187';
const server=buildServer(parseApiConfig({...process.env,API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:origin}),
 app.application,app.authApplication,app.savesApplication,app.catalogApplication,app.worldStateReader,app.tacticsApplication,app.financeApplication,app.worldAdvance);
const report={at:new Date().toISOString(),fixture:'Synthetic persisted dates, own disposable catalog_base_v2 saves; no historical personal save',checks:[]};
let accountId,cookie,address;const copies=[];
function check(ok,label,details={}){report.checks.push({label,passed:Boolean(ok),...details});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT count(*)::int FROM catalog_players) players,(SELECT count(*)::int FROM catalog_world_player_base) prepared_players`)).rows[0];}
async function get(path){const r=await globalThis.fetch(address+path,{headers:{cookie}});check(r.status===200,'http-200',{path,status:r.status});return r.json();}
async function compare(context,player,expected,label){const base=`/saves/${context.saveId}/world`;
 const roster=await get(`${base}/roster?clubId=${club}`),profile=await get(`${base}/players/${player}`);
 const directory=await get(`${base}/players?clubId=${club}&pageSize=100`);
 const values=[roster.players.find(p=>p.occurrenceId===player),profile,directory.items.find(p=>p.occurrenceId===player)].map(p=>p?.contract?.remaining);
 check(values.every(v=>v&&Object.entries(expected).every(([k,x])=>v[k]===x)),label,{values,expected});return values;}
async function make(slot){const created=await app.savesApplication.create(accountId,randomUUID(),{
 managerName:'QA calendar boundary',catalogVersion:source,clubId:club,slotNumber:slot});
 const ctx={accountId,saveId:created.save.id};
 for(let n=0;n<80;n++){if((await app.savesApplication.get(ctx))?.status==='ready')return ctx;await app.worldInitializationWorker.runStep({saveId:ctx.saveId});}
 throw Error('initialization-incomplete');}
async function positionFixture(ctx,date,changeOrigin=false){const client=await db.connect();try{await client.query('BEGIN');
 for(const table of ['saves','save_worlds','save_world_division_states']){
  const key=table==='saves'?'id':'save_id';await client.query(`UPDATE ${table} SET world_date=$3 WHERE account_id=$1 AND ${key}=$2`,[accountId,ctx.saveId,date]);}
 if(changeOrigin){
  await client.query(`UPDATE events SET effective_game_date=$3::text::date,payload=jsonb_set(payload,'{worldDate}',to_jsonb($3::text))
   WHERE account_id=$1 AND save_id=$2 AND event_type IN ('save.initialization-requested','save.initialization-completed')`,[accountId,ctx.saveId,date]);
  await client.query(`UPDATE command_receipts SET result=jsonb_set(result,'{worldDate}',to_jsonb($3::text))
   WHERE account_id=$1 AND save_id=$2 AND command_type IN ('save.create','save.initialization-completed')`,[accountId,ctx.saveId,date]);
 }
 // Explicit boundary fixture: remove only this disposable save's scheduled matches so the calendar worker can reach the requested civil date.
 await client.query("DELETE FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND state='scheduled'",[accountId,ctx.saveId]);
 await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}
async function advance(ctx,date){const state=await app.worldAdvance.state(ctx);
 const requested=await app.worldAdvance.requestUntilForTest(ctx,randomUUID(),BigInt(state.revision),date);
 let last;for(let n=0;n<500;n++){last=await app.worldAdvance.runStep(ctx.saveId);if(['completed','diagnostic','manual_stop'].includes(last.status))break;}
 check(last?.status==='completed','boundary-worker-completed',{target:date,status:last?.status});
 const actual=await get(`/saves/${ctx.saveId}/world-time`);check(actual.worldDate===date&&actual.job.id===requested.job.id,'http-checkpoint-date');}
try{
 report.before=await counts();address=await server.listen({host:'127.0.0.1',port:0});
 const login=`qa_pc2_boundary_${randomUUID().replaceAll('-','')}`,password=`${randomBytes(24).toString('base64url')}A7!`;
 await app.authApplication.createInitialAccount(login,password);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const auth=await globalThis.fetch(address+'/auth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({login,password})});
 check(auth.status===200,'real-http-login');cookie=auth.headers.get('set-cookie').split(';')[0];
 const january=await make(1),athlete='fixture-player-homonym-a';
 await db.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
 VALUES($1,$2,$3,$4)`,[accountId,january.saveId,athlete,JSON.stringify({contractData:{startsOn:'2027-01-01',endsOn:'2027-01-31'}})]);
 await positionFixture(january,'2027-01-30');
 await compare(january,athlete,{startsOn:'2027-01-01',endsOn:'2027-01-31',state:'active',days:1,totalMonths:0},'january31-day-before-three-routes');
 await advance(january,'2027-01-31');
 await compare(january,athlete,{endsOn:'2027-01-31',state:'expired',days:0,totalMonths:0},'january31-expiry-three-routes');
 const leap=await make(2),roster=await app.worldStateReader.getRoster(leap,club);
 const oneYear=roster.players.find(p=>p.contract?.yearsRemaining===1);check(Boolean(oneYear),'one-year-initial-draw');
 await positionFixture(leap,'2028-02-29',true);
 await compare(leap,oneYear.occurrenceId,{startsOn:'2028-02-29',endsOn:'2029-02-28',state:'active'},'leap-origin-persisted-three-routes');
 await advance(leap,'2028-03-01');
 await compare(leap,oneYear.occurrenceId,{startsOn:'2028-02-29',endsOn:'2029-02-28',state:'active'},'leap-origin-remains-anchored-after-worker');
 const recovery=new PostgresSaveRecovery(db),destination=`qa-pc2-leap-${randomUUID()}`;
 const copy=await recovery.copy(leap.saveId,destination);copies.push(copy.id);
 check(copy.usable&&copy.diagnostics.length===0,'boundary-recovery-usable');
 const loaded=await recovery.loadCopy(destination);
 check(loaded.tables.events.some(e=>e.event_type==='save.initialization-requested'&&e.payload.worldDate==='2028-02-29'),'copy-preserves-persisted-leap-origin');
 const reopened=await get(`/saves/${leap.saveId}`);check(Boolean(reopened),'reopen-via-http');
 await compare(leap,oneYear.occurrenceId,{startsOn:'2028-02-29',endsOn:'2029-02-28',state:'active'},'reopen-retains-leap-origin');
}catch(error){report.error={name:error.name,message:error.message};process.exitCode=1;}
finally{try{if(copies.length)await db.query('DELETE FROM save_recovery_copies WHERE id=ANY($1::uuid[])',[copies]);
 if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);report.after=await counts();
 report.preserved=JSON.stringify(report.before)===JSON.stringify(report.after);if(!report.preserved)process.exitCode=1;
 }catch(error){report.cleanupError=error.message;process.exitCode=1;}
 await writeFile(evidencePath('qa-boundary-http.json'),JSON.stringify(report,null,2));
 await server.close();await app.close();await db.end();}
