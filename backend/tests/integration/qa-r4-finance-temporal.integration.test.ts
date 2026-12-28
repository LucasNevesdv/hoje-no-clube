import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createAuthApplication } from "../../src/modules/auth/application/index.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../src/modules/auth/infrastructure/node-auth-crypto.js";
import { PostgresAuthStore } from "../../src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { readCatalogJson } from "../../src/modules/catalog/infrastructure/json/read-catalog-json.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { generateRecurringInputs } from "../../src/modules/finance/application/recurring-inputs.js";
import { PostgresFinanceStore } from "../../src/modules/finance/infrastructure/postgres/postgres-finance-store.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { parseApiConfig } from "../../src/presentation/http/api-config.js";
import { buildServer } from "../../src/presentation/http/server.js";
import { createBackendComposition } from "../../src/shared/composition.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { releaseFixturePlayers } from "../fixtures/roster-release.js";

const clubId = "fixture-club-northvale";
const playerId = "fixture-player-keeper";
const savesByModel = new Map<number, SaveContext>();
let accountId: string | undefined;
let qa: Pool | undefined;
let runtime: Pool | undefined;
let backend: ReturnType<typeof createBackendComposition> | undefined;
let reader: PostgresFinanceStore;
let api: ReturnType<typeof buildServer> | undefined;
let sessionCookie: string;

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  qa = createPostgresPool(settings.migratorUrl, 2);
  runtime = createPostgresPool(settings.runtimeUrl, 2);
  await verifyDatabaseIdentity(qa, "test", "futebas_migrator");
  await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  backend = createBackendComposition("test");
  reader = new PostgresFinanceStore(runtime);

  const path = "backend/tests/fixtures/catalog/catalog-small-v1.json";
  const fixture = await readCatalogJson(path);
  const catalog = validateCatalog(fixture.document).document;
  const version = fixture.sourceSha256;
  await new ImportCatalog(new PostgresCatalogStore(qa, runtime)).execute({
    sourceSha256: version, sourceFile: path, sourceBytes: fixture.sourceBytes, format: catalog.formato
  }, catalog, false);
  await new PostgresIdentityReconciliationStore(qa).initializeAssignments(version);
  await new PostgresWorldBasePreparation(qa).prepare(version);

  const auth = createAuthApplication(new PostgresAuthStore(qa), nodePasswordHasher,
    createNodeAuthCrypto(settings.runtimeUrl), { sessionTtlSeconds: 3600, loginWindowSeconds: 900, loginMaxFailures: 8 });
  const login = "qa_r4_temporal_" + randomUUID().replaceAll("-", "");
  const password = randomUUID() + "Z7!";
  await auth.createInitialAccount(login, password);
  accountId = (await qa.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login]
  )).rows[0]?.account_id;
  if (!accountId) throw new Error("QA account creation was not persisted");
  const origin = "http://127.0.0.1:4280";
  api = buildServer(parseApiConfig({ AUTH_ALLOWED_ORIGIN: origin, API_LOG_LEVEL: "silent" }),
    backend.application, backend.authApplication, backend.savesApplication, backend.catalogApplication,
    backend.worldStateReader, backend.tacticsApplication, backend.financeApplication, backend.worldAdvance);
  const loginResult = await api.inject({ method: "POST", url: "/auth/login",
    headers: { origin }, payload: { login, password } });
  expect(loginResult.statusCode).toBe(200);
  sessionCookie = loginResult.headers["set-cookie"]!.toString().split(";")[0]!;

  for (const worldModel of [1, 2]) {
    const created = await backend.savesApplication.create(accountId, randomUUID(), {
      clubId, catalogVersion: version, slotNumber: worldModel, managerName: "QA R4 vigência " + worldModel
    });
    const context = { accountId, saveId: created.save.id };
    savesByModel.set(worldModel, context);
    if (worldModel === 1) {
      await qa.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2", [accountId, context.saveId]);
    }
    for (let step = 0; step < 40; step++) {
      const result = await backend.worldInitializationWorker.runStep({ saveId: context.saveId });
      if (!result.claimed || result.terminal) break;
    }
    expect(await reader.getCareer(context)).toMatchObject({ worldModel, worldDate: "2027-01-01", state: "ready" });
  }
});

afterAll(async () => {
  try {
    if (qa && accountId) await qa.query("DELETE FROM accounts WHERE id=$1", [accountId]);
  } finally {
    await Promise.all([api?.close(), backend?.close(), runtime?.end(), qa?.end()]);
  }
});

function save(model: number): SaveContext {
  const context = savesByModel.get(model);
  if (!context) throw new Error("QA save was not prepared");
  return context;
}

async function januarySalary(context: SaveContext, selectedClub = clubId) {
  const career = await reader.getCareer(context);
  if (!career) throw new Error("QA career unavailable");
  const contracts = await reader.readProjectionContracts(context, career, selectedClub, "2027-02-28");
  return generateRecurringInputs(contracts, "2027-01", "due", nodePayloadHasher)
    .find(item => item.beneficiaryId === playerId);
}

async function setRelease(model: number, context: SaveContext, effectiveOn: string) {
  if (!qa) throw new Error("QA pool unavailable");
  const client = await qa.connect();
  const identity = [context.accountId, context.saveId, playerId];
  try {
    await client.query("BEGIN");
    await client.query("UPDATE saves SET world_date='2027-01-20' WHERE account_id=$1 AND id=$2", identity.slice(0, 2));
    await client.query(
      "UPDATE save_worlds SET world_date='2027-01-20' WHERE account_id=$1 AND save_id=$2", identity.slice(0, 2)
    );
    if (model === 1) {
      await client.query(
        "UPDATE save_world_players SET club_id=NULL WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", identity
      );
      await client.query(
        "DELETE FROM save_world_player_contracts WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3", identity
      );
    } else {
      await client.query(`
        INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
        VALUES($1,$2,$3,true,NULL)
        ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET club_override_present=true,club_id=NULL`, identity);
      await client.query(`
        INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state)
        VALUES($1,$2,$3,'released')
        ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state='released',club_id=NULL,
          years_remaining=NULL,monthly_salary_cents=NULL`, identity);
    }
    await client.query("DELETE FROM save_finance_salary_cuts WHERE account_id=$1 AND save_id=$2 AND subject_id=$3", identity);
    await client.query(`
      INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
      VALUES($1,$2,'player',$3,$4,'qa.r4.temporal','release')`, [...identity, effectiveOn]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

it.each([1, 2])("F03–F04: rejects a future release cut, retains acquired cents and respects civil dates in save model %i",
  async model => {
    const context = save(model);
    const untouched = save(model === 1 ? 2 : 1);
    const original = await januarySalary(untouched);
    expect(await januarySalary(context)).toMatchObject({ amountCents: "400000" });

    await setRelease(model, context, "2027-02-01");
    try {
      await expect(januarySalary(context)).rejects.toThrow("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
    } finally {
      // Run both valid controls on the baseline as well as the corrected code.
      await setRelease(model, context, "2027-01-16");
      expect(await januarySalary(context)).toMatchObject({ amountCents: "193548" });
      await setRelease(model, context, "2027-01-20");
      expect(await januarySalary(context)).toMatchObject({ amountCents: "245161" });
      expect(await januarySalary(untouched)).toEqual(original);
    }
  });


it.each([1, 2])("F04–F06: reports a known inconsistency on real HTTP in save model %i and recovers after a valid cut",
  async model => {
    const context = save(model);
    expect(api).toBeDefined();
    const url = `/saves/${context.saveId}/finance/clubs/${clubId}/overview?period=month&view=summary`;
    const read = () => api!.inject({ method: "GET", url, headers: { cookie: sessionCookie } });
    const payments = async () => (await qa!.query(`SELECT
      (SELECT count(*) FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS ledger,
      (SELECT count(*) FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
      (SELECT count(*) FROM events WHERE account_id=$1 AND save_id=$2) AS events`,
    [context.accountId, context.saveId])).rows;
    const before = await payments();
    await setRelease(model, context, "2027-02-01");
    try {
      const invalid = await read();
      expect(invalid.statusCode).toBe(409);
      expect(invalid.json()).toMatchObject({ error: "finance_contract_state_invalid" });
      expect(invalid.body).not.toContain(playerId);
    } finally {
      await setRelease(model, context, "2027-01-20");
      const repaired = await read();
      expect(repaired.statusCode).toBe(200);
      expect(repaired.json().finance).toMatchObject({ saveId: context.saveId, clubId });
      expect(await payments()).toEqual(before);
    }
  });

function failFirstSalaryCut(pool: Pool): Pool {
  return new Proxy(pool, {
    get(target, key) {
      if (key === "connect") {
        return async () => {
          const client = await target.connect();
          return new Proxy<PoolClient>(client, {
            get(connection, member) {
              if (member === "query") {
                const query = connection.query.bind(connection);
                return (...args: unknown[]) => {
                  if (typeof args[0] === "string" && args[0].includes("INSERT INTO save_finance_salary_cuts")) {
                    throw new Error("QA_R4_FAULT_BEFORE_CUT");
                  }
                  return Reflect.apply(query, connection, args);
                };
              }
              const value = Reflect.get(connection, member, connection);
              return typeof value === "function" ? value.bind(connection) : value;
            }
          });
        };
      }
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}

it("F05: rollback após vínculo e contrato escritos, seguido de retry idempotente em PostgreSQL", async () => {
  const owner = save(2).accountId;
  const catalogVersion = (await reader.getCareer(save(2)))!.catalogVersion;
  const created = await backend!.savesApplication.create(owner, randomUUID(), {
    clubId, catalogVersion, slotNumber: 3, managerName: "QA R4 rollback de liberação"
  });
  const context = { accountId: owner, saveId: created.save.id };
  for (let step = 0; step < 40; step++) {
    const result = await backend!.worldInitializationWorker.runStep({ saveId: context.saveId });
    if (!result.claimed || result.terminal) break;
  }
  expect(await reader.getCareer(context)).toMatchObject({ worldDate: "2027-01-01", state: "ready" });
  const plan = { ...context, clubId, catalogVersion, effectiveOn: "2027-01-01", remaining: 1,
    selection: { releaseIds: [playerId] } };
  const counts = async () => (await qa!.query(`SELECT
    (SELECT count(*)::int FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2) AS clubs,
    (SELECT count(*)::int FROM save_world_player_contract_overrides WHERE account_id=$1 AND save_id=$2) AS contracts,
    (SELECT count(*)::int FROM save_finance_salary_cuts WHERE account_id=$1 AND save_id=$2) AS cuts,
    (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations`,
  [context.accountId, context.saveId])).rows[0];
  const before = { clubs: 0, contracts: 0, cuts: 0, obligations: 0 };
  expect(await counts()).toEqual(before);
  await expect(releaseFixturePlayers(failFirstSalaryCut(qa!), plan)).rejects.toThrow("QA_R4_FAULT_BEFORE_CUT");
  expect(await counts()).toEqual(before);
  expect(await januarySalary(context)).toMatchObject({ amountCents: "400000" });
  expect(await releaseFixturePlayers(qa!, plan)).toBe(1);
  const after = { clubs: 1, contracts: 1, cuts: 1, obligations: 0 };
  expect(await counts()).toEqual(after);
  expect(await januarySalary(context)).toBeUndefined();
  expect(await releaseFixturePlayers(qa!, plan)).toBe(0);
  expect(await counts()).toEqual(after);
});

async function setTransfer(model: number, context: SaveContext, startsOn: string, endsOn: string) {
  if (!qa) throw new Error("QA pool unavailable");
  const client = await qa.connect();
  const identity = [context.accountId, context.saveId, playerId];
  const destination = "fixture-club-eastfield";
  try {
    await client.query("BEGIN");
    await client.query("UPDATE saves SET world_date='2027-01-20' WHERE account_id=$1 AND id=$2", identity.slice(0, 2));
    await client.query(
      "UPDATE save_worlds SET world_date='2027-01-20' WHERE account_id=$1 AND save_id=$2", identity.slice(0, 2)
    );
    await client.query("DELETE FROM save_finance_salary_cuts WHERE account_id=$1 AND save_id=$2 AND subject_id=$3", identity);
    if (model === 1) {
      await client.query(
        "UPDATE save_world_players SET club_id=$4 WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3",
        [...identity, destination]
      );
      await client.query(`
        INSERT INTO save_world_player_contracts(
          account_id,save_id,occurrence_id,club_id,years_remaining,monthly_salary_cents,assignment_kind
        ) VALUES($1,$2,$3,$4,1,200000,'other-club-draw')
        ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET club_id=EXCLUDED.club_id,
          years_remaining=1,monthly_salary_cents=200000,assignment_kind='other-club-draw'`,
      [...identity, destination]);
    } else {
      await client.query(`
        INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
        VALUES($1,$2,$3,true,$4)
        ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET club_override_present=true,club_id=EXCLUDED.club_id`,
      [...identity, destination]);
      await client.query(`
        INSERT INTO save_world_player_contract_overrides(
          account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents
        ) VALUES($1,$2,$3,'active',$4,1,200000)
        ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state='active',club_id=EXCLUDED.club_id,
          years_remaining=1,monthly_salary_cents=200000`, [...identity, destination]);
    }
    await client.query(`
      INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,
        starts_on,ends_on,monthly_salary_cents,source_type,source_id)
      VALUES($1,$2,'qa-r4-transfer','player',$3,'Morgan Keeper',$4,$5,$6,200000,'qa.r4.temporal','transfer')
      ON CONFLICT(account_id,save_id,term_id) DO UPDATE SET starts_on=EXCLUDED.starts_on,ends_on=EXCLUDED.ends_on`,
    [...identity, destination, startsOn, endsOn]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

it.each([1, 2])("F03: competência histórica segue devida após expiração, mas transferência apenas futura falha no formato %i",
  async model => {
    const context = save(model);
    await setTransfer(model, context, "2027-02-01", "2027-04-01");
    try {
      await expect(januarySalary(context)).rejects.toThrow("FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE");
    } finally {
      // Em 20/01, o vínculo em B já acabou. Isso não apaga salário adquirido em A ou B.
      await setTransfer(model, context, "2027-01-10", "2027-01-20");
      expect(await januarySalary(context)).toMatchObject({ amountCents: "116129" });
      expect(await januarySalary(context, "fixture-club-eastfield")).toMatchObject({ amountCents: "64516" });
    }
  });
