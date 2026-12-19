import pg from 'pg';
import process from 'node:process';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1}),app=createBackendComposition('test');
let owner;
const proof=[];
try {
  assert.deepEqual((await db.query("SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster")).rows[0],{db:'gestor_futebol_test',port:5435,cluster:'7719734598140723716'});
  const catalog=(await db.query("SELECT b.source_sha256,c.id FROM catalog_world_base_versions b JOIN catalog_clubs c ON c.source_sha256=b.source_sha256 WHERE b.club_count=8 AND c.id='alignment-0-0' ORDER BY b.source_sha256 LIMIT 1")).rows[0];
  const login=`task024roster${randomUUID().replaceAll('-','')}`;
  await app.authApplication.createInitialAccount(login,randomBytes(24).toString('hex'));
  owner=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
  const contexts=[];
  for(const slot of [1,2]) {
    const created=await app.savesApplication.create(owner,randomUUID(),{managerName:'QA roster',clubId:catalog.id,catalogVersion:catalog.source_sha256,slotNumber:slot});
    const context={accountId:owner,saveId:created.save.id};contexts.push(context);
    for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
      await Promise.all([app.worldInitializationWorker.runStep({saveId:context.saveId}),app.worldInitializationWorker.runStep({saveId:context.saveId})]);}
    assert.equal((await app.savesApplication.get(context))?.status,'ready');
    const completed=(await db.query("SELECT count(*)::int n FROM events WHERE save_id=$1 AND event_type='save.initialization-completed'",[context.saveId])).rows[0].n;
    assert.equal(completed,1);proof.push({initializationConcurrent:true,saveId:context.saveId,completed});
  }
  const [a,b]=contexts,originalA=await app.worldStateReader.getRoster(a,catalog.id),originalB=await app.worldStateReader.getRoster(b,catalog.id);
  const occurrence=originalA.players[0].occurrenceId,target='alignment-0-1';
  await db.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id,state_overrides)
    VALUES($1,$2,$3,true,$4,'{"overall":0}'::jsonb)`,[owner,a.saveId,occurrence,target]);
  await db.query(`INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
    VALUES($1,$2,$3,'active',$4,1,0)`,[owner,a.saveId,occurrence,target]);
  assert.ok(!(await app.worldStateReader.getRoster(a,catalog.id)).players.some(p=>p.occurrenceId===occurrence));
  const transferred=(await app.worldStateReader.getRoster(a,target)).players.filter(p=>p.occurrenceId===occurrence);
  assert.equal(transferred.length,1);assert.equal(transferred[0].overall,0);assert.equal(transferred[0].contract.monthlySalaryCents,'0');
  assert.deepEqual(await app.worldStateReader.getRoster(b,catalog.id),originalB);proof.push({transferred:occurrence,zeroSalary:true,zeroOverall:true,saveBUnchanged:true});
  await db.query('UPDATE save_world_player_overrides SET club_id=NULL WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3',[owner,a.saveId,occurrence]);
  await db.query("UPDATE save_world_player_contract_overrides SET state='released',club_id=NULL,years_remaining=NULL,monthly_salary_cents=NULL WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3",[owner,a.saveId,occurrence]);
  const free=(await app.worldStateReader.getRoster(a,null)).players.filter(p=>p.occurrenceId===occurrence);
  assert.equal(free.length,1);assert.equal(free[0].clubId,null);assert.equal(free[0].contract,null);
  assert.ok(!(await app.worldStateReader.getRoster(a,target)).players.some(p=>p.occurrenceId===occurrence));
  assert.deepEqual(await app.worldStateReader.getRoster(b,catalog.id),originalB);proof.push({released:occurrence,nullContract:true,saveBUnchanged:true});
  await db.query('UPDATE save_world_player_overrides SET club_override_present=false WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3',[owner,a.saveId,occurrence]);
  await db.query("UPDATE save_world_player_contract_overrides SET state='active',club_id=$4,years_remaining=1,monthly_salary_cents=0 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3",[owner,a.saveId,occurrence,catalog.id]);
  assert.equal((await app.worldStateReader.getRoster(a,catalog.id)).players.filter(p=>p.occurrenceId===occurrence).length,1);
  proof.push({absentClubOverrideFallsBackToBase:true});
  await writeFile('docs/entregas/evidencias/TASK-024/revisao-pc2-2026-12-19/roster-init-probe.json',JSON.stringify({proof},null,2));
  process.stdout.write('Roster transfer/free/zero/no-override and concurrent initialization passed\n');
} finally {if(owner)await db.query('DELETE FROM accounts WHERE id=$1',[owner]);await app.close();await db.end();}
