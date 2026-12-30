import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { SportsQaFixture, managerClub, opponents, annualEdition, mainCupId, mainCupEdition, type SportsQaCareer, type SportsQaAccount } from "../../../frontend/tests/manual/task028-sports-fixture.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { PostgresPlayerConsequenceStore } from "../../src/modules/player-health/infrastructure/postgres-player-consequences.js";
import { addHealthDays, applyHealthExposure, recoverHealth } from "../../src/modules/player-health/domain/model.js";
import { beginDisciplineEdition, foldDisciplineMatch } from "../../src/modules/discipline/domain/model.js";
import type { PlayerConsequenceBatch } from "../../src/modules/player-health/application/player-consequences.js";
import { qaMatch, qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import type { CalendarInput } from "../../src/modules/competition-catalog/domain/calendar/model.js";

/** Explicitly isolated QA only. No fallback to the principal checkout's environment. */
export function assertTask030BrowserTarget(env:NodeJS.ProcessEnv, platform:NodeJS.Platform) {
  const port = env.TASK030_QA_PORT;
  const cluster = env.TASK030_QA_CLUSTER_ID;
  assert.ok(port && cluster,"TASK030 QA port and system identifier must be explicit");
  assert.match(cluster,/^\d{19}$/);
  const ephemeralGitHub = platform === "linux" && env.GITHUB_ACTIONS === "true" &&
    env.RUNNER_ENVIRONMENT === "github-hosted" && env.TASK030_EPHEMERAL_GITHUB_QA === "1" &&
    env.GITHUB_REPOSITORY?.toLowerCase() === "lucasnevesdv/hoje-no-clube";
  if(port === "5432") assert.ok(ephemeralGitHub,"5432 is permitted only in the verified ephemeral GitHub Linux context");
  else assert.ok(Number.isInteger(Number(port)) && Number(port)>=55475 && Number(port)<=55499,"Local QA requires an isolated port 55475–55499");
  const paths=new Map<string,string>();
  for (const key of ["DATABASE_ADMIN_URL", "DATABASE_URL", "MIGRATOR_DATABASE_URL", "TEST_DATABASE_URL", "TEST_MIGRATOR_DATABASE_URL"]) {
    assert.ok(env[key], key + " is required");
    const url = new URL(env[key]!);
    assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, port);
    assert.ok(url.protocol === "postgres:" || url.protocol === "postgresql:");
    assert.equal(url.username,key === "DATABASE_ADMIN_URL" ? "postgres" : key.includes("MIGRATOR") ? "futebas_migrator" : "futebas_app");
    if(key === "DATABASE_ADMIN_URL")assert.equal(url.pathname,"/postgres");
    else if(key.startsWith("TEST_"))assert.equal(url.pathname,"/gestor_futebol_test");
    else assert.ok(["/gestor_futebol_dev","/gestor_futebol_test"].includes(url.pathname));
    paths.set(key,url.pathname);
  }
  assert.equal(paths.get("DATABASE_URL"),paths.get("MIGRATOR_DATABASE_URL"),"Runtime/migrator aliases must select the same database");
  return {port,cluster,ephemeralGitHub};
}
export async function prepareTask030BrowserFixture() {
  const {port,cluster} = assertTask030BrowserTarget(process.env,process.platform);
  const identityPool = createPostgresPool(process.env.DATABASE_ADMIN_URL!, 1);
  try {
    const row = (await identityPool.query<{ id: string; port: number }>("SELECT (SELECT system_identifier::text FROM pg_control_system()) AS id,inet_server_port() AS port")).rows[0]!;
    assert.equal(row.id, cluster); assert.equal(String(row.port), port);
  } finally { await identityPool.end(); }
  const qa = await SportsQaFixture.prepare({ task030: "consequences-browser-only" }, 22, document => {
    const club = document.paises.flatMap(country => country.divisoes).flatMap(division => division.clubes).find(club => club.id === managerClub)!;
    const player = (club.jogadores as Record<string, unknown>[]).find(player => player.id === managerClub+"-professional-21")!;
    const initial = player.estado_inicial as Record<string, unknown>;
    assert(Object.hasOwn(initial, "condicao_fisica")); delete initial.condicao_fisica;
  });
  return new Task030BrowserFixture(qa);
}

export class Task030BrowserFixture {
  constructor(readonly qa: SportsQaFixture) {}
  async create(account: SportsQaAccount, model: 1 | 2): Promise<SportsQaCareer> {
    // BEFORE INSERT avoids racing the real initialization worker for snapshot_v1.
    // The trigger is restricted to this generated QA account and removed immediately.
    const trigger = "task030_model_" + randomUUID().replaceAll("-", "");
    const functionName = trigger + "_fn";
    if (model === 1) {
      await this.qa.pool.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.account_id='${account.id}'::uuid THEN NEW.world_model=1; END IF; RETURN NEW; END $$`);
      await this.qa.pool.query(`CREATE TRIGGER ${trigger} BEFORE INSERT ON saves FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);
    }
    try { return await this.qa.createCareer(account, `QA TASK030 modelo ${model}`, 1); }
    finally {
      if (model === 1) {
        await this.qa.pool.query(`DROP TRIGGER ${trigger} ON saves`);
        await this.qa.pool.query(`DROP FUNCTION ${functionName}()`);
      }
    }
  }
  async ready(career: SportsQaCareer) {
    const row = (await this.qa.pool.query<{ state: string; model: string }>(`SELECT s.lifecycle_state AS state,w.storage_model AS model FROM saves s
      LEFT JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id WHERE s.account_id=$1 AND s.id=$2`, [career.accountId, career.saveId])).rows[0];
    return row;
  }
  async seed(career: SportsQaCareer) {
    const roster = await this.qa.composition.worldStateReader.getRoster(career, managerClub);
    const players = roster.players.filter(player => player.primaryPosition !== "GK");
    const unknownMissing = roster.players.find(player => player.occurrenceId === managerClub+"-professional-21")!;
    assert(unknownMissing);
    assert.ok(players.length >= 2);
    const injured = players[0]!, suspended = players[1]!;
    const validView = await this.qa.composition.tacticsApplication.read(career, null);
    const selectedUnknown = validView.recommendation.starters.find(slot => slot.occurrenceId && slot.position !== "GK" &&
      ![injured.occurrenceId, suspended.occurrenceId].includes(slot.occurrenceId));
    assert.ok(selectedUnknown?.occurrenceId);
    const unknown = roster.players.find(player => player.occurrenceId === selectedUnknown.occurrenceId)!;
    const starters = validView.recommendation.starters.map(slot => {
      assert.ok(slot.occurrenceId); return { occurrenceId: slot.occurrenceId, position: slot.position, x: slot.x, y: slot.y, ...(slot.roleId && { roleId: slot.roleId }) };
    });
    await this.qa.composition.tacticsApplication.confirm(career, randomUUID(), BigInt(validView.revision), {
      formation: validView.recommendation.formation, starters, reserves: validView.recommendation.reserves,
      rosterOrder: roster.players.map(player => player.occurrenceId), tactic: validView.recommendation.tactic
    }, null);
    const fixture = { ...qaMatch(qaTeam(managerClub), qaTeam(opponents[0])).fixture, competitionId: "annual", editionId: annualEdition,
      date: roster.worldDate, matchId: "qa030-browser-initial-effects" };
    const store = new PostgresPlayerConsequenceStore(this.qa.runtime);
    const snapshot = await store.readMany(career, { personIds: [injured.personId], occurrenceIds: [suspended.occurrenceId] });
    const before = snapshot.health.get(injured.personId)!;
    const health = applyHealthExposure(before, fixture.date, { minutes: 35, endurance: 70, intensityBps: 10000, position: injured.primaryPosition }, {
      injuryId: randomUUID(), startedOn: fixture.date, diagnosis: "contusion", severity: "minor", forecastReturnOn: addHealthDays(fixture.date, 2), recoveryUnitsRemaining: 2000, lastProgressOn: fixture.date
    });
    const discipline = foldDisciplineMatch(beginDisciplineEdition(suspended.occurrenceId, fixture.competitionId, fixture.editionId, fixture.date), ["red"], fixture.date, true);
    await this.apply(career, { fixture, health: [{ expectedRevision: before.revision, state: health }], discipline: [{ expectedRevision: 0, state: discipline }] });
    await this.qa.inCareer(career, async client => {
      const storage = (await this.ready(career))!.model;
      if (storage === "snapshot_v1") {
        const changed = await client.query(`UPDATE save_world_players SET base_state=jsonb_set(base_state,'{initialState,condicao_fisica}','null'::jsonb,true)
          WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3`, [career.accountId, career.saveId, unknown.occurrenceId]);
        assert.equal(changed.rowCount, 1);
      } else {
        await client.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides)
          VALUES($1,$2,$3,'{"initialState":{"condicao_fisica":null}}'::jsonb)
          ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=
            jsonb_set(save_world_player_overrides.state_overrides,'{initialState}',
              COALESCE(save_world_player_overrides.state_overrides->'initialState','{}'::jsonb)||'{"condicao_fisica":null}'::jsonb,true)`,
        [career.accountId, career.saveId, unknown.occurrenceId]);
      }
    });
    const initialPublication = await this.qa.publishCalendar(career, fixture.date, true);
    assert.equal(initialPublication.status, "published", "Histórico QA deve estar no passado da data mundial antes de publicar.");
    //028 deliberately has only completed manager cup matches. Add a declared
    //future QA appointment through the real scheduler, preserving its history.
    const publication = (await this.qa.pool.query<{ revision: number; source: CalendarInput }>(
      "SELECT revision,source FROM save_calendar_publications WHERE account_id=$1 AND save_id=$2", [career.accountId, career.saveId])).rows[0]!;
    const futureCup: CalendarInput = { ...publication.source, fixtures: [...publication.source.fixtures, {
      editionId: mainCupEdition, competitionId: mainCupId, phaseId: "final", matchId: "qa030:upcoming-cup",
      round: 3, leg: 1, homeClubId: managerClub, awayClubId: opponents[1], status: "scheduled",
      plannedDate: addHealthDays(fixture.date, 1), window: { startDate: addHealthDays(fixture.date, 1), endDate: addHealthDays(fixture.date, 5) }, venueId: "qa028-cup"
    }] };
    const published = await this.qa.composition.competitionCalendarScheduler.publish(career, { key: randomUUID(), expectedRevision: publication.revision, input: futureCup });
    assert.equal(published.status, "published");
    return { injured, suspended, unknown, unknownMissing, fixture, recoveryDate: addHealthDays(fixture.date, 3) };
  }
  async apply(career: SportsQaCareer, changes: Pick<PlayerConsequenceBatch, "fixture" | "health" | "discipline">) {
    const client = await this.qa.runtime.connect();
    try {
      await client.query("BEGIN");
      const row = (await client.query<{ revision: string }>("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2 FOR UPDATE", [career.accountId, career.saveId])).rows[0]!;
      const result = await new PostgresPlayerConsequenceStore(client).applyBatch(career, { ...changes, commandId: randomUUID(), idempotencyKey: randomUUID(),
        expectedSaveRevision: BigInt(row.revision), attemptId: changes.fixture.matchId, engineVersion: 4, parametersVersion: 4 });
      await client.query("COMMIT"); return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  }
  async recoverFixture(career: SportsQaCareer, personId: string, fixture: PlayerConsequenceBatch["fixture"]) {
    const store = new PostgresPlayerConsequenceStore(this.qa.runtime), snapshot = await store.readMany(career, { personIds: [personId] });
    const before = snapshot.health.get(personId)!;
    const on = addHealthDays(fixture.date, 3);
    const state = applyHealthExposure(recoverHealth(before, on), on, { minutes: 0, endurance: 70, intensityBps: 10000, position: "CM" });
    await this.apply(career, { fixture: { ...fixture, date: on, matchId: "qa030-browser-recovery-fixture" }, health: [{ expectedRevision: before.revision, state }], discipline: [] });
  }
  async postponeCup(career: SportsQaCareer, origin: string) {
    const row = (await this.qa.pool.query<{ revision: number }>("SELECT revision FROM save_calendar_publications WHERE account_id=$1 AND save_id=$2", [career.accountId, career.saveId])).rows[0]!;
    const result = await this.qa.composition.competitionCalendarScheduler.reschedule(career, { key: randomUUID(), expectedRevision: row.revision,
      match: { editionId: mainCupEdition, matchId: "qa030:upcoming-cup" }, date: addHealthDays(origin, 4), reason: "Adiamento da fixture QA030 para observar recuperação sem atravessar partida do gestor" });
    assert.equal(result.status, "published");
  }
  async oracle(career: SportsQaCareer) {
    return (await this.qa.pool.query(`SELECT world_date::text,revision::text,
      (SELECT jsonb_agg(state ORDER BY person_id) FROM save_player_health WHERE account_id=$1 AND save_id=$2) AS health,
      (SELECT jsonb_agg(state ORDER BY competition_id,edition_id,occurrence_id) FROM save_player_discipline WHERE account_id=$1 AND save_id=$2) AS discipline,
      (SELECT count(*)::int FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2) AS batches
      FROM saves WHERE account_id=$1 AND id=$2`, [career.accountId, career.saveId])).rows[0];
  }
}
