import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readC20Profile } from "./task030-c20-adapter.js";

const [profilePath, output, requestedMatches="500", requestedSample="1",baselinePath,baselineStatesPath] = process.argv.slice(2);
assert(profilePath && output && !existsSync(output) && !existsSync(".env"));
const compiled=process.env.FUTEBAS_QA_COMPILED_PROJECTION==='1';
const compiledRoot='dist/qa-match-clock';
const entry=compiled?resolve(compiledRoot,'tests/qa/match-simulation-r3-qa-publication.js')
  :fileURLToPath(new URL('./match-simulation-r3-qa-publication.ts',import.meta.url));
if(compiled)assert(existsSync(entry),'Build the R4 projection before using compiled mode: npx tsc -p backend/tsconfig.qa-match-clock.json');
function compiledProvenance(){
  const files=readdirSync(compiledRoot,{recursive:true}).filter((path):path is string=>typeof path==='string'&&/\.(?:js|json|map)$/.test(path))
    .map(path=>compiledRoot+'/'+path.replaceAll('\\','/')).sort().map(path=>({path,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')}));
  const configs=['backend/tsconfig.qa-match-clock.json','backend/tsconfig.build.json','tsconfig.json'].map(path=>({path,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')}));
  return{files,configs,digest:createHash('sha256').update(JSON.stringify({files,configs})).digest('hex')};
}
const git=(args:string[])=>execFileSync("git",['-c','core.autocrlf=false','-c','core.safecrlf=false',...args],{stdio:['ignore','pipe','pipe']});
const sha=git(["rev-parse","HEAD"]).toString('utf8').trim();
assert.equal(sha,process.env.TASK030_C20_EXPECTED_SHA??"8d34500cfdad86837c26af080a8c752aa53992c5");
function provenance(){
  const paths=[...readdirSync("backend/src",{recursive:true}).filter((path):path is string=>typeof path==="string"&&path.endsWith(".ts")).map(path=>"backend/src/"+path.replaceAll("\\","/")),
    ...readdirSync("backend/tests/qa").filter(path=>path.startsWith("task030-c20-")||path.startsWith("match-simulation-r3-qa-publication")).map(path=>"backend/tests/qa/"+path),
    ...readdirSync("backend/migrations").filter(path=>path.endsWith('.sql')).map(path=>'backend/migrations/'+path),
    "backend/tests/fixtures/match-simulation-qa-batch.ts","backend/tests/fixtures/match-simulation-qa-fixture.ts"].sort();
  const files=paths.map(path=>({path,sha256:createHash("sha256").update(readFileSync(path)).digest("hex")}));
  return {sha,files,digest:createHash("sha256").update(JSON.stringify(files)).digest("hex"),diffSha256:createHash("sha256").update(git(["diff","--binary","HEAD"])).digest("hex"),
    ...(compiled&&{compiledArtifacts:compiledProvenance()})};
}
const before=provenance();
const compileProofPath=compiled?process.env.TASK030_C20_COMPILE_PROOF:undefined;
const compilePreparation=compileProofPath?JSON.parse(readFileSync(compileProofPath,'utf8')) as {sourceSha:string;artifactDigest:string;exitCode:number}:undefined;
if(compilePreparation){assert.equal(compilePreparation.sourceSha,sha);assert.equal(compilePreparation.artifactDigest,before.compiledArtifacts?.digest);assert.equal(compilePreparation.exitCode,0);}
const projectionRuntime=compiled?'compiled-node':'tsx';
const profile=readC20Profile(profilePath), matches=Number(requestedMatches), sample=Number(requestedSample);
assert([500,1663].includes(matches));
const cases=profile.cases.filter(item=>item.sample===sample);assert.equal(cases.length,1);const item=cases[0]!;
const seedSample=item.seedSample??sample;
const seedPolicy={formula:"qaBatchAttempt(61000 + seedSample * 1700 + index), index 0..matches-1",seedSample,caseLabel:sample,start:61000+seedSample*1700,reseeded:0,discarded:0};
assert(seedSample===sample||(baselinePath&&baselineStatesPath),"A replay requires explicit baseline facts and stored state references");
const baseline=baselinePath?JSON.parse(readFileSync(baselinePath,'utf8')) as {matches:number;seedPolicy:{start:number};result:{digest:string;bytes:number;playerConsequences:{healthChanges:number;disciplineChanges:number}}}:undefined;
const baselineStates=baselineStatesPath?JSON.parse(readFileSync(baselineStatesPath,'utf8')) as {seedSample:number;digests:unknown}:undefined;
if(baseline){assert.equal(baseline.matches,matches);assert.equal(baseline.seedPolicy.start,seedPolicy.start);}if(baselineStates)assert.equal(baselineStates.seedSample,seedSample);
writeFileSync(output+".input.json",JSON.stringify({before,matches,sample,targetDate:item.targetDate,scopes:{source:item.source,finance:item.finance,target:item.target},seedPolicy,
  projectionRuntime,compilePreparation:compiled?{command:'npx tsc -p backend/tsconfig.qa-match-clock.json',includedInClocks:false,
    ...(compileProofPath?{proofPath:compileProofPath,proofSha256:createHash('sha256').update(readFileSync(compileProofPath)).digest('hex'),receipt:compilePreparation}:{receipt:'not provided; compiled artifacts hashed'})}:undefined,
  adapterMode:process.env.TASK030_C20_PREPARED_SNAPSHOT==='1'?'canonical prepared roster with registered preflight':'full SQL snapshots'},null,2)+"\n",{flag:"wx"});
for(const key of ["TEST_DATABASE_URL","TEST_MIGRATOR_DATABASE_URL","DATABASE_ADMIN_URL"]){const url=new URL(process.env[key]!);assert.equal(url.host,"127.0.0.1:55478");}
const env: NodeJS.ProcessEnv={...process.env,FUTEBAS_QA_TASK030_PROFILE:profilePath,
  FUTEBAS_QA_SINK_RUNTIME_URL:process.env.TEST_DATABASE_URL,FUTEBAS_QA_SINK_MIGRATOR_URL:process.env.TEST_MIGRATOR_DATABASE_URL,
  FUTEBAS_QA_SINK_RUNTIME_PASSWORD:process.env.FUTEBAS_RUNTIME_PASSWORD,FUTEBAS_QA_SINK_MIGRATOR_PASSWORD:process.env.FUTEBAS_MIGRATOR_PASSWORD};
delete env.FUTEBAS_QA_FIRST_SYNTHETIC_CLICK;
const launched=performance.now();
const child=fork(entry,
  [profile.port,profile.cluster,"synthetic-session",String(matches),String(sample),"unused","64","aggregate"],
  {execArgv:compiled?[]:["--import","tsx"],env,stdio:["ignore","inherit","inherit","ipc"]});
const failure=new Promise<never>((_,reject)=>{child.once("error",reject);child.once("exit",(code)=>{if(code!==0)reject(new Error("C20 child exited "+code));});});
async function receive(expected?:string){
  const pending=new Promise<{type:string;[key:string]:unknown}>((accept,reject)=>{
    const signal=AbortSignal.timeout(55000);
    const clear=()=>{child.off('message',message);child.off('exit',exit);signal.removeEventListener('abort',timeout);};
    const message=(value:{type:string;[key:string]:unknown})=>{if(expected&&value.type!==expected&&value.type!=="c20-effects-failure")return;clear();accept(value);};
    const exit=()=>{clear();reject(new Error('C20 child exited before '+expected));};
    const timeout=()=>{clear();reject(new Error('C20 IPC timeout for '+expected));};
    child.on('message',message);child.once('exit',exit);signal.addEventListener('abort',timeout,{once:true});
  });return Promise.race([pending,failure]);
}
let failureDiagnostic:unknown;
let provisionalResult:unknown,auditResult:unknown;
try {
  const ready=await receive();assert.equal(ready.type,"ready");
  const execute=performance.now();const done=receive('done'),auditDone=receive('audited');void auditDone.catch(()=>undefined);
  child.send({type:"execute",matches,sample,targetDate:item.targetDate});
  const result=await done;
  if(result.type==="c20-effects-failure") {failureDiagnostic=result.diagnostic;await once(child,"exit",{signal:AbortSignal.timeout(10000)});throw new Error("C20 effects failed; diagnostic preserved");}
  assert.equal(result.type,"done");
  provisionalResult=result;
  const completed=performance.now();const audited=await auditDone;assert.equal(audited.type,"audited");
  const audit=audited.audit as {status:string;stateDigests:unknown};auditResult=audit;assert.equal(audit.status,'passed');
  if(baseline){assert.equal(result.digest,baseline.result.digest);assert.equal(result.bytes,baseline.result.bytes);
    const effects=result.playerConsequences as {healthChanges:number;disciplineChanges:number};assert.equal(effects.healthChanges,baseline.result.playerConsequences.healthChanges);assert.equal(effects.disciplineChanges,baseline.result.playerConsequences.disciplineChanges);}
  if(baselineStates)assert.deepEqual(audit.stateDigests,baselineStates.digests,"Replay changed persisted physical/discipline/batch origins");
  const released=receive();child.send({type:"release"});assert.equal((await released).type,"released");
  const exit=once(child,"exit");child.send({type:"finish"});assert.equal((await exit)[0],0);
  const after=provenance();assert.deepEqual(after,before,"C20 consumed sources changed during diagnostic");
  const proof={kind:"isolated C20 smoke diagnostic; no browser/API/financial E2E claim",sourceSha:sha,before,after,
    runtime:{node:process.version,platform:process.platform,arch:process.arch,workers:4,projectionRuntime,driverRuntime:'tsx',entry,
      ...(compiled&&{compilePreparation:{includedInClocks:false,receipt:compilePreparation??'not provided; compiled artifacts hashed'}})},
    seedPolicy,
    matches,sample,targetDate:item.targetDate,spawnToDoneMs:completed-launched,executeToDoneMs:completed-execute,result,audit,
    ...(baseline&&{baselineComparison:{factsPath:baselinePath,statesPath:baselineStatesPath,factsEqual:true,physicalDisciplineAndOriginsEqual:true,seedSample}})};
  writeFileSync(output,JSON.stringify(proof,null,2)+"\n",{flag:"wx"});
  console.info(JSON.stringify({matches,sample,spawnToDoneMs:proof.spawnToDoneMs,executeToDoneMs:proof.executeToDoneMs,playerConsequences:result.playerConsequences}));
} catch(error) {
  let cleanupError:unknown;
  if(provisionalResult&&auditResult&&child.connected){
    try{const released=receive('released');child.send({type:'release'});await released;const exited=once(child,'exit',{signal:AbortSignal.timeout(10000)});child.send({type:'finish'});await exited;}
    catch(cleanup){cleanupError=cleanup instanceof Error?cleanup.message:String(cleanup);}
  }
  if(!existsSync(output))writeFileSync(output,JSON.stringify({status:"failed",kind:"isolated C20 diagnostic, not E2E",before,after:provenance(),matches,sample,seedPolicy,
    runtime:{node:process.version,projectionRuntime,driverRuntime:'tsx',entry},compilePreparation,
    provisionalResult,auditResult,cleanupError,failureDiagnostic,error:error instanceof Error?{name:error.name,message:error.message}:String(error)},null,2)+"\n",{flag:"wx"});
  throw error;
} finally {if(child.exitCode===null&&!child.killed)child.kill();}
