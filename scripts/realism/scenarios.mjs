import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boost, knockout, qaMatch, qaTeam } from "../../backend/tests/fixtures/match-simulation-qa-fixture.ts";

export function scenarios(corpusFile, version, train) {
  const cases = [];
  function add(name, home, away, venue = "neutral", rules = {kind:"league"}) {
    const input = qaMatch(home,away,venue);
    input.engineVersion = input.parametersVersion = version;
    input.fixture.rules = rules;
    cases.push({name,input});
  }
  function synthetic(name,h,a,venue) { add(name,qaTeam("a",h,"4-3-3",15),qaTeam("b",a,"4-3-3",15),venue); }
  synthetic("85-35",85,35);
  if (train) return cases;
  synthetic("70-70",70,70);
  synthetic("70-70-home",70,70,"home");
  add("70-70-away",qaTeam("b",70),qaTeam("a",70),"home");
  synthetic("75-70",75,70);
  synthetic("85-55",85,55);
  synthetic("85-70",85,70);
  const underdog = qaTeam("b",35,"4-3-3",15);
  add("85-35-counter",qaTeam("a",85,"4-3-3",15),{...underdog,tactic:{...underdog.tactic,style:"counter_attack"}});
  synthetic("80-65",80,65);
  synthetic("65-80",65,80);
  const corpus = JSON.parse(readFileSync(corpusFile,"utf8").replace(/^\uFEFF/,""));
  assert.equal(corpus.catalog,"d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987");
  const team = name => { const t=corpus.teams.find(team=>team.name===name); assert.ok(t,name); return t; };
  add("bayern-mirassol",team("FC Bayern München"),team("Mirassol"));
  add("bayern-mirassol-home",team("FC Bayern München"),team("Mirassol"),"home");
  add("mirassol-bayern-home",team("Mirassol"),team("FC Bayern München"),"home");
  for (const [a,b] of [["Guadalajara","Pachuca"],["Inter Miami CF","Seattle Sounders FC"],["Real Madrid","Real Madrid Castilla"],["Manchester City","Rotherham United"]]) add(a+"-"+b,team(a),team(b));
  const a=qaTeam("a",70), b=qaTeam("b",70);
  add("knockout-single",a,b,"neutral",{kind:"cup-single",format:knockout(1,true)});
  add("knockout-first-leg",a,b,"home",{kind:"cup-first-leg",format:knockout(2,true)});
  add("knockout-second-leg",a,b,"home",{kind:"cup-second-leg",format:knockout(2,true),firstLeg:{leg:1,homeClubId:"b",awayClubId:"a",homeGoals:2,awayGoals:0}});
  add("finishing",boost(a,["ST","LW","RW"],["finalizacao"],90),b);
  add("keeper",boost(a,["GK"],["gk_reflexos","gk_elasticidade","gk_manejo","gk_posicionamento"],90),b);
  add("creation",boost(a,["CM","CDM","CAM"],["passe_curto","passe_longo","visao"],90),b);
  add("screen",boost(a,["CB","LB","RB"],["marcacao","desarme","interceptacao"],90),b);
  for (const [name,patch] of [["fast",{tempo:"fast"}],["attacking",{posture:"attacking"}],["vertical",{style:"vertical"}]]) {
    add(name,{...a,tactic:{...a.tactic,...patch}},b);
  }
  add("formation",qaTeam("a",70,"4-2-3-1"),b);
  add("aligned-coach",{...a,coachStyle:"equilibrado"},b);
  return cases;
}

