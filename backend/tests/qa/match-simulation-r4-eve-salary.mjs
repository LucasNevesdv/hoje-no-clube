import assert from "node:assert/strict";
import console from "node:console";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { URL } from "node:url";
import pg from "pg";
const [mode, fixture, marker, sha] = process.argv.slice(2);
assert(["prepare","check"].includes(mode));
assert(fixture.endsWith(".private.json"));
assert(marker.endsWith(".json"));
assert.match(sha, /^[0-9a-f]{40}$/);
if (mode === "prepare") assert(!existsSync(marker), "Plano de teste já existe");
const manifest = JSON.parse(readFileSync(fixture, "utf8"));
assert.equal(manifest.catalogVersion, "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987");
assert.equal(manifest.start,"2027-07-30");
assert.equal(manifest.cases.length,2);
const url=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
assert.equal(url.host,"127.0.0.1:55458");
assert.equal(url.pathname,"/gestor_futebol_test");
assert.equal(url.username,"futebas_migrator");
if(mode==="check")url.searchParams.set("options","-c default_transaction_read_only=on");
const pool=new pg.Pool({connectionString:url.toString(),max:1});
const client=await pool.connect();
const query= (sql,args=[])=>client.query(sql,args);
try{
 await query(mode==="check"?"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY":"BEGIN");
 const {rows:[identity]}=await query(`SELECT system_identifier::text AS cluster,current_user AS role,
   shobj_description(oid,'pg_database') AS marker,pg_get_userbyid(datdba) AS owner
   FROM pg_control_system(),pg_database WHERE datname=current_database()`);
 assert.deepEqual(identity,{cluster:"7724723439810978440",role:"futebas_migrator",marker:"futebas:task-004:test",owner:"futebas_migrator"});
 const scopes=[];
 for(const c of manifest.cases){
  assert.match(c.login,/^qa_t029_clock_[a-f0-9]{32}$/);
  const {rows:[scope]}=await query(`SELECT s.account_id,s.id,s.current_club_id,s.salary_input_epoch::text AS epoch
   FROM saves s JOIN save_worlds w ON (w.account_id,w.save_id)=(s.account_id,s.id)
   JOIN account_credentials a ON a.account_id=s.account_id WHERE s.id=$1 AND a.login_normalized=$2
   AND w.world_date=$3 AND s.catalog_version_sha256=$4 AND s.world_model=2 AND s.lifecycle_state='ready'`,
   [c.saveId,c.login,mode==="prepare"?"2027-07-30":"2027-08-01",manifest.catalogVersion]);
  assert(scope,"fixture descartável não identificada");
  scopes.push(scope);
 }
 if(mode==="prepare"){
  const {rows:[{club_id:club}]}=await query(`SELECT club_id FROM catalog_world_club_base
   WHERE source_sha256=$1 AND projection_version=1 AND club_id<>$2 ORDER BY balance_cents DESC,club_id LIMIT 1`,
   [manifest.catalogVersion,scopes[0].current_club_id]);
  assert.equal(scopes[0].current_club_id,scopes[1].current_club_id);
  for(const s of scopes){
   assert.equal(s.epoch,"0");
   const base=[s.account_id,s.id,club];
   const {rows:[pending]}=await query(`SELECT (SELECT count(*)::int FROM save_finance_salary_terms WHERE account_id=$1 AND save_id=$2) AS terms,
    (SELECT count(*)::int FROM save_finance_ai_daily_postings WHERE account_id=$1 AND save_id=$2) AS booked`,base.slice(0,2));
   assert.deepEqual(pending,{terms:0,booked:0});
   await query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,
    starts_on,ends_on,monthly_salary_cents,source_type,source_id)
    VALUES($1,$2,'qa-r4-eve-old','staff','qa-r4-eve-staff','QA Staff', $3,'2027-07-01','2028-01-01',3100,'qa.r4-eve','existing')`,base);
  }
  const altered=scopes[1];
  const old=await query(`UPDATE save_finance_salary_terms SET ends_on='2027-07-30'
    WHERE account_id=$1 AND save_id=$2 AND term_id='qa-r4-eve-old'`,[altered.account_id,altered.id]);
  assert.equal(old.rowCount,1);
  await query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,
    starts_on,ends_on,monthly_salary_cents,source_type,source_id)
    VALUES($1,$2,'qa-r4-eve-revised','staff','qa-r4-eve-staff','QA Staff',$3,'2027-07-30','2028-01-01',6200,'qa.r4-eve','revised')`,
    [altered.account_id,altered.id,club]);
  await query("COMMIT");
  writeFileSync(marker,JSON.stringify({club,knownMonthlyBefore:3100,knownMonthlyAfter:6200,prorated:3300}),{flag:"wx"});
  console.log(JSON.stringify({prepared:true,club,control:3100,revised:3300}));
 } else {
  const {club}=JSON.parse(readFileSync(marker,"utf8"));
  assert.deepEqual(scopes.map(scope=>scope.epoch),["1","3"]);
  const all=[];
  for(const s of scopes){
   const {rows}=await query(`SELECT club_id,competence::text,due_date::text,posted_game_date::text,
    tv_cents,sponsor_cents,player_salary_cents,staff_salary_cents,paid_player_salary_cents,paid_staff_salary_cents,
    cash_delta_cents,tv_count,sponsor_count,player_salary_count,staff_salary_count
    FROM save_finance_ai_daily_postings WHERE account_id=$1 AND save_id=$2 ORDER BY club_id COLLATE "C",due_date`,
    [s.account_id,s.id]);
   assert.equal(rows.length,3325);
   all.push(rows);
  }
  const target=all.map(rows=>rows.find(row=>row.club_id===club));
  const [before,after]=target;
  assert.equal(after.due_date,"2027-07-31");
  assert.equal(after.posted_game_date,"2027-07-31");
  assert.equal(after.staff_salary_cents,"3300");
  assert.equal(after.paid_staff_salary_cents,"3300");
  assert.equal(after.staff_salary_count,2);
  assert.equal(before.staff_salary_cents,"3100");
  assert.equal(before.paid_staff_salary_cents,"3100");
  assert.equal(before.staff_salary_count,1);
  assert.equal(BigInt(before.cash_delta_cents)-BigInt(after.cash_delta_cents),200n);
  assert.deepEqual(all[0].filter(row=>row.club_id!==club),all[1].filter(row=>row.club_id!==club));
  const adjusted={...after,staff_salary_count:1,staff_salary_cents:"3100",paid_staff_salary_cents:"3100",cash_delta_cents:before.cash_delta_cents};
  assert.deepEqual(adjusted,before);
  await query("COMMIT");
  console.log(JSON.stringify({sha,controlEarned:"3100",revisedEarned:"3300",
    cashDelta:"-200",untouchedOtherAiClubs:3324,epochs:scopes.map(scope=>scope.epoch),competence:"2027-07",scope:"QA 55458"}));
 }
}finally{client.release();await pool.end()}
