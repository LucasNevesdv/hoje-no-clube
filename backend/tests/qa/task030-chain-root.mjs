import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';

const { values: opts } = parseArgs({ options: { tree: { type: 'string' }, out: { type: 'string' }, spacing: { type: 'string' },
  family: { type: 'string', default: 'discovery' }, episodes: { type: 'string', default: '1000' }, smoke: { type: 'boolean' } } });
assert.ok(opts.tree && opts.out); const spacing = Number(opts.spacing), episodes = Number(opts.episodes);
assert.ok([1, 3, 7].includes(spacing) && ['discovery', 'confirm'].includes(opts.family));
assert.ok(Number.isInteger(episodes) && episodes > 0 && (opts.smoke || episodes >= 1000));
const tree = resolve(opts.tree), load = path => import(pathToFileURL(join(tree, path)).href);
const { qaTeam, qaMatch } = await load('backend/tests/fixtures/match-simulation-qa-fixture.ts');
const { simulateSeededMatch } = await load('backend/src/modules/match-simulation/application/match-execution.ts');
const { initialHealth, recoverHealth, applyHealthExposure, addHealthDays, validateHealth } = await load('backend/src/modules/player-health/domain/model.ts');
const { beginDisciplineEdition, foldDisciplineMatch, validateDiscipline } = await load('backend/src/modules/discipline/domain/model.ts');
const hash = value => createHash('sha256').update(value).digest('hex');
const files = ['backend/src/modules/match-simulation/domain/simulate-match.ts', 'backend/src/modules/match-simulation/domain/physical-match.ts', 'backend/src/modules/player-health/domain/model.ts', 'backend/src/modules/discipline/domain/model.ts'];
const hashes = () => files.map(file => ({ file, sha256: hash(readFileSync(join(tree, file))) }));
const source = { head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: tree, encoding: 'utf8' }).trim(), files: hashes() };
const startDate = '2027-12-20', baseTeams = [qaTeam('a', 70, '4-3-3', 15), qaTeam('b', 70, '4-3-3', 15)];
const rounds = Array.from({ length: 12 }, () => ({ attempted: 0, completed: 0, injuries: 0, exposureSeconds: 0, conditionBps: 0, players: 0, ineligibleInjured: 0, suspended: 0, servedWhileInjured: 0 }));
const summaries = [], stops = [], examples = []; const started = performance.now();
for (let episode = 0; episode < episodes; episode++) {
  const health = new Map(baseTeams.flatMap(team => team.players.map(player => [player.occurrenceId, initialHealth(player.occurrenceId, startDate)])));
  const discipline = new Map(baseTeams.flatMap(team => team.players.map(player => [player.occurrenceId, beginDisciplineEdition(player.occurrenceId, 'qa-league', 'qa-crossed-edition', startDate)])));
  const summary = { episode, completed: 0, injuries: 0, exposureSeconds: 0, conditionBps: 0, players: 0, served: 0, servedWhileInjured: 0, stopped: false };
  for (let round = 0; round < 12; round++) {
    const date = addHealthDays(startDate, round * spacing), counters = rounds[round]; counters.attempted++;
    for (const [id, state] of health) { health.set(id, recoverHealth(state, date)); validateHealth(health.get(id)); }
    const teams = [], problems = [];
    for (const original of baseTeams) {
      const eligible = original.players.filter(player => !health.get(player.occurrenceId).injury && discipline.get(player.occurrenceId).remainingMatches === 0);
      counters.ineligibleInjured += original.players.filter(player => health.get(player.occurrenceId).injury).length;
      counters.suspended += original.players.filter(player => discipline.get(player.occurrenceId).remainingMatches > 0).length;
      const chosen = new Set(), slots = [];
      // This laboratory policy is not a coach or an in-match substitution implementation.
      for (const slot of original.starters) {
        const candidates = eligible.filter(player => !chosen.has(player.occurrenceId));
        const player = candidates.find(player => player.occurrenceId === slot.occurrenceId) ?? candidates.find(player => player.primaryPosition === slot.position) ??
          (slot.position === 'GK' ? undefined : candidates.find(player => player.primaryPosition !== 'GK'));
        if (player) { chosen.add(player.occurrenceId); slots.push({ ...slot, occurrenceId: player.occurrenceId }); }
        else problems.push({ clubId: original.clubId, position: slot.position, reason: 'laboratory_roster_unavailable' });
      }
      if (slots.length !== 11) continue;
      const reserves = eligible.filter(player => !chosen.has(player.occurrenceId)).map(player => player.occurrenceId);
      teams.push({ ...original, starters: slots, reserves, players: eligible.map(player => ({ ...player, personId: player.occurrenceId,
        health: health.get(player.occurrenceId), eligible: true })) });
    }
    if (problems.length) { stops.push({ episode, round, date, problems }); summary.stopped = true; break; }
    const input = { ...qaMatch(teams[0], teams[1]), engineVersion: 4, parametersVersion: 4, attemptId: `root-chain-${episode}-${round}` };
    input.fixture = { ...input.fixture, date, matchId: `chain-${episode}-${round}`, editionId: 'qa-crossed-edition' };
    const seedText = `task030-root-chain-20261230|${opts.family}|${String(episode).padStart(4, '0')}|${String(round).padStart(2, '0')}`;
    const seedHex = hash(seedText).slice(0, 32); let result;
    try { result = simulateSeededMatch({ input, seedHex }); }
    catch (error) { if (error.code !== 'match_abandonment_rule_missing') throw error; stops.push({ episode, round, date, seedHex, diagnostic: { code: error.code, message: error.message } }); summary.stopped = true; break; }
    const cards = new Map();
    for (const event of result.events) if (event.type === 'card') { const list = cards.get(event.playerId) ?? []; list.push(event.card); cards.set(event.playerId, list); }
    for (const effect of result.physicalEffects) {
      const state = applyHealthExposure(health.get(effect.personId), date, effect.exposure, effect.injury); health.set(effect.personId, state);
      assert.ok(state.conditionBps >= 0 && state.conditionBps <= 10000); validateHealth(state);
      counters.injuries += Number(Boolean(effect.injury)); summary.injuries += Number(Boolean(effect.injury));
      counters.exposureSeconds += effect.participationSeconds; summary.exposureSeconds += effect.participationSeconds;
      counters.conditionBps += state.conditionBps; summary.conditionBps += state.conditionBps; counters.players++; summary.players++;
    }
    for (const [id, state] of discipline) {
      const next = foldDisciplineMatch(state, cards.get(id) ?? [], date, true); validateDiscipline(next);
      if (state.remainingMatches > 0) { assert.equal(next.remainingMatches, 0); summary.served++; if (health.get(id).injury) { summary.servedWhileInjured++; counters.servedWhileInjured++; } }
      discipline.set(id, next);
    }
    summary.completed++; counters.completed++;
    if (episode < 3) examples.push({ episode, round, date, seedHex, score: result.regulation,
      health: [...health.values()].map(state => ({ personId: state.personId, conditionBps: state.conditionBps, load: state.loadBuckets, injury: state.injury })),
      discipline: [...discipline.values()].filter(state => state.yellowBalance || state.remainingMatches) });
  }
  summaries.push(summary);
}
assert.deepEqual(hashes(), source.files);
const result = { spacing, family: opts.family, episodes, smoke: Boolean(opts.smoke), source, startDate, rounds, summaries, stops, examples,
  attemptedMaximum: episodes * 12, completed: summaries.reduce((sum, row) => sum + row.completed, 0), elapsedMs: performance.now() - started,
  interpretation: 'Laboratory chained states, not automatic coach/world integration. D01 and recovery are actual domain transitions. Whole episodes are sampling units; stopped trajectories retained without fabricated results.' };
mkdirSync(opts.out, { recursive: true }); writeFileSync(join(opts.out, `spacing-${spacing}.json`), JSON.stringify(result) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ spacing, family: opts.family, episodes, completed: result.completed, stops: stops.length, elapsedMs: result.elapsedMs }));
if (stops.length) process.exitCode = 1;
