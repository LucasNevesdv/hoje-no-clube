import { createBackendComposition } from "../shared/composition.js";

const composition = createBackendComposition();
console.info("Worker iniciado. Nenhum job de negócio está configurado.");

const keepAlive = setInterval(() => {}, 60_000);
let stopping = false;

async function stop(signal: NodeJS.Signals): Promise<void> {
  if (stopping) {
    return;
  }
  stopping = true;
  clearInterval(keepAlive);
  await composition.close();
  process.exitCode = 0;
  console.info("Worker encerrado após " + signal + ".");
}

process.once("SIGINT", () => {
  void stop("SIGINT");
});
process.once("SIGTERM", () => {
  void stop("SIGTERM");
});
