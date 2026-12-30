import { createBackendComposition } from "../shared/composition.js";
import type { DatabaseTarget } from "../shared/config/database-config.js";
import { flushProfile, profile } from "../shared/perf-profile.js";

interface WorkerArguments {
  target: DatabaseTarget;
  saveId?: string;
  maxSteps?: number;
  batchSize?: number;
  once: boolean;
}

function readArguments(args: string[]): WorkerArguments {
  const result: WorkerArguments = { target: "development", once: false };
  for (const arg of args) {
    if (arg === "--once") result.once = true;
    else if (arg === "--target=test") result.target = "test";
    else if (arg === "--target=development") result.target = "development";
    else if (arg.startsWith("--save-id=")) result.saveId = arg.slice("--save-id=".length);
    else if (arg.startsWith("--max-steps=")) result.maxSteps = Number(arg.slice("--max-steps=".length));
    else if (arg.startsWith("--batch-size=")) result.batchSize = Number(arg.slice("--batch-size=".length));
    else throw new Error("Argumento desconhecido para o worker.");
  }
  if (result.saveId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result.saveId)) {
    throw new Error("--save-id precisa ser um UUID.");
  }
  if (result.maxSteps !== undefined && (!Number.isSafeInteger(result.maxSteps) || result.maxSteps < 1)) {
    throw new Error("--max-steps precisa ser um inteiro positivo.");
  }
  if (result.batchSize !== undefined && (!Number.isSafeInteger(result.batchSize) || result.batchSize < 1 || result.batchSize > 5000)) throw new Error("--batch-size precisa estar entre 1 e 5000.");
  return result;
}

const options = readArguments(process.argv.slice(2));
if (process.env.FUTEBAS_PERF_PROFILE_FILE && options.target !== "test") throw new Error("Performance profile is restricted to test worker");
const c5TelemetryEnabled = options.target === "test" || process.env.FUTEBAS_C5_DIAGNOSTICS === "1";
const traceQueue = options.target === "test" && process.env.FUTEBAS_QA_TRACE_WORLD_QUEUE === "1";
const IDLE_POLL_INTERVAL_MS = 250;
async function profileC5Phase<T>(phase: "worker.initialization" | "worker.recurring" | "worker.due" | "worker.world", action: () => Promise<T>): Promise<T> {
  if (!c5TelemetryEnabled) return profile(phase, action);
  const startedAt = new Date().toISOString();
  const started = performance.now();
  const result = await profile(phase, action);
  if (traceQueue || (result && typeof result === 'object' && 'claimed' in result && result.claimed))
    console.info("FUTEBAS_C5_PHASE_END " + JSON.stringify({ phase, startedAt,
      endedAt: new Date().toISOString(), durationMs: performance.now() - started }));
  return result;
}
const composition = createBackendComposition(options.target);
let stopping = false;
let runningStep: Promise<boolean> | null = null;
let closing: Promise<void> | null = null;
let listener: ReturnType<typeof composition.worldAdvanceNotifications> | undefined;
let pollTimer: NodeJS.Timeout | undefined;

async function close(signal: string): Promise<void> {
  if (closing) return closing;
  stopping = true;
  if (pollTimer) clearTimeout(pollTimer);
  closing = (async () => {
    if (runningStep) await runningStep.catch(() => false);
    await listener?.close().catch(() => undefined);
    await composition.close();
    flushProfile();
    console.info(`Worker encerrado (${signal}).`);
  })();
  return closing;
}

process.once("SIGINT", () => { void close("SIGINT"); });
process.once("SIGTERM", () => { void close("SIGTERM"); });
process.on("message", (message: unknown) => {
  if (message && typeof message === "object" && "type" in message && message.type === "shutdown") {
    void close("supervisor");
  }
});

try {
  await composition.verifyRuntimeDatabase();
  console.info(`Worker pronto para ${options.target === "test" ? "gestor_futebol_test" : "gestor_futebol_dev"}.`);
  const run = async (): Promise<boolean> => {
    const step = await profileC5Phase("worker.initialization", () => composition.worldInitializationWorker.runStep({ saveId: options.saveId, batchSize: options.batchSize }));
    if (step.claimed && step.saveId) console.info(`Inicialização ${step.saveId}: etapa ${step.stage ?? "final"}${step.terminal ? ` (${step.terminal})` : ""}.`);
    let worldClaimed = false;
    try {
      const worldStep = await profileC5Phase("worker.world", () => composition.worldAdvance.runStep(options.saveId));
      worldClaimed = worldStep.claimed;
      if (worldStep.claimed && worldStep.jobId) console.info(`Calendário da carreira: ${worldStep.status ?? "em processamento"}.`);
    } catch (error) {
      console.error("Falha transitória no avanço do calendário; o job permanece retomável.", error instanceof Error ? error.message : "Falha desconhecida");
      if (options.once || options.maxSteps !== undefined) process.exitCode = 1;
    }
    let financeClaimed = false;
    try {
      const recurringStep = await profileC5Phase("worker.recurring", () => composition.financeRecurringWorker.runStep({ saveId: options.saveId }));
      for (const blocked of recurringStep.blocked ?? []) {
        console.error(`Carreira ${blocked.saveId}: geração financeira recorrente bloqueada (${blocked.reason}).`);
      }
      financeClaimed = recurringStep.claimed;
      if (recurringStep.claimed && recurringStep.saveId) {
        console.info(`Receitas e folha da carreira ${recurringStep.saveId}: ${recurringStep.obligations ?? 0} obrigações geradas.`);
      } else {
        const financeStep = await profileC5Phase("worker.due", () => composition.financeObligationWorker.runStep({ saveId: options.saveId }));
        financeClaimed = financeStep.claimed;
        if (financeStep.claimed && financeStep.saveId) console.info(`Obrigações da carreira ${financeStep.saveId} verificadas na data mundial.`);
      }
    } catch (error) {
      console.error("Falha transitória no processamento de obrigações; a inicialização do mundo continuará retomável.",
        error instanceof Error ? `${error.name}: ${error.message}` : "Falha desconhecida");
      if (options.once || options.maxSteps !== undefined) process.exitCode = 1;
    }
    let preparationClaimed = false;
    if (process.env.FUTEBAS_AI_PREPARE_BACKGROUND === '1' && !options.once && options.maxSteps === undefined) {
      try {
        const prepared = await profile('worker.ai-payroll-preparation', () =>
          composition.aiPayrollPreparer.runStep(options.saveId));
        preparationClaimed = prepared.claimed;
      } catch (error) {
        console.error('Falha transitória na preparação da folha da IA:',
          error instanceof Error ? error.message : 'falha desconhecida');
      }
    }
    return step.claimed || financeClaimed || worldClaimed || preparationClaimed;
  };

  if (options.maxSteps !== undefined) {
    for (let index = 0; index < options.maxSteps && !stopping; index += 1) {
      if (!(await run())) break;
    }
    await close("execução limitada");
  } else if (options.once) {
    let worked = true;
    while (worked && !stopping) worked = await run();
    await close("execução única");
  } else {
    let wakePending = false;
    const schedule = (delayMs: number) => {
      if (stopping) return;
      clearTimeout(pollTimer);
      pollTimer = setTimeout(() => { void poll(); }, delayMs);
    };
    const poll = async () => {
      if (runningStep || stopping) return;
      wakePending = false;
      runningStep = run();
      let worked = false;
      try {
        worked = await runningStep;
      } catch {
        console.error("Falha transitória no worker; a inicialização permanecerá retomável.");
      } finally {
        runningStep = null;
      }
      schedule(worked || wakePending ? 0 : IDLE_POLL_INTERVAL_MS);
    };
    listener = composition.worldAdvanceNotifications(() => {
      if (traceQueue) console.info("FUTEBAS_C5_QUEUE_SIGNAL " + JSON.stringify({
        event: "notification", at: new Date().toISOString(), busy: Boolean(runningStep)
      }));
      wakePending = true;
      if (!runningStep) schedule(0);
    });
    try {
      await listener.start();
      if (traceQueue) console.info("FUTEBAS_C5_QUEUE_SIGNAL " + JSON.stringify({
        event: "listening", at: new Date().toISOString()
      }));
    } catch {
      console.warn("Sinal de avanço indisponível. A fila continua ativa por polling.");
      await listener.close().catch(() => undefined);
    }
    await poll();
  }
} catch (error) {
  console.error("O worker não pôde iniciar ou processar a inicialização. Confira o banco de destino, as migrations e o log de serviço PostgreSQL.");
  if (options.target === "test") console.error(error instanceof Error ? error.message : "Falha desconhecida");
  process.exitCode = 1;
  await close("falha");
}
