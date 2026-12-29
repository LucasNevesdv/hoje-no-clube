import assert from "node:assert/strict";
import { loadTacticsMatchInput } from "../../src/modules/match-simulation/application/index.js";
import type { MatchTeam } from "../../src/modules/match-simulation/domain/index.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresTransaction } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { PostgresTacticsStore } from "../../src/modules/tactics/infrastructure/postgres-tactics-store.js";
import { PostgresWorldStateReader } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";

const catalog = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
const selectedClubs = [
  ["c_0fd83f65af3938e6", "c_649c614183e5c44d"], // Bayern e Mirassol
  ["c_6755e7a04deaf2ff", "c_90a453d438fb36d9"], // Dortmund e Bahia
  ["c_438f7223b940ea51", "c_35aad4076f97f069"], // River Plate e Flamengo
  ["c_69f5c3c8f58166f2", "c_0979539f68b517f7"], // Jeonbuk e Suwon Samsung
  ["c_4fc1d3ddfbeee6ed", "c_76f11d73a43bf572"], // Al Ahly e Mamelodi Sundowns
  ["c_d6d290e570833bd5", "c_7e875eedb8ed8d68"], // Barcelona SC e FC Barcelona
  ["c_2098f5d85929913d", "c_480d38a43bc41065"], // Real Madrid e Castilla
  ["c_ddc7ed531177d139", "c_7079c5fa2b727de8"], // Inter Miami e Seattle
  ["c_2571773f195ee6ed", "c_3036f7ec68de3e43"], // Feyenoord e Bournemouth
  ["c_764c5101f34c0ed7", "c_990f5d4ea28a0294"], // Manchester City e Rotherham
  ["c_86148681a94a316d", "c_2c42b287095c132a"], // Shimizu e Urawa
  ["c_64bb9505cb71c3e2", "c_0e06334ca07e95c9"], // Guadalajara e Pachuca
  ["c_b82dfdb418ef26ad", "c_a072d7930f3ce506"] // Auckland City e River Plate uruguaio
] as const;

async function main() {
  const [port, cluster, saveId] = process.argv.slice(2);
  assert.ok(port && /^\d{4,5}$/.test(port) && port !== "5432" && cluster && /^\d+$/.test(cluster) && saveId,
    "Informe porta isolada, identificador do cluster e UUID da carreira descartável.");
  const settings = readTestDatabaseSettings();
  for (const url of [settings.runtimeUrl, settings.migratorUrl]) assert.equal(new URL(url).host, "127.0.0.1:" + port);
  const admin = createPostgresPool(settings.migratorUrl, 1);
  const runtime = createPostgresPool(settings.runtimeUrl, 1);
  try {
    await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
    assert.equal((await admin.query("SELECT system_identifier::text AS id FROM pg_control_system()")).rows[0]?.id, cluster);
    await verifyDatabaseIdentity(runtime, "test", "futebas_app");
    const db = await runtime.connect();
    try {
      await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const { rows: [save] } = await db.query<{ account_id: string; date: string }>(
        "SELECT account_id,world_date::text AS date FROM saves WHERE id=$1 AND catalog_version_sha256=$2 AND lifecycle_state='ready'",
        [saveId, catalog]);
      assert.ok(save);
      const world = new PostgresWorldStateReader(db);
      const transaction = Object.assign(new PostgresTransaction(db), { world, tactics: new PostgresTacticsStore(db) });
      const teams: MatchTeam[] = [];
      const skipped: { clubIds: readonly string[]; reason: string }[] = [];
      for (const [index, [homeClubId, awayClubId]] of selectedClubs.entries()) {
        try {
          const {home, away} = await loadTacticsMatchInput(transaction, {accountId: save.account_id, saveId}, {
            homeClubId, awayClubId, matchId: "task029-corpus-" + index, editionId: "task029-corpus",
            competitionId: "task029-qa", phaseId: "qa", date: save.date, venue: "neutral", rules: {kind: "league"}
          });
          if (![home, away].every(team => team.starters.length === 11 && team.starters.every(p => p.occurrenceId !== null))) {
            skipped.push({clubIds: [homeClubId, awayClubId], reason: "escalação incompleta"});
          } else {
            teams.push(home, away);
          }
        } catch (error) {
          if (!(error instanceof Error) || error.name !== "MatchSimulationError") throw error;
          skipped.push({clubIds: [homeClubId, awayClubId], reason: error.message});
        }
      }
      await db.query("COMMIT");
      assert(teams.length >= 12);
      console.log(JSON.stringify({catalog, date: save.date, teams, skipped}));
    } finally { db.release(); }
  } finally { await Promise.all([admin.end(), runtime.end()]); }
}

void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
