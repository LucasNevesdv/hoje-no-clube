import { setTimeout as wait } from "node:timers/promises";
import { checkReplay } from "./replay.mjs";
import { runSanityControls, sequenceSanity } from "./controls.mjs";
import process from "node:process";
import { pairedWins } from "./paired.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { qaSeed } from "../../backend/tests/fixtures/match-simulation-qa-fixture.ts";
import { MATCH_ENGINE_VERSION } from "../../backend/src/modules/match-simulation/domain/model.ts";
import { generateSeededMatchEvents, simulateSeededMatchAggregate } from "../../backend/src/modules/match-simulation/application/match-execution.ts";
import { scenarios } from "./scenarios.mjs";
import { distribution } from "./statistics.mjs";
import { observations, observe, finishObservation } from "./observe.mjs";

const {values:opts}=parseArgs({options:{profile:{type:"string",default:"quick"},out:{type:"string",default:"test-results/realism"},
  corpus:{type:"string"},version:{type:"string"},start:{type:"string"},n:{type:"string"}}});
const profile=opts.profile;
assert.ok(["quick","full","training","confirmation","reference"].includes(profile),"perfil desconhecido");
const training=profile==="training", confirm=profile==="confirmation", ref=profile==="reference";
const version=opts.version?Number(opts.version):MATCH_ENGINE_VERSION;
const start=Number(opts.start??(training?610000:confirm?970000:ref?350000:750000));
const n=Number(opts.n??(training?2500:profile==="quick"?120:10000));
assert.ok(Number.isSafeInteger(start) && start>=0 && Number.isSafeInteger(n) && n>10);
if (profile==="full"||confirm||ref) assert.ok(n>=10000 && n%4===0);
const manifest={profile,n,start,version,seed:"qaSeed(start + index), paired across scenarios",head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),
  worktreeChanges:execFileSync("git",["diff","--name-only","HEAD","--","backend/src/modules/match-simulation","scripts/realism"],{encoding:"utf8"}).trim().split(/\r?\n/).filter(Boolean),
  node:process.version,pending:"Cartões naturais, expulsões e contusões aguardam geração da TASK-030."};
const cases=scenarios(opts.corpus,version,training||confirm);
const selected=ref?cases.filter(c=>["70-70","70-70-home","80-65","85-35"].includes(c.name)):cases;
mkdirSync(opts.out,{recursive:true});
const failures=[], rows=[];
writeFileSync(join(opts.out,"controles.json"), JSON.stringify({...runSanityControls(),replay:checkReplay(version)},null,2)+"\n");
const comparisons = new Map();
for (const {name,input} of selected) {
  const scores=[], o=observations(), extremeSeeds=[], blocks=[];
  let greatest=-1, peak;
  for (let index=0; index<n; index++) {
    if (index%500===0 && process.env.FUTEBAS_QA_REALISM_PAUSE_FILE) {
      while (existsSync(process.env.FUTEBAS_QA_REALISM_PAUSE_FILE)) await wait(500);
    }
    const seed=qaSeed(start+index), job={input,seedHex:seed};
    const aggregateOnly=training||ref;
    const match=aggregateOnly ? simulateSeededMatchAggregate(job) : generateSeededMatchEvents(job);
    const {homeGoals,awayGoals}=match.regulation;
    const margin=Math.abs(homeGoals-awayGoals);
    if(!aggregateOnly)observe(o,input,match,seed,index,index%100===0?simulateSeededMatchAggregate(job):undefined);
    scores.push(homeGoals+"x"+awayGoals);
    if(margin>=8) extremeSeeds.push(index);
    if(margin>greatest) { greatest=margin; peak=index; }
  }
  const outcomes=distribution(scores);
  for (let i=0;i<4;i++) {
    const from=Math.floor(i*n/4),to=Math.floor((i+1)*n/4);
    const counts=[0,0,0];
    for(const s of scores.slice(from,to)){const [a,b]=s.split("x").map(Number);counts[1-Math.sign(a-b)]++;}
    blocks.push({from:start+from,toExclusive:start+to,counts});
  }
  const extreme=generateSeededMatchEvents({input,seedHex:qaSeed(start+peak)},{diagnostics:true});
  const critical={ index:start+peak,score:extreme.regulation, starterRatings:[input.home,input.away].map(t=>t.starters.map(s=>t.players.find(p=>p.occurrenceId===s.occurrenceId).overall)),
    stages:["home","away"].map(side=>{const values=extreme.diagnostics.filter(d=>d.side===side);
      return Object.fromEntries(["progressionProbability","chanceProbability","shotProbability","onTargetProbability","goalOnTargetProbability"].map(k=>{
        const probs=values.map(d=>d[k]).filter(v=>v!==null);return [k,{n:probs.length,mean:probs.length?probs.reduce((a,b)=>a+b,0)/probs.length:null}];
      }));}), goals:extreme.events.filter(e=>e.type==="shot" && e.outcome==="goal").map(e=>[e.minute,e.side,e.playerId]) };
  const signed=scores.map(s=>{const [a,b]=s.split("x").map(Number);return Math.sign(a-b)});
  if(["70-70","85-35"].includes(name)) comparisons.set(name,signed);
  const base=name.startsWith("85-")?"85-35":"70-70";
  const paired=comparisons.has(base) && base!==name ? {against:base,perspective:name==="70-70-away"?"original A away":"home",...pairedWins(comparisons.get(base),name==="70-70-away"?signed.map(margin=>-margin):signed,selected.length)} : null;
  const series=sequenceSanity(scores,{permutations:profile==="quick"||training?99:1999});
  // Confirm two predeclared sequence families; other configurations are exploratory.
  const ordered=Object.entries(series.comparison).sort((a,b)=>a[1].pTwoSided-b[1].pTwoSided);
  let previousAdjusted=0;
  const sequenceFlags=[];
  for (const [index,[metric,result]] of ordered.entries()) {
    result.holmWithinScenario=Math.min(1,Math.max(previousAdjusted,result.pTwoSided*(ordered.length-index)));
    previousAdjusted=result.holmWithinScenario;
    if (result.holmWithinScenario < .025) sequenceFlags.push(metric);
  }
  if ((profile==="full"||confirm) && ["70-70","85-35"].includes(name) && sequenceFlags.length)
    failures.push("Série requer investigação independente: "+name+" "+sequenceFlags.join(","));
  const report={manifest,name,blocks,series,sequenceFlags,regulationScores:scores.join(","),...outcomes,paired,extremeSeeds,critical,observations:training||ref?null:finishObservation(o)};
  writeFileSync(join(opts.out,name+".json"),JSON.stringify(report)+"\n");
  const row={name,n,outcomes:outcomes.outcomes.map(s=>s.count),maxMargin:greatest,distinct:outcomes.distinct};
  rows.push(row);process.stdout.write(JSON.stringify(row)+"\n");
  if((confirm||profile==="full") && name==="85-35") {
    const [strong,,weak]=outcomes.outcomes;
    if (strong.low <= weak.high) failures.push("vantagem de força não demonstrada");
    if (weak.count === 0) failures.push("zebra não observada; ampliar amostra e investigar a cadeia dos lances");
  }
}
writeFileSync(join(opts.out,"manifest.json"),JSON.stringify({...manifest,rows,failures},null,2)+"\n");
if(failures.length) {process.stderr.write(failures.join("\n")+"\n");process.exitCode=1;}
