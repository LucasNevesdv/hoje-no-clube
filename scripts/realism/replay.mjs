import assert from "node:assert/strict";
import { qaMatch,qaTeam,qaSeed,knockout } from "../../backend/tests/fixtures/match-simulation-qa-fixture.ts";
import { simulateSeededMatch,simulateSeededMatchAggregate,simulateMatchBatch } from "../../backend/src/modules/match-simulation/application/match-execution.ts";
import { observations,observe } from "./observe.mjs";

// Predecessors exercise isolation between attempts. They never become an input to the target.
export function checkReplay(version) {
  const home=qaTeam("a",72,"4-3-3",15), away=qaTeam("b",67,"4-2-3-1",15);
  const input={...qaMatch(home,away),engineVersion:version,parametersVersion:version};
  input.fixture.rules={kind:"cup-single",format:knockout(1,true)};
  const job={input,seedHex:qaSeed(703211)};
  const expected=simulateSeededMatch(job);
  const target=simulateSeededMatchAggregate(job);
  const byKey=[job,...[16,90,45].map((level,i)=>({
    input:{...input,home:qaTeam("a",level),attemptId:"predecessor-"+i},seedHex:qaSeed(703300+i)
  }))];
  for(const jobs of [byKey,byKey.toReversed(),[...byKey.slice(1),...byKey.slice(1),job]]) {
    const result=[...simulateMatchBatch(jobs,{includeTimeline:true})].find(r=>r.attemptId===input.attemptId);
    assert.deepEqual(result.events,expected.events);
    assert.deepEqual(simulateSeededMatchAggregate(job),target);
  }
  const swapped={...input,home:{...home,name:"novo nome",players:home.players.toReversed().map(p=>({...p,name:"mesmo nome"}))},
    away:{...away,players:away.players.toReversed()}};
  assert.deepEqual(simulateSeededMatch({...job,input:swapped}),expected);
  // Prefixing every occurrence ID preserves its ordering and tactical function.
  const tag=id=>"renamed-"+id;
  const rename=t=>({...t,players:t.players.map(p=>({...p,occurrenceId:tag(p.occurrenceId)})),reserves:t.reserves.map(tag),
    starters:t.starters.map(s=>({...s,occurrenceId:tag(s.occurrenceId)}))});
  const remapped=simulateSeededMatch({...job,input:{...input,home:rename(home),away:rename(away)}});
  assert.deepEqual(JSON.parse(JSON.stringify(remapped).replaceAll("renamed-","")),expected);
  const removal={...input,changes:[{side:"home",minute:23,reason:"injected_removal",outOccurrenceId:home.starters[0].occurrenceId},
    {side:"away",minute:64,reason:"injected_substitution",outOccurrenceId:away.starters[5].occurrenceId,inOccurrenceId:away.reserves[0]}]};
  const changed=simulateSeededMatch({...job,input:removal}), observation=observations();
  const aggregate=simulateSeededMatchAggregate({...job,input:removal});
  observe(observation,removal,changed,job.seedHex,0,aggregate);
  assert.equal(observation.perPlayer["home|"+home.starters[0].occurrenceId].minutes,22);
  assert.equal(observation.perPlayer["away|"+away.starters[5].occurrenceId].minutes,63);
  assert.equal(observation.perPlayer["away|"+away.reserves[0]].minutes,(changed.extraTime?120:90)-63);
  if(version<4)assert.deepEqual([aggregate.cards,aggregate.injuries],[[],[]]);
  assert.equal(changed.events.filter(e=>e.type==="field_change").length,2);
  if(version<4)assert.equal(changed.events.filter(e=>e.type==="keeper_reassigned").length,Number(version>=2));
  else assert.ok(changed.events.filter(e=>e.type==="keeper_reassigned").length>=1);
  return {version,ordering:3,identityAndRosterOrder:true,removedAndSubstituted:true,events:expected.events.length,
    naturalDisciplineAndInjuries:version>=4?"generated in shared causal core":"not generated in this historical version"};
}
