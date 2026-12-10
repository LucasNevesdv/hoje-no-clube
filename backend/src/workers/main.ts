import { createBackendComposition } from "../shared/composition.js";
import type { DatabaseTarget } from "../shared/config/database-config.js";

interface WorkerArguments {
  target: DatabaseTarget;
  saveId?: string;
  maxSteps?: number;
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
    else throw new Error("Argumento desconhecido para o worker.");
  }
  if (result.saveId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result.saveId)) {
    throw new Error("--save-id precisa ser um UUID.");
  }
  if (result.maxSteps !== undefined && (!Number.isSafeInteger(result.maxSteps) || result.maxSteps < 1)) {
    throw new Error("--max-steps precisa ser um inteiro positivo.");
  }
  return result;
}

const options = readArguments(process.argv.slice(2));
const composition = createBackendComposition(options.target);
let stopping = false;
let pollTimer: NodeJS.Timeout | undefined;

async function close(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  if (pollTimer) clearInterval(pollTimer);
  await composition.close();
  console.info(`Worker encerrado (${signal}).`);
}

process.once("SIGINT", () => { void close("SIGINT"); });
process.once("SIGTERM", () => { void close("SIGTERM"); });

try {
  await composition.verifyRuntimeDatabase();
  console.info(`Worker pronto para ${options.target === "test" ? "gestor_futebol_test" : "gestor_futebol_dev"}.`);
  const run = async (): Promise<boolean> => {
    const step = await composition.worldInitializationWorker.runStep({ saveId: options.saveId });
    if (!step.claimed) return false;
    if (step.saveId) console.info(`Inicialização ${step.saveId}: etapa ${step.stage ?? "final"}${step.terminal ? ` (${step.terminal})` : ""}.`);
    return true;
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
    pollTimer = setInterval(() => {
      void run().catch(async () => {
        console.error("Falha transitória no worker; a inicialização permanecerá retomável.");
      });
    }, 1000);
    await run();
  }
} catch {
  console.error("O worker não pôde iniciar ou processar a inicialização. Confira o banco de destino, as migrations e o log de serviço PostgreSQL.");
  process.exitCode = 1;
  await close("falha");
}
