import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { createPostgresMatchInputLoader } from "../../src/modules/match-simulation/infrastructure/postgres-match-inputs.js";
import { loadTacticsMatchInput } from "../../src/modules/match-simulation/application/index.js";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { PostgresWorldStateReader } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { PostgresTacticsStore } from "../../src/modules/tactics/infrastructure/postgres-tactics-store.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { tacticPlayer, tacticsClub, validLineup } from "../fixtures/catalog/tactics-fixture.js";
import { prepareMatchQaCatalog, qaAwayClub } from "../fixtures/match-simulation-qa-catalog.js";
import { qaMatch, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";

const [port, cluster] = process.argv.slice(2);
assert(port && /^[1-9][0-9]{3,4}$/.test(port) && port !== "5432");
assert(cluster && /^futebas_t029r3qa[0-9]+$/.test(cluster));
const settings = readTestDatabaseSettings();
for (const url of [settings.migratorUrl, settings.runtimeUrl]) {
  assert.equal(new URL(url).host, "127.0.0.1:" + port);
}
const migrate = createPostgresPool(settings.migratorUrl, 1);
const appPool = createPostgresPool(settings.runtimeUrl, 2);
const child = promisify(execFile);
const testedAccounts: string[] = [];
let composition: ReturnType<typeof createBackendComposition> | undefined;

async function counts() {
  const { rows: [result] } = await migrate.query(
    "SELECT (SELECT count(*)::int FROM accounts) AS accounts, (SELECT count(*)::int FROM saves) AS saves, " +
    "(SELECT count(*)::int FROM events) AS events, (SELECT count(*)::int FROM event_outbox) AS outbox, " +
    "(SELECT count(*)::int FROM command_receipts) AS receipts, (SELECT count(*)::int FROM save_world_matches) AS agenda");
  return result;
}

async function createCareer(catalogVersion: string, model: 1 | 2): Promise<SaveContext> {
  const accountId = randomUUID();
  await migrate.query("INSERT INTO accounts(id) VALUES ($1)", [accountId]);
  testedAccounts.push(accountId);
  const created = await composition!.savesApplication.create(accountId, randomUUID(), {
    managerName: "Teste independente R3", catalogVersion, clubId: tacticsClub, slotNumber: 1
  });
  const saveId = created.save.id;
  if (model === 1) await migrate.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2", [accountId, saveId]);
  await child(process.execPath, ["--import", "tsx", "backend/src/workers/main.ts", "--target=test", "--save-id=" + saveId, "--once"],
    { windowsHide: true, timeout: 20_000 });
  return { accountId, saveId };
}

try {
  await verifyDatabaseIdentity(migrate, "test", "futebas_migrator");
  const { rows: [identity] } = await migrate.query(
    "SELECT current_setting('cluster_name') AS cluster, inet_server_port()::text AS port, " +
    "(SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()) AS other");
  assert.deepEqual(identity, { cluster, port, other: 0 });
  await verifyDatabaseIdentity(appPool, "test", "futebas_app");
  const before = await counts();
  assert.deepEqual(before, { accounts: 0, saves: 0, events: 0, outbox: 0, receipts: 0, agenda: 0 });
  const catalog = await prepareMatchQaCatalog(migrate);
  composition = createBackendComposition("test");
  const snapshot = await createCareer(catalog, 1);
  const prepared = await createCareer(catalog, 2);
  const unit = new PostgresUnitOfWork(appPool);
  const load = createPostgresMatchInputLoader(appPool);
  const world = new PostgresWorldStateReader(appPool);
  const { rows: [save] } = await appPool.query(
    "SELECT world_date::text AS date, revision::text AS revision FROM saves WHERE account_id=$1 AND id=$2",
    [prepared.accountId, prepared.saveId]);
  assert(save);
  const first = { ...qaMatch(qaTeam(tacticsClub), qaTeam(qaAwayClub)).fixture, date: save.date };
  const second = { ...first, matchId: "qa-opposite", homeClubId: qaAwayClub, awayClubId: tacticsClub };
  const fixtures = [first, second];

  const beforeReads = await counts();
  for (const scope of [snapshot, prepared]) {
    const expected = await unit.execute(async transaction => {
      const adapted = Object.assign(transaction, { world: new PostgresWorldStateReader(transaction),
        tactics: new PostgresTacticsStore(transaction) });
      return Promise.all(fixtures.map(fixture => loadTacticsMatchInput(adapted, scope, fixture)));
    }, { isolationLevel: "REPEATABLE READ", readOnly: true });
    assert.deepEqual(await load(scope, fixtures), expected);
    assert.deepEqual(await load(scope, [...fixtures].reverse()), [...expected].reverse());
  }
  await assert.rejects(load({ accountId: snapshot.accountId, saveId: prepared.saveId }, fixtures),
    { code: "CAREER_WORLD_NOT_READY" });
  assert.deepEqual(await counts(), beforeReads);

  const transfer = tacticPlayer(5);
  const release = tacticPlayer(6);
  await migrate.query(
    "INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id,state_overrides) " +
    "VALUES ($1,$2,$3,true,$4,jsonb_build_object('overall',100,'contractData',jsonb_build_object('startsOn','2027-01-01','endsOn','2030-01-01'))), " +
    "($1,$2,$5,true,NULL,'{}')",
    [prepared.accountId, prepared.saveId, transfer, qaAwayClub, release]);
  await migrate.query(
    "INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents) " +
    "VALUES ($1,$2,$3,'active',$4,2,120000), ($1,$2,$5,'released',NULL,NULL,NULL)",
    [prepared.accountId, prepared.saveId, transfer, qaAwayClub, release]);
  const [changed, inverted] = await load(prepared, fixtures);
  const north = changed!.home.players.map(player => player.occurrenceId);
  assert(!north.includes(transfer) && !north.includes(release));
  assert(changed!.away.players.some(player => player.occurrenceId === transfer && player.clubId === qaAwayClub));
  assert.deepEqual(changed!.away, inverted!.home);
  const free = await world.getFreeAgents(prepared);
  assert(free.players.some(player => player.occurrenceId === release && player.clubId === null));
  const sameClubInSnapshot = await world.getRoster(snapshot, tacticsClub);
  assert(sameClubInSnapshot.players.some(player => player.occurrenceId === transfer));
  assert(sameClubInSnapshot.players.some(player => player.occurrenceId === release));

  const [snapshotOld] = await load(snapshot, [first]);
  const { rows: [snapshotSave] } = await appPool.query("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2",
    [snapshot.accountId, snapshot.saveId]);
  const updated = { ...validLineup(0), tactic: { style: "vertical", posture: "defensive", tempo: "fast" } } as const;
  await composition.tacticsApplication.confirm(snapshot, randomUUID(), BigInt(snapshotSave!.revision), updated, null);
  const [snapshotNew] = await load(snapshot, [{ ...first, matchId: "qa-after-confirm" }]);
  assert.notDeepEqual(snapshotOld!.home.tactic, snapshotNew!.home.tactic);
  assert.deepEqual(snapshotNew!.home.tactic, updated.tactic);
  assert.deepEqual(await load(prepared, fixtures), [changed, inverted]);

  const jobId = randomUUID();
  await migrate.query(
    "INSERT INTO save_world_advance_jobs(id,account_id,save_id,request_key,requested_revision,origin_date,target_date,cursor_date,processing_date,status) " +
    "VALUES ($1,$2,$3,$4,$5,$6::date,$6::date+1,$6::date,$6::date+1,'running')",
    [jobId, prepared.accountId, prepared.saveId, randomUUID(), save.revision, save.date]);
  const duringJob = await counts();
  await assert.rejects(load(prepared, fixtures), { name: "SaveLifecycleConflictError" });
  assert.deepEqual(await counts(), duringJob);
  await migrate.query("UPDATE save_world_advance_jobs SET status='completed',processing_date=NULL WHERE id=$1", [jobId]);
  assert.deepEqual(await load(prepared, fixtures), [changed, inverted]);
  console.info(JSON.stringify({ cluster, port, catalog, models: ["snapshot_v1", "catalog_base_v2"],
    checks: ["ordem", "mesma escalação individual", "conta divergente", "atleta transferido", "atleta liberado",
      "save isolado", "alteração tática vista após confirmação", "avanço em execução bloqueia", "nova rodada após conclusão"],
    beforeReads, duringJob }, null, 2));
} finally {
  try {
    if (testedAccounts.length > 0) {
      await migrate.query("DELETE FROM accounts WHERE id=ANY($1::uuid[])", [testedAccounts]);
      const after = await counts();
      assert.deepEqual(after, { accounts: 0, saves: 0, events: 0, outbox: 0, receipts: 0, agenda: 0 });
      console.info("QA_R3_PG_CLEAN " + JSON.stringify(after));
    }
  } finally {
    await Promise.all([composition?.close(), appPool.end(), migrate.end()]);
  }
}
