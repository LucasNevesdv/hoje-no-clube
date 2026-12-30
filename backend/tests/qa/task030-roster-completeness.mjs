import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [treeArg, out] = process.argv.slice(2); assert.ok(treeArg && out);
const tree = resolve(treeArg), load = path => import(pathToFileURL(join(tree, path)).href);
const { fromPreparedRoster } = await load('backend/src/modules/player-health/application/consequence-snapshot.ts');
const { buildPlayerConsequences } = await load('backend/src/modules/player-health/application/player-consequences.ts');
const player = (clubId, id) => ({ occurrenceId: id, personId: id, clubId, name: id, overall: 70, primaryPosition: 'CM',
  secondaryPositions: [], attributes: {}, overallByPosition: {}, initialState: { condicao_fisica: 100, lesionado: false },
  contractData: { startsOn: '2026-01-01', endsOn: '2028-01-01' }, contract: { yearsRemaining: 2, assignmentKind: 'chosen' } });
const home = Array.from({length: 11}, (_, i) => player('home', 'h' + i));
const away = Array.from({length: 11}, (_, i) => player('away', 'a' + i));
const bench = player('home', 'suspended-injured-bench');
bench.initialState = { condicao_fisica: 100, lesionado: true, suspensions: [{ competitionId: 'league', editionId: 'edition', remainingMatches: 1, effectiveFrom: '2027-01-01' }] };
home.push(bench);
const clubs = new Map([['home', {id: 'home', name: 'H', players: home}], ['away', {id: 'away', name: 'A', players: away}]]);
const sources = new Map([...home, ...away].map(p => [p.occurrenceId, {initialState: p.initialState, health: undefined, discipline: []}]));
const complete = {worldDate: '2027-01-05', origin: {date: '2027-01-01', source: 'initialization_event', referenceId: 'qa-origin'}, clubs, consequenceSourceMap: sources};
const fixture = {matchId: 'qa-match', competitionId: 'league', editionId: 'edition', phaseId: 'phase', date: '2027-01-05', homeClubId: 'home', awayClubId: 'away', venue: 'neutral', rules: {kind: 'league'}};
const full = fromPreparedRoster(complete), expected = buildPlayerConsequences(full, fixture, [], [], true);
assert.equal(expected.discipline.length, 1); assert.equal(expected.discipline[0].state.remainingMatches, 0);
const cropped = {...complete, clubs: new Map([...clubs].map(([id, club]) => [id, {...club, players: club.players.filter(p => p.occurrenceId !== bench.occurrenceId)}]))};
let observed;
try {
  const partial = fromPreparedRoster(cropped), changes = buildPlayerConsequences(partial, fixture, [], [], true);
  observed = {accepted: true, memberships: partial.memberships.size, disciplineChanges: changes.discipline.length};
} catch (error) { observed = {accepted: false, code: error.code, message: error.message}; }
const passed = !observed.accepted && ['player_effects_preparation_membership_invalid', 'player_effects_preparation_incomplete'].includes(observed.code);
const report = {kind: 'pure internal contract oracle, no database or simulation', completeMembers: full.memberships.size,
  provenanceMembers: sources.size, expectedSuspensionConsumption: 1, observed, passed,
  scope: 'A malformed internal caller filters the injured suspended reserve but retains the complete provenance. The current QA consumer supplies the full roster.'};
writeFileSync(out, JSON.stringify(report, null, 2) + '\n', {flag: 'wx'}); console.log(JSON.stringify(report));
if (!passed) process.exitCode = 1;
