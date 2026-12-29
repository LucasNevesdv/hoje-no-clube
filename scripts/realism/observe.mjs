import assert from "node:assert/strict";
import {add} from "./statistics.mjs";

export function observations() {
  return { perSide:{home:{},away:{}}, scorers:{home:{},away:{}}, byPosition:{}, byPeriod:{}, perPlayer:{}, narrative:[],
    extraTime:0,shootouts:0,qualified:{}, repeatScorerMinute:0, keeperReassignments:0 };
}
// Read the clock and participants directly from the timeline, independently of the event consolidator.
export function observe(o,input,match,seed,index,aggregate) {
  const active={},positions={},started={},goals={home:{},away:{}}, seen=new Set();
  let duration=match.extraTime ? 120 : 90;
  const story={seed,score:match.regulation,extraTime:match.extraTime,penalties:match.penalties,decision:match.decision,chances:[],goals:[]};
  for (const side of ["home","away"]) {
    active[side]=new Set(); positions[side]=new Map(); started[side]=new Map();
    for (const slot of input[side].starters) {
      active[side].add(slot.occurrenceId); positions[side].set(slot.occurrenceId,slot.position); started[side].set(slot.occurrenceId,0);
    }
  }
  const player=(side,id)=>o.perPlayer[side+"|"+id] ??= {minutes:0,shots:0,goals:0};
  for (const e of match.events) {
    const {side,playerId,minute}=e;
    if (!side) continue;
    const sideStats=o.perSide[side]; const period=o.byPeriod[e.period+"|"+side] ??= {};
    if (e.type==="field_change") {
      assert.ok(active[side].delete(e.outOccurrenceId));
      const elapsed=minute-1; // field changes precede the first possession of that minute.
      player(side,e.outOccurrenceId).minutes+=elapsed-started[side].get(e.outOccurrenceId);
      if (e.inOccurrenceId) {
        assert.ok(!active[side].has(e.inOccurrenceId));
        active[side].add(e.inOccurrenceId); started[side].set(e.inOccurrenceId,elapsed);
        positions[side].set(e.inOccurrenceId,positions[side].get(e.outOccurrenceId));
      }
    }
    if (e.type==="keeper_reassigned") { assert.ok(active[side].has(playerId)); o.keeperReassignments++; }
    if (e.type==="possession") add(sideStats,"possessionSeconds",e.seconds);
    if (e.type==="chance") {
      assert.ok(active[side].has(playerId)); add(sideStats,"chances"); add(period,"chances");
      if(index<10 && story.chances.length<6) story.chances.push([minute,side,playerId]);
    }
    if (e.type!=="shot") continue;
    assert.ok(active[side].has(playerId),"chute fora de campo");
    player(side,playerId).shots++; add(sideStats,"shots"); add(period,"shots");
    if (e.outcome!=="off_target") add(sideStats,"onTarget");
    if (e.outcome==="saved") add(o.perSide[side==="home"?"away":"home"],"saves");
    if (e.outcome!=="goal") continue;
    add(goals[side],playerId); add(o.scorers[side],playerId); add(o.byPosition,positions[side].get(playerId));
    player(side,playerId).goals++; add(sideStats,"goals"); add(period,"goals");
    const key=side+"|"+playerId+"|"+minute;
    if(seen.has(key)) o.repeatScorerMinute++;
    seen.add(key); if(index<10) story.goals.push([minute,side,playerId]);
  }
  for (const side of ["home","away"]) {
    for (const id of active[side]) player(side,id).minutes+=duration-started[side].get(id);
    const scored=Object.values(goals[side]);
    assert.equal(scored.reduce((n,x)=>n+x,0),match.regulation[side+"Goals"]+(match.extraTime?.[side+"Goals"]??0));
    for (const count of scored) { if(count>=2)add(o.perSide[side],"bracesOrMore"); if(count>=3)add(o.perSide[side],"hatTricksOrMore"); }
    if (aggregate) assert.deepEqual({...aggregate.scorers[side]},goals[side]);
  }
  if(aggregate) for (const field of ["regulation","extraTime","penalties","decision"]) assert.deepEqual(aggregate[field],match[field]);
  if(match.extraTime)o.extraTime++;
  if(match.penalties)o.shootouts++;
  if(match.decision)add(o.qualified,match.decision.winnerClubId);
  if(index<10)o.narrative.push(story);
}
export function finishObservation(o) {
  const concentration={};
  for(const [side,scorers] of Object.entries(o.scorers)) {
    const counts=Object.values(scorers).sort((a,b)=>b-a),total=counts.reduce((a,b)=>a+b,0);
    const hhi=total?counts.reduce((s,n)=>s+(n/total)**2,0):null;
    concentration[side]={total,distinct:counts.length,hhi,effective:hhi?1/hhi:null,top3:total?counts.slice(0,3).reduce((a,b)=>a+b,0)/total:null};
  }
  for(const p of Object.values(o.perPlayer)) {p.goalsPer90=p.minutes?90*p.goals/p.minutes:null;p.conversion=p.shots?p.goals/p.shots:null;}
  return {...o,concentration};
}
