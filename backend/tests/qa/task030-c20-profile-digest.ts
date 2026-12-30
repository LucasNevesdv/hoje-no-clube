import { createHash } from "node:crypto";
import type { PlayerConsequenceSnapshot } from "../../src/modules/player-health/application/player-consequences.js";
import { calendarCanonical } from "../../src/modules/competition-catalog/domain/calendar/revision-delta.js";

/** Structural fingerprints only: no health, eligibility or discipline rule is reimplemented here. */
export function c20SnapshotClubDigests(snapshot:PlayerConsequenceSnapshot){
  const clubs=new Map<string,{memberships:[string,unknown][];health:Map<string,unknown>;discipline:unknown[]}>();
  const byOccurrence=new Map<string,string>();
  for(const [occurrence,member]of snapshot.memberships){
    if(member.clubId===null)continue;
    const group:{memberships:[string,unknown][];health:Map<string,unknown>;discipline:unknown[]}=clubs.get(member.clubId)??{memberships:[],health:new Map(),discipline:[]};
    group.memberships.push([occurrence,member]);const health=snapshot.health.get(member.personId);if(health)group.health.set(member.personId,health);
    clubs.set(member.clubId,group);byOccurrence.set(occurrence,member.clubId);
  }
  for(const state of snapshot.discipline){const club=byOccurrence.get(state.occurrenceId);if(club)clubs.get(club)!.discipline.push(state);}
  const lexical=(a:string,b:string)=>a<b?-1:a>b?1:0;
  return Object.fromEntries([...clubs].sort(([a],[b])=>lexical(a,b)).map(([club,group])=>[club,createHash('sha256').update(calendarCanonical({
    origin:snapshot.origin?{date:snapshot.origin.date,source:snapshot.origin.source}:null,
    memberships:group.memberships.sort(([a],[b])=>lexical(a,b)),health:[...group.health].sort(([a],[b])=>lexical(a,b)),
    discipline:group.discipline.sort((a,b)=>lexical(calendarCanonical(a),calendarCanonical(b)))
  })).digest('hex')]));
}
