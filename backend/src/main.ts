import { createBackendComposition } from "./shared/composition.js";
import { parseApiConfig } from "./presentation/http/api-config.js";
import { buildServer } from "./presentation/http/server.js";

const config = parseApiConfig(process.env);
const composition = createBackendComposition();
const server = buildServer(
  config,
  composition.application,
  composition.authApplication,
  composition.savesApplication,
  composition.catalogApplication,
  composition.worldStateReader,
  composition.tacticsApplication,
  composition.financeApplication,
  composition.worldAdvance,
  composition.sportsReader
);
let closing = false;

async function close(signal: NodeJS.Signals): Promise<void> {
  if (closing) {
    return;
  }
  closing = true;
  server.log.info({ signal }, "Encerrando API.");
  try {
    await server.close();
  } finally {
    await composition.close();
    console.info("API encerrada corretamente.");
  }
}

process.once("SIGINT", () => {
  void close("SIGINT");
});
process.once("SIGTERM", () => {
  void close("SIGTERM");
});

try {
  await server.listen({ host: config.host, port: config.port });
} catch (error) {
  server.log.error(error, "Não foi possível iniciar a API.");
  process.exitCode = 1;
  await close("SIGTERM");
}
