import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it
} from "vitest";
import type { Pool } from "pg";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import {
  IdempotencyConflictError,
  SaveNotFoundError,
  SaveRevisionConflictError
} from "../../src/modules/save-context/application/errors.js";
import {
  createSaveContextApplication,
  type SaveContextApplication
} from "../../src/modules/save-context/application/index.js";
import type { SaveTransaction } from "../../src/modules/save-context/application/ports.js";
import { runMigrations, verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { nodeIdGenerator, nodePayloadHasher } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import type { JsonValue, SaveContext } from "../../src/modules/save-context/domain/model.js";

const migrationDirectory = resolve(process.cwd(), "backend/migrations");
const fixtureAccounts: string[] = [];
let runtimePool: Pool;
let migratorPool: Pool;
let unitOfWork: PostgresUnitOfWork;
let application: SaveContextApplication;
let migrationVersions: string[] = [];

async function createAccount(): Promise<string> {
  const accountId = randomUUID();
  await migratorPool.query("INSERT INTO accounts (id) VALUES ($1)", [accountId]);
  fixtureAccounts.push(accountId);
  return accountId;
}

async function createSave(accountId: string): Promise<SaveContext> {
  const saveId = randomUUID();
  await migratorPool.query(
    "INSERT INTO saves (id, account_id) VALUES ($1, $2)",
    [saveId, accountId]
  );
  return { accountId, saveId };
}

async function createFixture(): Promise<SaveContext> {
  return createSave(await createAccount());
}

async function performRevisionCommand(
  transaction: SaveTransaction,
  context: SaveContext,
  commandId: string,
  expectedRevision: bigint,
  payload: JsonValue,
  correlationId = commandId
): Promise<JsonValue> {
  const revision = await transaction.saves.advanceRevision(context, expectedRevision);
  await transaction.events.append(context, {
    eventType: "test.persistence.revision-advanced",
    schemaVersion: 1,
    correlationId,
    aggregateRevision: revision,
    eventIndex: 0,
    effectiveGameDate: null,
    payload,
    causationId: commandId
  });
  return { revision: revision.toString() };
}

async function submitCommand(
  context: SaveContext,
  idempotencyKey: string,
  payload: JsonValue,
  expectedRevision = 0n,
  correlationId?: string
) {
  return application.executeIdempotentCommand(
    context,
    {
        idempotencyKey,
        commandType: "test.persistence.advance-revision",
        schemaVersion: 1,
        expectedRevision,
        payload
      },
      ({ transaction, commandId }) =>
        performRevisionCommand(
          transaction,
          context,
          commandId,
          expectedRevision,
          payload,
          correlationId
        )
  );
}

async function scopedCounts(context: SaveContext) {
  const result = await runtimePool.query<{
    revision: string;
    commands: string;
    events: string;
    outbox: string;
  }>(
    "SELECT s.revision::text AS revision, (SELECT count(*) FROM command_receipts c WHERE c.account_id = $1 AND c.save_id = $2)::text AS commands, (SELECT count(*) FROM events e WHERE e.account_id = $1 AND e.save_id = $2)::text AS events, (SELECT count(*) FROM event_outbox o WHERE o.account_id = $1 AND o.save_id = $2)::text AS outbox FROM saves s WHERE s.account_id = $1 AND s.id = $2",
    [context.accountId, context.saveId]
  );
  return result.rows[0];
}

async function waitFor<T>(
  promise: Promise<T>,
  milliseconds: number
): Promise<{ completed: true; value: T } | { completed: false }> {
  let timeout: ReturnType<typeof setTimeout>;
  const timedOut = new Promise<{ completed: false }>((resolveTimeout) => {
    timeout = setTimeout(() => resolveTimeout({ completed: false }), milliseconds);
  });
  const completed = promise.then((value) => ({ completed: true as const, value }));
  const result = await Promise.race([completed, timedOut]);
  clearTimeout(timeout!);
  return result;
}

beforeAll(async () => {
  const settings = readTestDatabaseSettings();
  runtimePool = createPostgresPool(settings.runtimeUrl, 10);
  migratorPool = createPostgresPool(settings.migratorUrl, 3);
  await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
  await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
  const migrationResult = await runMigrations(
    migratorPool,
    "test",
    migrationDirectory
  );
  await verifyDatabaseIdentity(runtimePool, "test", "futebas_app");
  migrationVersions = migrationResult.versions;
  unitOfWork = new PostgresUnitOfWork(runtimePool);
  application = createSaveContextApplication(unitOfWork, {
    ids: nodeIdGenerator,
    payloadHasher: nodePayloadHasher
  });
}, 30_000);

afterEach(async () => {
  if (fixtureAccounts.length > 0) {
    await verifyDatabaseIdentity(migratorPool, "test", "futebas_migrator");
    await migratorPool.query(
      "DELETE FROM accounts WHERE id = ANY($1::uuid[])",
      [fixtureAccounts.splice(0)]
    );
  }
});

afterAll(async () => {
  await Promise.all([runtimePool?.end(), migratorPool?.end()]);
});

describe("infraestrutura PostgreSQL da TASK-004", () => {
  it("aplica e registra migrations versionadas no banco exclusivo de teste", async () => {
    expect(migrationVersions).toContain("0001_persistence_core");
    const result = await migratorPool.query<{
      version: string;
      checksum: string;
    }>(
      "SELECT version, checksum FROM schema_migrations WHERE version = $1",
      ["0001_persistence_core"]
    );
    expect(result.rows[0]?.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it("confirma recibo, revisão, evento e outbox na mesma transação", async () => {
    const context = await createFixture();
    const correlationId = randomUUID();
    const result = await submitCommand(
      context,
      "commit-once",
      { amount: 7 },
      0n,
      correlationId
    );

    expect(result.replayed).toBe(false);
    expect(result.result).toEqual({ revision: "1" });
    expect(await scopedCounts(context)).toMatchObject({
      revision: "1",
      commands: "1",
      events: "1",
      outbox: "1"
    });
    await expect(
      unitOfWork.execute((transaction) => transaction.events.list(context))
    ).resolves.toMatchObject([
      { correlationId, causationId: result.commandId }
    ]);
  });

  it("faz rollback de revisão, recibo, evento e outbox juntos", async () => {
    const context = await createFixture();
    await expect(
      application.executeIdempotentCommand(
        context,
        {
            idempotencyKey: "rollback-all",
            commandType: "test.persistence.rollback",
            schemaVersion: 1,
            expectedRevision: 0n,
            payload: { fail: true }
          },
          async ({ transaction: commandTransaction, commandId }) => {
            await performRevisionCommand(
              commandTransaction,
              context,
              commandId,
              0n,
              { fail: true }
            );
            throw new Error("Falha deliberada do teste de rollback.");
          }
      )
    ).rejects.toThrow("Falha deliberada do teste de rollback.");

    expect(await scopedCounts(context)).toMatchObject({
      revision: "0",
      commands: "0",
      events: "0",
      outbox: "0"
    });
    await expect(
      unitOfWork.execute((transaction) => transaction.saves.find(context))
    ).resolves.toMatchObject({ revision: 0n });
  });

  it("nega leitura e escrita quando o save pertence a outra conta", async () => {
    const ownedContext = await createFixture();
    const otherAccount = await createAccount();
    const foreignContext = {
      accountId: otherAccount,
      saveId: ownedContext.saveId
    };

    await expect(
      unitOfWork.execute((transaction) => transaction.saves.find(foreignContext))
    ).resolves.toBeNull();
    await expect(
      unitOfWork.execute((transaction) =>
        transaction.saves.advanceRevision(foreignContext, 0n)
      )
    ).rejects.toBeInstanceOf(SaveNotFoundError);
    await expect(
      unitOfWork.execute((transaction) => transaction.events.list(foreignContext))
    ).rejects.toBeInstanceOf(SaveNotFoundError);
    expect(await scopedCounts(ownedContext)).toMatchObject({
      revision: "0",
      commands: "0"
    });
  });

  it("isola dois saves da mesma conta em leituras e escritas", async () => {
    const accountId = await createAccount();
    const firstSave = await createSave(accountId);
    const secondSave = await createSave(accountId);
    await submitCommand(firstSave, "only-first-save", { target: "first" });

    await expect(
      unitOfWork.execute((transaction) => transaction.saves.find(secondSave))
    ).resolves.toMatchObject({ revision: 0n });
    await expect(
      unitOfWork.execute((transaction) => transaction.events.list(secondSave))
    ).resolves.toEqual([]);
    expect(await scopedCounts(firstSave)).toMatchObject({
      revision: "1",
      events: "1"
    });
    expect(await scopedCounts(secondSave)).toMatchObject({
      revision: "0",
      events: "0"
    });
  });

  it("rejeita revisão obsoleta sem sobrescrever a mutação concorrente", async () => {
    const context = await createFixture();
    const outcomes = await Promise.allSettled([
      submitCommand(context, "concurrent-left", { side: "left" }),
      submitCommand(context, "concurrent-right", { side: "right" })
    ]);
    const fulfilled = outcomes.filter(
      (outcome) => outcome.status === "fulfilled"
    );
    const rejected = outcomes.filter(
      (outcome): outcome is PromiseRejectedResult =>
        outcome.status === "rejected"
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(SaveRevisionConflictError);
    expect(await scopedCounts(context)).toMatchObject({
      revision: "1",
      commands: "1",
      events: "1",
      outbox: "1"
    });
  });

  it("permite progresso concorrente em saves diferentes sem lock global", async () => {
    const accountId = await createAccount();
    const heldContext = await createSave(accountId);
    const independentContext = await createSave(accountId);
    let signalLocked!: () => void;
    let releaseHeld!: () => void;
    const lockAcquired = new Promise<void>((resolveLocked) => {
      signalLocked = resolveLocked;
    });
    const holdTransaction = new Promise<void>((resolveHeld) => {
      releaseHeld = resolveHeld;
    });
    const held = unitOfWork.execute(async (transaction) => {
      const revision = await transaction.saves.advanceRevision(heldContext, 0n);
      signalLocked();
      await holdTransaction;
      return revision;
    });

    await lockAcquired;
    const independent = unitOfWork.execute((transaction) =>
      transaction.saves.advanceRevision(independentContext, 0n)
    );
    const outcome = await waitFor(independent, 2_000);
    releaseHeld();
    await held;
    const independentRevision = await independent;

    expect(outcome.completed).toBe(true);
    expect(independentRevision).toBe(1n);
    if (outcome.completed) {
      expect(outcome.value).toBe(independentRevision);
    }
  });

  it("recupera o resultado confirmado sem repetir efeitos", async () => {
    const context = await createFixture();
    let executions = 0;
    const perform = (transaction: SaveTransaction, commandId: string) =>
      performRevisionCommand(transaction, context, commandId, 0n, {
        details: { second: 2, first: 1 }
      });
    const first = await application.executeIdempotentCommand(
      context,
      {
          idempotencyKey: "lost-response",
          commandType: "test.persistence.replay",
          schemaVersion: 1,
          expectedRevision: 0n,
          payload: { second: 2, first: 1 }
        },
        async ({ transaction: commandTransaction, commandId }) => {
          executions += 1;
          return perform(commandTransaction, commandId);
        }
    );
    const retry = await application.executeIdempotentCommand(
      context,
      {
          idempotencyKey: "lost-response",
          commandType: "test.persistence.replay",
          schemaVersion: 1,
          expectedRevision: 0n,
          payload: { first: 1, second: 2 }
        },
        async ({ transaction: commandTransaction, commandId }) => {
          executions += 1;
          return perform(commandTransaction, commandId);
        }
    );

    expect(first.result).toEqual({ revision: "1" });
    expect(retry).toMatchObject({
      commandId: first.commandId,
      result: first.result,
      replayed: true
    });
    expect(executions).toBe(1);
    expect(await scopedCounts(context)).toMatchObject({
      revision: "1",
      commands: "1",
      events: "1",
      outbox: "1"
    });
  });

  it("serializa tentativas concorrentes com a mesma chave idempotente", async () => {
    const context = await createFixture();
    let executions = 0;
    let signalPerforming!: () => void;
    let releasePerform!: () => void;
    const performing = new Promise<void>((resolvePerforming) => {
      signalPerforming = resolvePerforming;
    });
    const release = new Promise<void>((resolveRelease) => {
      releasePerform = resolveRelease;
    });
    const invoke = () =>
      application.executeIdempotentCommand(
        context,
        {
            idempotencyKey: "same-time",
            commandType: "test.persistence.concurrent-replay",
            schemaVersion: 1,
            expectedRevision: 0n,
            payload: { operation: "once" }
          },
          async ({ transaction: commandTransaction, commandId }) => {
            executions += 1;
            signalPerforming();
            await release;
            return performRevisionCommand(
              commandTransaction,
              context,
              commandId,
              0n,
              { operation: "once" }
            );
          }
      );
    const first = invoke();
    await performing;
    const second = invoke();
    releasePerform();
    const outcomes = await Promise.all([first, second]);

    expect(outcomes.filter((outcome) => outcome.replayed)).toHaveLength(1);
    expect(executions).toBe(1);
    expect(await scopedCounts(context)).toMatchObject({
      revision: "1",
      commands: "1",
      events: "1",
      outbox: "1"
    });
  });

  it("rejeita a mesma chave com conteúdo incompatível", async () => {
    const context = await createFixture();
    await submitCommand(context, "reused-key", { amount: 5 });

    await expect(
      submitCommand(context, "reused-key", { amount: 6 })
    ).rejects.toBeInstanceOf(IdempotencyConflictError);
    expect(await scopedCounts(context)).toMatchObject({
      revision: "1",
      commands: "1",
      events: "1",
      outbox: "1"
    });
  });
});
