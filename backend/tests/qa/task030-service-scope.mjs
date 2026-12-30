import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [treeArg = '.', output] = process.argv.slice(2), tree = resolve(treeArg);
const { buildPlayerConsequences } = await import(pathToFileURL(join(tree, 'backend/src/modules/player-health/application/player-consequences.ts')).href);
const { beginDisciplineEdition } = await import(pathToFileURL(join(tree, 'backend/src/modules/discipline/domain/model.ts')).href);
const fixture = { matchId: 'shared-match', competitionId: 'league-X', editionId: 'shared-edition', phaseId: 'phase-one', date: '2027-01-10', homeClubId: 'club-A', awayClubId: 'club-B', venue: 'home', rules: { kind: 'league' } };
const state = (occurrenceId, competitionId = fixture.competitionId, editionId = fixture.editionId) => ({ ...beginDisciplineEdition(occurrenceId, competitionId, editionId, '2027-01-01'), yellowBalance: 2, remainingMatches: 1 });
const snapshot = () => ({ origin:{date:'2027-01-01',source:'initialization_event',referenceId:'qa-origin'},health: new Map(), memberships: new Map([
  ['home-related', { personId: 'p1', clubId: 'club-A', initialState: {} }],
  ['home-unlisted', { personId: 'p2', clubId: 'club-A', initialState: {} }],
  ['home-injured', { personId: 'p3', clubId: 'club-A', initialState: { lesionado: true } }],
  ['away-unlisted', { personId: 'p4', clubId: 'club-B', initialState: {} }],
  ['other-club', { personId: 'p5', clubId: 'club-C', initialState: {} }],
  ['released-old-occurrence', { personId: 'same-person', clubId: null, initialState: {} }],
  ['new-occurrence', { personId: 'same-person', clubId: 'club-A', initialState: {} }]
].map(([id,member])=>[id,{...member,contractData:{startsOn:'2027-01-01',endsOn:'2028-01-01'},contract:member.clubId===null?null:{yearsRemaining:1,assignmentKind:'other-club-draw'}}])), discipline: ['home-related', 'home-unlisted', 'home-injured', 'away-unlisted', 'other-club', 'released-old-occurrence'].map(id => state(id)) });
const rows = [];
const check = (id, run) => { try { run(); rows.push({ id, status: 'passed' }); } catch (e) { rows.push({ id, status: 'failed', message: e.message }); } };
check('C09-C11-serving-universe-both-clubs-injured-unlisted', () => {
  const before = snapshot(), result = buildPlayerConsequences(before, fixture, [], [], true);
  assert.deepEqual(result.discipline.map(change => change.state.occurrenceId).sort(), ['away-unlisted', 'home-injured', 'home-related', 'home-unlisted']);
  for (const change of result.discipline) { assert.equal(change.state.remainingMatches, 0); assert.equal(change.state.yellowBalance, 2); }
  for (const prior of before.discipline) assert.equal(prior.remainingMatches, 1);
});
check('C10-unplayed-does-not-serve', () => assert.deepEqual(buildPlayerConsequences(snapshot(), fixture, [], [], false), { health: [], discipline: [] }));
check('C10-phase-same-edition-serves', () => assert.equal(buildPlayerConsequences(snapshot(), { ...fixture, phaseId: 'final' }, [], [], true).discipline.length, 4));
check('C09-same-edition-different-competition-isolated', () => {
  const before = snapshot(); before.discipline = [state('home-related', 'cup-Y')];
  assert.deepEqual(buildPlayerConsequences(before, fixture, [], [], true).discipline, []);
});
check('C09-new-edition-does-not-consume-old', () => {
  const before = snapshot(); before.discipline = [state('home-related', fixture.competitionId, 'old-edition')];
  assert.deepEqual(buildPlayerConsequences(before, fixture, [], [], true).discipline, []);
});
check('C09-same-person-new-occurrence-not-auto-transferred', () => {
  const before = snapshot(); before.discipline = [state('released-old-occurrence')];
  assert.deepEqual(buildPlayerConsequences(before, fixture, [], [], true).discipline, []);
});
check('C09-card-for-unaffiliated-occurrence-rejected', () => assert.throws(() => buildPlayerConsequences(snapshot(), fixture, [], [{ side: 'home', playerId: 'released-old-occurrence', card: 'yellow' }], true)));
check('C09-card-for-other-club-rejected', () => assert.throws(() => buildPlayerConsequences(snapshot(), fixture, [], [{ side: 'home', playerId: 'other-club', card: 'yellow' }], true)));
check('C09-expired-contract-with-stale-clubId-does-not-serve',()=>{
  const before=snapshot();before.discipline=[state('home-related')];before.memberships.get('home-related').contractData.endsOn=fixture.date;
  assert.deepEqual(buildPlayerConsequences(before,fixture,[],[],true).discipline,[]);
});
check('C09-contract-start-inclusive-serves',()=>{
  const before=snapshot();before.discipline=[state('home-related')];before.memberships.get('home-related').contractData.startsOn=fixture.date;
  assert.equal(buildPlayerConsequences(before,fixture,[],[],true).discipline[0].state.remainingMatches,0);
});
check('C09-future-contract-does-not-serve',()=>{
  const before=snapshot();before.discipline=[state('home-related')];before.memberships.get('home-related').contractData.startsOn='2027-01-11';
  assert.deepEqual(buildPlayerConsequences(before,fixture,[],[],true).discipline,[]);
});
check('C09-null-effective-contract-despite-clubId-does-not-serve',()=>{
  const before=snapshot();before.discipline=[state('home-related')];before.memberships.get('home-related').contract=null;
  assert.deepEqual(buildPlayerConsequences(before,fixture,[],[],true).discipline,[]);
});
check('C09-invalid-explicit-contract-does-not-forgive',()=>{
  const before=snapshot();before.discipline=[state('home-related')];before.memberships.get('home-related').contractData.endsOn='2027-02-30';
  assert.throws(()=>buildPlayerConsequences(before,fixture,[],[],true),{message:'player_effects_contract_unknown'});
  assert.equal(before.discipline[0].remainingMatches,1);
});
const report = { scope: 'Independent domain service-universe proof, not PostgreSQL authorization/idempotency', counts: { passed: rows.filter(r => r.status === 'passed').length, failed: rows.filter(r => r.status === 'failed').length, blocked: rows.filter(r => r.status === 'blocked').length, skipped: 0 }, rows };
if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report)); if (report.counts.failed) process.exitCode = 1;
