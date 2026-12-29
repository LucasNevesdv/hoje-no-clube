import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { createMatchRandom, simulateMatch, type MatchInput, type MatchResult, type MatchTeam } from "../../src/modules/match-simulation/domain/index.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { loadTacticsMatchInput } from "../../src/modules/match-simulation/application/index.js";
import { PostgresTransaction } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { eligibility } from "../../src/modules/tactics/domain/player-assessment.js";
import { PostgresTacticsStore } from "../../src/modules/tactics/infrastructure/postgres-tactics-store.js";
import { PostgresWorldStateReader } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";

const catalog = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
const bayern = { id: "c_0fd83f65af3938e6", name: "FC Bayern München" };
const mirassol = { id: "c_649c614183e5c44d", name: "Mirassol" };
const match = { matchId: "task029-bayern-mirassol", competitionId: "task029-qa", editionId: "task029-qa-2027" };
const size = 512;
const seedAt = (n: number) => createHash("sha256")
  .update("futebas/task-029/qa/v1/" + String(n).padStart(4, "0")).digest("hex").slice(0, 32);
const average = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

async function readOfficial(port: string, cluster: string, saveId: string) {
  const settings = readTestDatabaseSettings();
  for (const endpoint of [settings.runtimeUrl, settings.migratorUrl]) {
    assert.equal(new URL(endpoint).host, "127.0.0.1:" + port);
    assert.notEqual(port, "5432", "Use o QA isolado.");
  }
  const admin = createPostgresPool(settings.migratorUrl, 1);
  const runtime = createPostgresPool(settings.runtimeUrl, 1);
  try {
    await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
    assert.equal((await admin.query("SELECT system_identifier::text AS id FROM pg_control_system()")).rows[0]?.id, cluster);
    await verifyDatabaseIdentity(runtime, "test", "futebas_app");
    const db = await runtime.connect();
    try {
      await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const { rows: [save] } = await db.query<{ account_id: string; date: string; storage_model: string }>(
        `SELECT s.account_id,w.world_date::text AS date,w.storage_model FROM saves s
         JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
         WHERE s.id=$1 AND s.catalog_version_sha256=$2 AND s.lifecycle_state='ready'`, [saveId, catalog]);
      assert.ok(save);
      const { account_id: accountId, date, storage_model: storage } = save;
      const scope = { saveId, accountId };
      const reader = new PostgresWorldStateReader(db);
      const origin = await new PostgresTacticsStore(db).originDate(scope);
      const transaction = Object.assign(new PostgresTransaction(db), {
        world: reader, tactics: new PostgresTacticsStore(db)
      });
      const selected = await loadTacticsMatchInput(transaction, scope, { ...match, date, phaseId: "qa",
        homeClubId: bayern.id, awayClubId: mirassol.id, venue: "neutral", rules: { kind: "league" } });
      async function countSide(team: MatchTeam, label: string, opponentClubId: string) {
        const roster = await reader.getRoster(scope, team.clubId);
        assert.equal(team.name, label);
        const eligible = roster.players.filter(p => eligibility(p, team.clubId, date, origin, {
          ...match, date, opponentClubId
        }).status === "eligible");
        assert.equal(team.starters.length, 11);
        const starters = new Set(team.starters.map(p => p.occurrenceId));
        return { team, roster: roster.players.length, eligible: eligible.length,
          startingOverall: average(team.players.filter(p => starters.has(p.occurrenceId)).map(p => p.overall)) };
      }
      const left = await countSide(selected.home, bayern.name, mirassol.id);
      const right = await countSide(selected.away, mirassol.name, bayern.id);
      await db.query("COMMIT");
      return { date, storage, left, right };
    } finally { db.release(); }
  } finally { await Promise.all([admin.end(), runtime.end()]); }
}

function neutralControl(source: MatchTeam, awayId: string): MatchTeam {
  const id = (x: string) => "reference:" + x;
  return { ...source, clubId: awayId, name: "Controle equivalente ao Bayern",
    starters: source.starters.map(p => ({ ...p, occurrenceId: p.occurrenceId === null ? null : id(p.occurrenceId) })),
    reserves: source.reserves.map(id),
    players: source.players.map(p => ({ ...p, clubId: awayId, occurrenceId: id(p.occurrenceId) })) };
}

type Summary = Pick<MatchResult, "regulation" | "statistics">;
function summary(results: readonly Summary[]) {
  const side = (key: "home" | "away") => {
    const m = (field: "goals" | "chances" | "shots" | "shotsOnTarget" | "saves" | "possessionSeconds") =>
      average(results.map(r => r.statistics[key][field]));
    return { goals: m("goals"), chances: m("chances"), shots: m("shots"), onTarget: m("shotsOnTarget"),
      saves: m("saves"), possessionPct: m("possessionSeconds") / 54,
      precisionPct: m("shots") ? 100 * m("shotsOnTarget") / m("shots") : null };
  };
  let wins = 0, draws = 0;
  const scores: Record<string, number> = {};
  for (const { regulation: { homeGoals, awayGoals } } of results) {
    const key = homeGoals + ":" + awayGoals;
    scores[key] = (scores[key] ?? 0) + 1;
    if (homeGoals > awayGoals) wins++;
    if (homeGoals === awayGoals) draws++;
  }
  return { home: side("home"), away: side("away"), wins, draws, losses: results.length - wins - draws, scores };
}

async function main() {
  const [port, cluster, saveId] = process.argv.slice(2);
  assert.ok(port && /^\d{4,5}$/.test(port) && cluster && /^\d+$/.test(cluster) && saveId,
    "Informe porta, identificador do cluster QA e UUID da carreira descartável de catálogo oficial.");
  const { date, storage, left, right } = await readOfficial(port, cluster, saveId);
  const home = left.team, away = right.team, control = neutralControl(home, away.clubId);
  const run = (index: number, opposite: MatchTeam) => {
    const input: MatchInput = { engineVersion: 1, parametersVersion: 1, attemptId: "task029-qa-" + index,
      fixture: { ...match, phaseId: "qa", date, homeClubId: home.clubId, awayClubId: opposite.clubId,
        venue: "neutral", rules: { kind: "league" } }, home, away: opposite };
    return simulateMatch(input, createMatchRandom(1, seedAt(index)));
  };
  const observed: Summary[] = [], equivalent: Summary[] = [];
  const start = performance.now();
  for (let i = 0; i < size; i++) {
    const actual = run(i, away), reference = run(i, control);
    observed.push({ regulation: actual.regulation, statistics: actual.statistics });
    equivalent.push({ regulation: reference.regulation, statistics: reference.statistics });
  }
  const durationMs = performance.now() - start;
  const paired = Object.fromEntries((["goals", "chances", "shots"] as const).map(metric => {
    const delta = (r: Summary) => r.statistics.home[metric] - r.statistics.away[metric];
    const values = observed.map((r, i) => delta(r) - delta(equivalent[i]));
    const mean = average(values);
    const margin = 1.96 * Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (size - 1) / size);
    return [metric, { mean, lower95: mean - margin, upper95: mean + margin }];
  }));
  const example = run(0, away);
  assert.deepEqual(run(0, away), example);
  const names = new Map([...home.players, ...away.players].map(p => [p.occurrenceId, p.name]));
  const goals = example.events.flatMap(event => event.type === "shot" && event.outcome === "goal"
    ? [{ minute: event.minute, second: event.second, side: event.side, author: names.get(event.playerId),
        assist: event.assistId === null ? null : names.get(event.assistId), chanceSequence: event.chanceSequence,
        shotSequence: event.sequence }] : []);
  console.log(JSON.stringify({ catalog, date, storage, clubs: [left, right].map(side => ({
    name: side.team.name, roster: side.roster, eligible: side.eligible, startingOverall: side.startingOverall,
    formation: side.team.formation, tactic: side.team.tactic
  })), pairs: size, durationMs, observed: summary(observed), equivalent: summary(equivalent), paired,
  example: { seed: seedAt(0), sameReplay: true, score: example.regulation, statistics: example.statistics,
    events: example.events.length, goals } }, null, 2));
}

void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });