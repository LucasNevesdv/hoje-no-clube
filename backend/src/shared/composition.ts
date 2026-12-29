import { worldAdvanceNotifications } from "../modules/world-time/infrastructure/postgres/world-advance-notifications.js";
import { createSaveContextApplication } from "../modules/save-context/application/index.js";
import { createSaveLifecycleApplication } from "../modules/save-context/application/use-cases/manage-saves.js";
import { createAuthApplication } from "../modules/auth/application/index.js";
import { createPostgresPool } from "../modules/save-context/infrastructure/postgres/database-pool.js";
import { PostgresAuthStore } from "../modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../modules/auth/infrastructure/node-auth-crypto.js";
import {
  nodeIdGenerator,
  nodeIdempotentSaveIdGenerator,
  nodePayloadHasher,
  nodeInitializationSeedGenerator
} from "../modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { PostgresUnitOfWork } from "../modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { readRuntimeDatabaseUrl, type DatabaseTarget } from "./config/database-config.js";
import { PostgresWorldInitializationStore } from "../modules/world-initialization/infrastructure/postgres/postgres-world-initialization-store.js";
import { RunWorldInitializationStep } from "../modules/world-initialization/application/run-world-initialization-step.js";
import { verifyDatabaseIdentity } from "../modules/save-context/infrastructure/postgres/migration-runner.js";
import { QueryCatalog } from "../modules/catalog/application/index.js";
import { PostgresCatalogStore } from "../modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { PostgresWorldStateReader } from "../modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import {PostgresTransaction} from "../modules/save-context/infrastructure/postgres/postgres-transaction.js";
import {PostgresTacticsStore} from "../modules/tactics/infrastructure/postgres-tactics-store.js";
import {createTacticsApplication} from "../modules/tactics/application/manage-tactics.js";
import {createFinanceApplication} from "../modules/finance/application/index.js";
import {PostgresFinanceStore} from "../modules/finance/infrastructure/postgres/postgres-finance-store.js";
import { PostgresDailyFinanceProcessor } from "../modules/finance/infrastructure/postgres/postgres-daily-finance-processor.js";
import { PostgresAiPayrollPreparer } from "../modules/finance/infrastructure/postgres/postgres-ai-payroll-preparer.js";
import {createFinanceObligationWorker} from "../modules/finance/application/finance-obligations-application.js";
import {createFinanceRecurringWorker} from "../modules/finance/application/finance-recurring-worker.js";
import { WorldAdvance } from "../modules/world-time/application/world-advance.js";
import { PostgresWorldAdvanceJobQueue } from "../modules/world-time/infrastructure/postgres/postgres-world-time-store.js";
import { createCompetitionCalendarScheduler } from "../workers/scheduler/competition-calendar.js";
import { PostgresSportsReader } from "../modules/competition-catalog/infrastructure/postgres/postgres-sports-reader.js";
import { PostgresCalendarStore } from "../modules/competition-catalog/infrastructure/postgres/postgres-calendar-store.js";
import type { CalendarPublicationPort } from "../modules/competition-catalog/application/competition-calendar.js";

export function createWorkerSchedulingServices(store?: CalendarPublicationPort) {
  return { competitionCalendarScheduler: createCompetitionCalendarScheduler(store) };
}

export function createBackendComposition(target: DatabaseTarget = "development") {
  const runtimeDatabaseUrl = readRuntimeDatabaseUrl(target);
  const c5DiagnosticsRequested = process.env.FUTEBAS_C5_DIAGNOSTICS === '1';
  const c5ConstraintDiagnosticsRequested = process.env.FUTEBAS_C5_CONSTRAINTS_DIAGNOSTICS === '1';
  if (c5ConstraintDiagnosticsRequested && !c5DiagnosticsRequested)
    throw new Error('FUTEBAS_C5_CONSTRAINTS_DIAGNOSTICS requires FUTEBAS_C5_DIAGNOSTICS=1.');
  if (c5DiagnosticsRequested || c5ConstraintDiagnosticsRequested) {
    const diagnosticTarget = new URL(runtimeDatabaseUrl);
    if (target !== 'development' || diagnosticTarget.hostname !== '127.0.0.1' ||
        diagnosticTarget.port !== '5433' || diagnosticTarget.pathname !== '/gestor_futebol_dev') {
      throw new Error('TASK-024 C5 diagnostics require isolated QA gestor_futebol_dev on 127.0.0.1:5433.');
    }
  }
  const pool = createPostgresPool(runtimeDatabaseUrl);
  const unitOfWork = new PostgresUnitOfWork(pool);
  const application = createSaveContextApplication(unitOfWork, {
    ids: nodeIdGenerator,
    payloadHasher: nodePayloadHasher
  });
  const savesApplication = createSaveLifecycleApplication(unitOfWork, {
    ids: nodeIdGenerator,
    saveIds: nodeIdempotentSaveIdGenerator,
    payloadHasher: nodePayloadHasher,
    initializationSeeds: nodeInitializationSeedGenerator
  });
  const worldInitializationStore = new PostgresWorldInitializationStore(pool, {
    async ready(context, revision, worldDate, inTransaction) {
      await savesApplication.markReady(context, `world-init-ready:${context.saveId}`, revision, worldDate, inTransaction);
    },
    async failed(context, revision, failureCode, inTransaction) {
      await savesApplication.markFailed(context, `world-init-failed:${context.saveId}:${failureCode}`, revision, failureCode, inTransaction);
    }
  });
  const worldInitializationWorker = new RunWorldInitializationStep(worldInitializationStore);
  const authApplication = createAuthApplication(
    new PostgresAuthStore(pool),
    nodePasswordHasher,
    createNodeAuthCrypto(runtimeDatabaseUrl),
    {
      sessionTtlSeconds: 12 * 60 * 60,
      loginWindowSeconds: 15 * 60,
      loginMaxFailures: 8
    }
  );
  const catalogApplication = new QueryCatalog(new PostgresCatalogStore(pool));
  const worldStateReader = new PostgresWorldStateReader(pool,pool);
  const tacticsUnit=new PostgresUnitOfWork(pool,client=>Object.assign(new PostgresTransaction(client),{
    tactics:new PostgresTacticsStore(client),world:new PostgresWorldStateReader(client)
  }));
  const tacticsApplication=createTacticsApplication(tacticsUnit,nodeIdGenerator,nodePayloadHasher);
  const financeUnit=new PostgresUnitOfWork(pool,client=>Object.assign(new PostgresTransaction(client),{
    finance:new PostgresFinanceStore(client)
  }));
  const financeApplication=createFinanceApplication(financeUnit,{ids:nodeIdGenerator,payloadHasher:nodePayloadHasher});
  const financeWorkerUnit=new PostgresUnitOfWork(pool,client=>Object.assign(new PostgresTransaction(client),{
    finance:new PostgresFinanceStore(client)
  }),32,target==='test' && process.env.FUTEBAS_QA_AUTO_EXPLAIN==='1');
  const financeWorkerApplication=createFinanceApplication(financeWorkerUnit,{ids:nodeIdGenerator,payloadHasher:nodePayloadHasher});
  const financeRecurringWorker=createFinanceRecurringWorker(financeWorkerUnit,{ids:nodeIdGenerator,payloadHasher:nodePayloadHasher});
  const financeObligationWorker=createFinanceObligationWorker(financeWorkerApplication,nodePayloadHasher,
    (saveId,effectiveDate)=>financeRecurringWorker.isReadyForDue(saveId,effectiveDate));
  const aiPayrollPreparer=new PostgresAiPayrollPreparer(pool,nodeIdGenerator,nodePayloadHasher);
  const worldWorkerUnit=new PostgresUnitOfWork(pool,client=>Object.assign(new PostgresTransaction(client),{
    finance:new PostgresFinanceStore(client)
  }),32,
    target==='test' && process.env.FUTEBAS_QA_AUTO_EXPLAIN==='1');
  const dailyDiagnostics = target==='test' || process.env.FUTEBAS_C5_DIAGNOSTICS==='1';
  const dailyConstraintDiagnostics = target === 'development' && dailyDiagnostics &&
    process.env.FUTEBAS_C5_CONSTRAINTS_DIAGNOSTICS === '1';
  const worldAdvance = new WorldAdvance(new PostgresWorldAdvanceJobQueue(pool), worldWorkerUnit, nodeIdGenerator, nodePayloadHasher,
    financeRecurringWorker, financeObligationWorker,
    new PostgresDailyFinanceProcessor(nodeIdGenerator,nodePayloadHasher,dailyDiagnostics,dailyConstraintDiagnostics,
      dailyDiagnostics), dailyDiagnostics);
  return {
    application,
    ...createWorkerSchedulingServices(new PostgresCalendarStore(pool)),
    savesApplication,
    worldInitializationWorker,
    catalogApplication,
    worldStateReader,
    sportsReader: new PostgresSportsReader(pool),
    tacticsApplication,
    financeApplication,
    financeRecurringWorker,
    financeObligationWorker,
    aiPayrollPreparer,
    worldAdvance,
    worldAdvanceNotifications: (wake: () => void) => worldAdvanceNotifications(runtimeDatabaseUrl, wake),
    authApplication,
    verifyRuntimeDatabase: () => verifyDatabaseIdentity(pool, target, "futebas_app"),
    close: () => pool.end()
  };
}
