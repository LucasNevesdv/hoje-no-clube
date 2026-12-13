import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createAuthApplication } from "../../src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../../src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../src/modules/auth/infrastructure/node-auth-crypto.js";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { createFinanceApplication } from "../../src/modules/finance/application/index.js";
import { FinanceOriginConflictError } from "../../src/modules/finance/domain/ledger.js";
import { PostgresFinanceStore } from "../../src/modules/finance/infrastructure/postgres/postgres-finance-store.js";
import { createSaveLifecycleApplication } from "../../src/modules/save-context/application/use-cases/manage-saves.js";
import { SaveRevisionConflictError } from "../../src/modules/save-context/application/errors.js";
import { PostgresSaveRecovery } from "../../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { nodeIdGenerator, nodeIdempotentSaveIdGenerator, nodePayloadHasher, nodeInitializationSeedGenerator } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresTransaction } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { parseApiConfig } from "../../src/presentation/http/api-config.js";
import { buildServer } from "../../src/presentation/http/server.js";
import { alignmentDefinition } from "../fixtures/catalog/alignment-definition.js";

const migrationDirectory = resolve("backend/migrations");
const trustedOrigin = "http://127.0.0.1:5173";
const clubA = "alignment-0-0";
const clubB = "alignment-0-1";
const clubC = "alignment-0-2";
const children: ChildProcess[] = [];
let runtimePool: Pool;
let adminPool: Pool;
let accountId = "";
let otherAccountId = "";
let sourceSha256 = "";
let saves: ReturnType<typeof createSaveLifecycleApplication>;
let finance: ReturnType<typeof createFinanceApplication>;
let api: ReturnType<typeof buildServer>;
const saveIds: string[] = [];
let ownerLogin = "";
let ownerPassword = "";
let ownerCookie = "";
let otherLogin = "";
let otherPassword = "";
let otherCookie = "";

async function runWorker(saveId: string): Promise<void> {
  const child = spawn(process.execPath, ["--env-file-if-exists=.env", "--import", "tsx", "backend/src/workers/main.ts", "--target=test", `--save-id=${saveId}`, "--once"], {
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  children.push(child);
  let output = "";
  child.stdout?.on("data", (chunk) => output += String(chunk));
  child.stderr?.on("data", (chunk) => output += String(chunk));
  await new Promise<void>((resolvePromise, reject) => {
    child.once("error", reject);
    child.once("close", (code) => code === 0
      ? resolvePromise()
      : reject(new Error(`Worker ${saveId} encerrou com ${code}: ${output.slice(-1200)}`)));
  });
}

async function newCareer(slotNumber: number): Promise<string> {
  const created = await saves.create(accountId, `task020-create-${slotNumber}-${randomUUID()}`, {
    managerName: `Livro financeiro ${slotNumber}`,
    catalogVersion: sourceSha256,
    clubId: clubA,
    slotNumber
  });
  saveIds.push(created.save.id);
  await runWorker(created.save.id);
  return created.save.id;
}

async function careerRevision(saveId: string): Promise<bigint> {
  const view = await saves.get({ accountId, saveId });
  if (!view || view.status !== "ready") throw new Error(`Carreira ${saveId} não ficou pronta.`);
  return BigInt(view.revision);
}

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  runtimePool = createPostgresPool(settings.runtimeUrl, 10);
  adminPool = createPostgresPool(settings.migratorUrl, 5);
  await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
  await verifyDatabaseIdentity(adminPool, "test", "futebas_migrator");
  await runMigrations(adminPool, "test", migrationDirectory);

  const document = JSON.parse((await readFile("backend/tests/fixtures/catalog/catalog-alignment-v1.json")).toString("utf8")) as Record<string, unknown>;
  document._fixture = { ...(document._fixture as Record<string, unknown>), variant: `task020-${randomUUID()}` };
  const bytes = Buffer.from(JSON.stringify(document));
  sourceSha256 = createHash("sha256").update(bytes).digest("hex");
  const validation = await import("../../src/modules/catalog/domain/validate-catalog.js");
  const validated = validation.validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(adminPool, runtimePool, false)).execute({
    sourceSha256,
    sourceFile: "integration-test/task020-finance.json",
    sourceBytes: bytes.length,
    format: validated.document.formato
  }, validated.document, false);
  await new PostgresIdentityReconciliationStore(adminPool).initializeAssignments(sourceSha256);
  for (const [kind, year] of [["annual", 2027], ["crossed", 2026], ["crossed", 2027]] as const) {
    const definition = alignmentDefinition(kind, year);
    await adminPool.query(
      "INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition) VALUES($1,$2,$3,$4)",
      [sourceSha256, `fixture-division-${kind}`, definition.edition.seasonLabel, JSON.stringify(definition)]
    );
  }
  await new PostgresWorldBasePreparation(adminPool).prepare(sourceSha256);

  const creator = createAuthApplication(
    new PostgresAuthStore(adminPool), nodePasswordHasher, createNodeAuthCrypto(settings.runtimeUrl),
    { sessionTtlSeconds: 3600, loginWindowSeconds: 900, loginMaxFailures: 8 }
  );
  ownerLogin = `task020_${randomUUID().replaceAll("-", "")}`;
  ownerPassword = `${randomBytes(24).toString("base64url")}A7!`;
  await creator.createInitialAccount(ownerLogin, ownerPassword);
  const userResult = await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [ownerLogin.toLocaleLowerCase("en-US")]
  );
  accountId = userResult.rows[0]!.account_id;

  otherLogin = `task020_other_${randomUUID().replaceAll("-", "")}`;
  otherPassword = `${randomBytes(24).toString("base64url")}A7!`;
  await creator.createInitialAccount(otherLogin, otherPassword);
  const otherResult = await adminPool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [otherLogin.toLocaleLowerCase("en-US")]
  );
  otherAccountId = otherResult.rows[0]!.account_id;

  const saveUow = new PostgresUnitOfWork(runtimePool);
  saves = createSaveLifecycleApplication(saveUow, {
    ids: nodeIdGenerator,
    saveIds: nodeIdempotentSaveIdGenerator,
    payloadHasher: nodePayloadHasher,
    initializationSeeds: nodeInitializationSeedGenerator
  });
  const financeUow = new PostgresUnitOfWork(runtimePool, (client) => Object.assign(new PostgresTransaction(client), {
    finance: new PostgresFinanceStore(client)
  }));
  finance = createFinanceApplication(financeUow, { ids: nodeIdGenerator, payloadHasher: nodePayloadHasher });
  const authRuntime = createAuthApplication(
    new PostgresAuthStore(runtimePool), nodePasswordHasher, createNodeAuthCrypto(settings.runtimeUrl),
    { sessionTtlSeconds: 3600, loginWindowSeconds: 900, loginMaxFailures: 8 }
  );
  api = buildServer(
    parseApiConfig({ ...process.env, API_LOG_LEVEL: "silent", AUTH_ALLOWED_ORIGIN: trustedOrigin }),
    undefined, authRuntime, saves, undefined, undefined, undefined, finance
  );
  const ownerSession = await api.inject({ method: "POST", url: "/auth/login", headers: { origin: trustedOrigin }, payload: { login: ownerLogin, password: ownerPassword } });
  ownerCookie = ownerSession.headers["set-cookie"]?.toString().split(";", 1)[0] ?? "";
  const otherSession = await api.inject({ method: "POST", url: "/auth/login", headers: { origin: trustedOrigin }, payload: { login: otherLogin, password: otherPassword } });
  otherCookie = otherSession.headers["set-cookie"]?.toString().split(";", 1)[0] ?? "";
  if (!ownerCookie || !otherCookie) throw new Error("Sessões HTTP da integração financeira não foram criadas.");

  for (const slot of [1, 2, 3, 4, 5]) await newCareer(slot);
}, 90_000);

afterAll(async () => {
  for (const child of children) if (child.exitCode === null && !child.killed) child.kill();
  if (adminPool && accountId) {
    await adminPool.query("DELETE FROM save_recovery_copies WHERE source_account_id = ANY($1::uuid[])", [[accountId, otherAccountId]]);
    await adminPool.query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [[accountId, otherAccountId]]);
  }
  await api?.close();
  await Promise.all([runtimePool?.end(), adminPool?.end()]);
});

it("reconcilia modelo preparado e snapshot, conserva centavos, origem e isolamento por carreira", async () => {
  const [saveA, saveB, saveC, saveD, saveLegacy] = saveIds;
  if (!saveA || !saveB || !saveC || !saveD || !saveLegacy) throw new Error("Carreiras de teste incompletas.");

  await adminPool.query(
    `INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides)
     VALUES($1,$2,$3,$4::jsonb),($1,$2,$5,$6::jsonb),($1,$2,$7,$8::jsonb),($1,$9,$3,$10::jsonb),
           ($1,$11,$3,$12::jsonb),($1,$11,$5,$13::jsonb),($1,$14,$3,$15::jsonb),($1,$14,$5,$16::jsonb)`,
    [accountId, saveA, clubA, JSON.stringify({ balanceCents: "100000" }),
      clubB, JSON.stringify({ balanceCents: "20000" }), clubC, JSON.stringify({ balanceCents: "0" }),
      saveB, JSON.stringify({ balanceCents: "600000" }), saveC,
      JSON.stringify({ balanceCents: "100000" }), JSON.stringify({ balanceCents: "20000" }),
      saveD, JSON.stringify({ balanceCents: "100000" }), JSON.stringify({ balanceCents: "20000" })]
  );

  const contextA = { accountId, saveId: saveA };
  const initialA = await finance.reconcile(contextA, clubA);
  const initialB = await finance.reconcile(contextA, clubB);
  const initialZero = await finance.reconcile(contextA, clubC);
  expect(initialA).toMatchObject({ openingBalanceCents: "100000", balanceCents: "100000", openingPersisted: false, openingSource: "legacy_catalog_override" });
  expect(initialB).toMatchObject({ openingBalanceCents: "20000", balanceCents: "20000", openingPersisted: false });
  expect(initialZero).toMatchObject({ openingBalanceCents: "0", balanceCents: "0", openingPersisted: false });
  expect((await finance.reconcile({ accountId, saveId: saveB }, clubA))?.balanceCents).toBe("600000");

  const startRevision = await careerRevision(saveA);
  const transferInput = { fromClubId: clubA, toClubId: clubB, amountCents: "12535", gameDate: "2027-01-01", sourceType: "infrastructure-test", sourceId: "parcel-a" };
  const transfer = await finance.transfer(contextA, "task020-transfer-a", startRevision, transferInput);
  expect(transfer.result).toMatchObject({ type: "club_transfer", amountCents: "12535", duplicateOrigin: false, balances: { [clubA]: "87465", [clubB]: "32535" } });
  expect(BigInt(transfer.result.balances[clubA]!) + BigInt(transfer.result.balances[clubB]!)).toBe(120000n);
  const openingsAfterFirstTransfer = (await adminPool.query("SELECT count(*)::int AS count FROM save_finance_openings WHERE account_id=$1 AND save_id=$2", [accountId, saveA])).rows[0]?.count;
  expect(openingsAfterFirstTransfer).toBe(2);
  expect((await finance.reconcile({ accountId, saveId: saveB }, clubA))?.balanceCents).toBe("600000");
  const central = await saves.get(contextA);
  expect(central?.clubCashCents).toBe("87465");

  const httpSave = await api.inject({ method: "GET", url: `/saves/${saveA}`, headers: { cookie: ownerCookie } });
  expect(httpSave.statusCode).toBe(200);
  expect(httpSave.json().save.clubCashCents).toBe("87465");
  const httpLedger = await api.inject({ method: "GET", url: `/saves/${saveA}/finance/clubs/${clubA}`, headers: { cookie: ownerCookie } });
  expect(httpLedger.statusCode).toBe(200);
  expect(httpLedger.json().finance).toMatchObject({ openingBalanceCents: "100000", netCashMovementsCents: "-12535", balanceCents: "87465", reconciled: true });
  const denied = await api.inject({ method: "GET", url: `/saves/${saveA}/finance/clubs/${clubA}`, headers: { cookie: otherCookie } });
  expect(denied.statusCode).toBe(404);
  const sameKeyReplay = await finance.transfer(contextA, "task020-transfer-a", startRevision, transferInput);
  expect(sameKeyReplay.replayed).toBe(true);
  expect((await careerRevision(saveA)).toString()).toBe(transfer.result.revision);
  const repeatedOrigin = await finance.transfer(contextA, "task020-transfer-a-new-key", await careerRevision(saveA), transferInput);
  expect(repeatedOrigin.result.duplicateOrigin).toBe(true);
  await expect(finance.transfer(contextA, "task020-origin-conflict", await careerRevision(saveA), {
    ...transferInput, amountCents: "12536"
  })).rejects.toBeInstanceOf(FinanceOriginConflictError);
  expect(await adminPool.query("SELECT count(*)::int AS count FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND source_type=$3 AND source_id=$4", [accountId, saveA, "infrastructure-test", "parcel-a"]).then(r => r.rows[0]?.count)).toBe(1);

  const secondParcel = await finance.transfer(contextA, "task020-transfer-equal", await careerRevision(saveA), {
    ...transferInput, toClubId: clubC, sourceId: "parcel-b"
  });
  expect(secondParcel.result.balances[clubC]).toBe("12535");
  const reverseSecond = await finance.reverse(contextA, "task020-reverse-second", await careerRevision(saveA), secondParcel.result.transactionId);
  expect(reverseSecond.result.balances).toMatchObject({ [clubA]: "87465", [clubC]: "0" });
  const reverseFirst = await finance.reverse(contextA, "task020-reverse-first", await careerRevision(saveA), transfer.result.transactionId);
  expect(reverseFirst.result.balances).toMatchObject({ [clubA]: "100000", [clubB]: "20000" });
  const duplicateReversal = await finance.reverse(contextA, "task020-reverse-first-new-key", await careerRevision(saveA), transfer.result.transactionId);
  expect(duplicateReversal.result.duplicateOrigin).toBe(true);

  const revenueBefore = (await finance.reconcile(contextA, clubA))?.operationalRevenueCents;
  const financing = await finance.recordInfrastructureFinancing(contextA, "task020-financing", await careerRevision(saveA), {
    clubId: clubA, principalCents: "50000", gameDate: "2027-01-01", sourceType: "stadium-test", sourceId: "loan-1"
  });
  expect(financing.result.balances[clubA]).toBe("150000");
  const financed = await finance.reconcile(contextA, clubA);
  expect(financed).toMatchObject({ infrastructureDebtCents: "50000", operationalRevenueCents: revenueBefore, balanceCents: "150000", reconciled: true });
  const undoFinancing = await finance.reverse(contextA, "task020-reverse-financing", await careerRevision(saveA), financing.result.transactionId);
  expect(undoFinancing.result.balances[clubA]).toBe("100000");
  expect((await finance.reconcile(contextA, clubA))?.infrastructureDebtCents).toBe("0");

  const recovery = new PostgresSaveRecovery(adminPool);
  const copyName = `task020-finance-${saveA}`;
  const copyReport = await recovery.copy(saveA, copyName);
  expect(copyReport).toMatchObject({ usable: true, diagnostics: [] });
  const copy = await recovery.loadCopy(copyName);
  expect(copy.tables.save_finance_transactions).toHaveLength(6);
  expect(copy.tables.save_finance_entries).toHaveLength(12);
  expect(copy.tables.save_finance_openings?.length).toBeGreaterThanOrEqual(3);
  const ledgerPages = await Promise.all([1, 2, 3].map((page) => finance.reconcile(contextA, clubA, page, 2)));
  expect(ledgerPages.map((page) => page?.entries.length)).toEqual([2, 2, 2]);
  expect(ledgerPages.map((page) => page?.entriesTotal)).toEqual(["6", "6", "6"]);
  const allMovements = ledgerPages.flatMap((page) => page?.entries ?? []);
  expect(allMovements.find((movement) => movement.transactionId === transfer.result.transactionId)).toBeDefined();
  expect(allMovements.find((movement) => movement.originalTransactionId === transfer.result.transactionId)?.type).toBe("movement_reversal");
  const persistedEffects = await adminPool.query<{ transactions: string; events: string; outbox: string }>(
    `SELECT (SELECT count(*) FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2)::text transactions,
            (SELECT count(*) FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%')::text events,
            (SELECT count(*) FROM event_outbox o JOIN events e USING(account_id,save_id,event_id) WHERE o.account_id=$1 AND o.save_id=$2 AND e.event_type LIKE 'finance.%')::text outbox`,
    [accountId, saveA]
  );
  expect(persistedEffects.rows[0]).toEqual({ transactions: "6", events: "6", outbox: "6" });

  const revisionC = await careerRevision(saveC);
  const triggerSuffix = randomUUID().replaceAll("-", "");
  const triggerName = `task020_fail_leg_${triggerSuffix}`;
  const functionName = `${triggerName}_fn`;
  await adminPool.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.account_id='${accountId}'::uuid AND NEW.save_id='${saveC}'::uuid AND NEW.entry_number=2 THEN RAISE EXCEPTION 'TASK020_INJECTED_SECOND_LEG_FAILURE'; END IF; RETURN NEW; END $$`);
  await adminPool.query(`CREATE TRIGGER ${triggerName} BEFORE INSERT ON save_finance_entries FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);
  try {
    await expect(finance.transfer({ accountId, saveId: saveC }, "task020-rollback-retry", revisionC, {
      fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "test-failure", sourceId: "retry-after-failure"
    })).rejects.toThrow("TASK020_INJECTED_SECOND_LEG_FAILURE");
  } finally {
    await adminPool.query(`DROP TRIGGER ${triggerName} ON save_finance_entries`);
    await adminPool.query(`DROP FUNCTION ${functionName}()`);
  }
  const rolledBack = await adminPool.query<{ openings: string; transactions: string; entries: string; receipts: string; financeEvents: string; revision: string }>(
    `SELECT (SELECT count(*) FROM save_finance_openings WHERE account_id=$1 AND save_id=$2)::text openings,
            (SELECT count(*) FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2)::text transactions,
            (SELECT count(*) FROM save_finance_entries WHERE account_id=$1 AND save_id=$2)::text entries,
            (SELECT count(*) FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND idempotency_key='task020-rollback-retry')::text receipts,
            (SELECT count(*) FROM events WHERE account_id=$1 AND save_id=$2 AND event_type LIKE 'finance.%')::text "financeEvents",
            (SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2) revision`,
    [accountId, saveC]
  );
  expect(rolledBack.rows[0]).toMatchObject({ openings: "0", transactions: "0", entries: "0", receipts: "0", financeEvents: "0", revision: revisionC.toString() });
  const retryAfterRollback = await finance.transfer({ accountId, saveId: saveC }, "task020-rollback-retry", revisionC, {
    fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "test-failure", sourceId: "retry-after-failure"
  });
  expect(retryAfterRollback.result.duplicateOrigin).toBe(false);

  const revisionD = await careerRevision(saveD);
  const sameOrigin = () => finance.transfer({ accountId, saveId: saveD }, `task020-concurrent-${randomUUID()}`, revisionD, {
    fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "concurrent-test", sourceId: "same-origin"
  });
  const sameOriginResults = await Promise.allSettled([sameOrigin(), sameOrigin()]);
  expect(sameOriginResults.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(sameOriginResults.filter(result => result.status === "rejected" && result.reason instanceof SaveRevisionConflictError)).toHaveLength(1);
  expect((await adminPool.query("SELECT count(*)::int AS count FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2 AND source_type='concurrent-test' AND source_id='same-origin'", [accountId, saveD])).rows[0]?.count).toBe(1);
  const revisionAfterSameOrigin = await careerRevision(saveD);
  const competing = await Promise.allSettled(["distinct-a", "distinct-b"].map(sourceId => finance.transfer(
    { accountId, saveId: saveD }, `task020-compete-${sourceId}`, revisionAfterSameOrigin,
    { fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "competing-test", sourceId }
  )));
  expect(competing.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(competing.filter(result => result.status === "rejected" && result.reason instanceof SaveRevisionConflictError)).toHaveLength(1);

  const legacyContext = { accountId, saveId: saveLegacy };
  await adminPool.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2", [accountId, saveLegacy]);
  await adminPool.query("UPDATE save_worlds SET storage_model='snapshot_v1',world_base_version=NULL WHERE account_id=$1 AND save_id=$2", [accountId, saveLegacy]);
  await adminPool.query(
    `INSERT INTO save_world_clubs(account_id,save_id,club_id,source_sha256,balance_cents)
     SELECT $1,$2,c.club_id,c.source_sha256,c.balance_cents
       FROM catalog_world_club_base c
      WHERE c.source_sha256=$3 AND c.projection_version=(SELECT world_base_version FROM saves WHERE id=$2)
     ON CONFLICT(account_id,save_id,club_id) DO NOTHING`,
    [accountId, saveLegacy, sourceSha256]
  );
  await adminPool.query("UPDATE save_world_clubs SET balance_cents=CASE club_id WHEN $3 THEN 100000 WHEN $4 THEN 20000 ELSE balance_cents END WHERE account_id=$1 AND save_id=$2", [accountId, saveLegacy, clubA, clubB]);
  const legacyOpening = await finance.reconcile(legacyContext, clubA);
  expect(legacyOpening).toMatchObject({ openingBalanceCents: "100000", balanceCents: "100000", openingPersisted: false, openingSource: "snapshot_v1" });
  const legacyTransfer = await finance.transfer(legacyContext, "task020-legacy-transfer", await careerRevision(saveLegacy), {
    fromClubId: clubA, toClubId: clubB, amountCents: "12535", gameDate: "2027-01-01", sourceType: "legacy-proof", sourceId: "legacy-pair"
  });
  expect(legacyTransfer.result.balances).toMatchObject({ [clubA]: "87465", [clubB]: "32535" });
  expect((await finance.reconcile(legacyContext, clubA))?.reconciled).toBe(true);
  const legacyReversal = await finance.reverse(legacyContext, "task020-legacy-reverse", await careerRevision(saveLegacy), legacyTransfer.result.transactionId);
  expect(legacyReversal.result.balances).toMatchObject({ [clubA]: "100000", [clubB]: "20000" });

  const otherRead = await finance.reconcile({ accountId: otherAccountId, saveId: saveA }, clubA);
  expect(otherRead).toBeNull();
  const otherCommand = await finance.transfer({ accountId: otherAccountId, saveId: saveA }, "task020-other-account", 0n, {
    fromClubId: clubA, toClubId: clubB, amountCents: "100", gameDate: "2027-01-01", sourceType: "other-account", sourceId: "denied"
  }).then(() => "unexpected success", error => error);
  expect(otherCommand).toBeInstanceOf(Error);

  const runtimeUpdate = await runtimePool.query("SELECT has_table_privilege(current_user,'save_finance_entries','UPDATE') AS can_update, has_table_privilege(current_user,'save_finance_entries','DELETE') AS can_delete");
  expect(runtimeUpdate.rows[0]).toEqual({ can_update: false, can_delete: false });
  await expect(runtimePool.query("UPDATE save_finance_entries SET amount_cents=1 WHERE false")).rejects.toMatchObject({ code: "42501" });
  await expect(runtimePool.query("DELETE FROM save_finance_entries WHERE false")).rejects.toMatchObject({ code: "42501" });

  await mkdir("docs/entregas/evidencias/TASK-020", { recursive: true });
  await writeFile("docs/entregas/evidencias/TASK-020/postgres-ledger.json", JSON.stringify({
    database: "gestor_futebol_test",
    catalog: "synthetic fixture, version pinned to each disposable career",
    preparedWorld: {
      initial: { clubA: initialA?.balanceCents, clubB: initialB?.balanceCents, zeroClub: initialZero?.balanceCents, untouchedClubReconciled: initialZero?.reconciled },
      transferCents: transfer.result.amountCents,
      afterTransfer: transfer.result.balances,
      summedCashCents: (BigInt(transfer.result.balances[clubA]!) + BigInt(transfer.result.balances[clubB]!)).toString(),
      sameKeyReplay: sameKeyReplay.replayed,
      sameEconomicOriginNewKey: repeatedOrigin.result.duplicateOrigin,
      incompatibleOriginRejected: true,
      equalValueParcelAndReversal: { secondParcel: secondParcel.result.balances, reversedParcel: reverseSecond.result.balances },
      transferReversal: reverseFirst.result.balances,
      duplicateReversal: duplicateReversal.result.duplicateOrigin,
      financing: { cashAfterReceipt: financing.result.balances[clubA], debtCents: financed?.infrastructureDebtCents, operationalRevenueCents: financed?.operationalRevenueCents, afterReversal: undoFinancing.result.balances[clubA] },
      openingsMaterializedAfterFirstTransfer: openingsAfterFirstTransfer,
      recovery: { usable: copyReport.usable, transactionRows: copy.tables.save_finance_transactions.length, entryRows: copy.tables.save_finance_entries.length },
      paginatedHistory: { total: ledgerPages[0]?.entriesTotal, pageLengths: ledgerPages.map((page) => page?.entries.length), originalAndReversalLinked: true },
      eventsAndOutbox: persistedEffects.rows[0]
    },
    rollback: { failedBetweenLegs: true, stateAfterFailure: rolledBack.rows[0], retrySucceeded: !retryAfterRollback.result.duplicateOrigin },
    concurrency: {
      sameOriginSuccessfulWriters: sameOriginResults.filter(result => result.status === "fulfilled").length,
      sameOriginRevisionConflicts: sameOriginResults.filter(result => result.status === "rejected" && result.reason instanceof SaveRevisionConflictError).length,
      distinctOperationSuccessfulWriters: competing.filter(result => result.status === "fulfilled").length,
      distinctOperationRevisionConflicts: competing.filter(result => result.status === "rejected" && result.reason instanceof SaveRevisionConflictError).length
    },
    snapshotWorld: { opening: legacyOpening?.balanceCents, afterTransfer: legacyTransfer.result.balances, afterReversal: legacyReversal.result.balances },
    http: { centralClubCashCents: httpSave.json().save.clubCashCents, reconciled: httpLedger.json().finance.reconciled, otherAccountStatus: denied.statusCode },
    runtimeLedgerPrivileges: runtimeUpdate.rows[0]
  }, null, 2) + "\n", "utf8");
}, 90_000);
