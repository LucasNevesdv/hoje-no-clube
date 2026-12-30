import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readC20Profile } from "./task030-c20-adapter.js";

const [profilePath, output, requestedMatches="500", requestedSample="1"] = process.argv.slice(2);
assert(profilePath && output && !existsSync(output) && !existsSync(".env"));
const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
assert.equal(sha,process.env.TASK030_C20_EXPECTED_SHA??"8d34500cfdad86837c26af080a8c752aa53992c5");
function provenance(){
  const paths=[...readdirSync("backend/src",{recursive:true}).filter((path):path is string=>typeof path==="string"&&path.endsWith(".ts")).map(path=>"backend/src/"+path.replaceAll("\\","/")),
    ...readdirSync("backend/tests/qa").filter(path=>path.startsWith("task030-c20-")||path.startsWith("match-simulation-r3-qa-publication")).map(path=>"backend/tests/qa/"+path),
    "backend/tests/fixtures/match-simulation-qa-batch.ts","backend/tests/fixtures/match-simulation-qa-fixture.ts"].sort();
  const files=paths.map(path=>({path,sha256:createHash("sha256").update(readFileSync(path)).digest("hex")}));
  return {sha,files,digest:createHash("sha256").update(JSON.stringify(files)).digest("hex"),diffSha256:createHash("sha256").update(execFileSync("git",["diff","--binary","HEAD"])).digest("hex")};
}
const before=provenance();
const profile=readC20Profile(profilePath), matches=Number(requestedMatches), sample=Number(requestedSample);
assert([500,1663].includes(matches));
const cases=profile.cases.filter(item=>item.sample===sample);assert.equal(cases.length,1);const item=cases[0]!;
const seedPolicy={formula:"qaBatchAttempt(61000 + sample * 1700 + index), index 0..matches-1",start:61000+sample*1700,reseeded:0,discarded:0};
writeFileSync(output+".input.json",JSON.stringify({before,matches,sample,targetDate:item.targetDate,scopes:{source:item.source,finance:item.finance,target:item.target},seedPolicy},null,2)+"\n",{flag:"wx"});
for(const key of ["TEST_DATABASE_URL","TEST_MIGRATOR_DATABASE_URL","DATABASE_ADMIN_URL"]){const url=new URL(process.env[key]!);assert.equal(url.host,"127.0.0.1:55478");}
const env: NodeJS.ProcessEnv={...process.env,FUTEBAS_QA_TASK030_PROFILE:profilePath,
  FUTEBAS_QA_SINK_RUNTIME_URL:process.env.TEST_DATABASE_URL,FUTEBAS_QA_SINK_MIGRATOR_URL:process.env.TEST_MIGRATOR_DATABASE_URL,
  FUTEBAS_QA_SINK_RUNTIME_PASSWORD:process.env.FUTEBAS_RUNTIME_PASSWORD,FUTEBAS_QA_SINK_MIGRATOR_PASSWORD:process.env.FUTEBAS_MIGRATOR_PASSWORD};
delete env.FUTEBAS_QA_FIRST_SYNTHETIC_CLICK;
const launched=performance.now();
const child=fork(fileURLToPath(new URL("./match-simulation-r3-qa-publication.ts",import.meta.url)),
  [profile.port,profile.cluster,"synthetic-session",String(matches),String(sample),"unused","64","aggregate"],
  {execArgv:["--import","tsx"],env,stdio:["ignore","inherit","inherit","ipc"]});
const failure=new Promise<never>((_,reject)=>{child.once("error",reject);child.once("exit",(code)=>{if(code!==0)reject(new Error("C20 child exited "+code));});});
async function receive(){return Promise.race([once(child,"message",{signal:AbortSignal.timeout(55000)}).then(([message])=>message as {type:string;[key:string]:unknown}),failure]);}
let failureDiagnostic:unknown;
try {
  const ready=await receive();assert.equal(ready.type,"ready");
  const execute=performance.now();const done=receive();child.send({type:"execute",matches,sample,targetDate:item.targetDate});
  const result=await done;
  if(result.type==="c20-effects-failure") {failureDiagnostic=result.diagnostic;await once(child,"exit",{signal:AbortSignal.timeout(10000)});throw new Error("C20 effects failed; diagnostic preserved");}
  assert.equal(result.type,"done");
  const completed=performance.now();const released=receive();child.send({type:"release"});assert.equal((await released).type,"released");
  const exit=once(child,"exit");child.send({type:"finish"});assert.equal((await exit)[0],0);
  const after=provenance();assert.deepEqual(after,before,"C20 consumed sources changed during diagnostic");
  const proof={kind:"isolated C20 smoke diagnostic; no browser/API/financial E2E claim",sourceSha:sha,before,after,
    seedPolicy,
    matches,sample,targetDate:item.targetDate,spawnToDoneMs:completed-launched,executeToDoneMs:completed-execute,result};
  writeFileSync(output,JSON.stringify(proof,null,2)+"\n",{flag:"wx"});
  console.info(JSON.stringify({matches,sample,spawnToDoneMs:proof.spawnToDoneMs,executeToDoneMs:proof.executeToDoneMs,playerConsequences:result.playerConsequences}));
} catch(error) {
  if(!existsSync(output))writeFileSync(output,JSON.stringify({status:"failed",kind:"isolated C20 diagnostic, not E2E",before,after:provenance(),matches,sample,seedPolicy,
    failureDiagnostic,error:error instanceof Error?{name:error.name,message:error.message}:String(error)},null,2)+"\n",{flag:"wx"});
  throw error;
} finally {if(child.exitCode===null&&!child.killed)child.kill();}
