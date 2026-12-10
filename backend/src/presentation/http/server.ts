import Fastify from "fastify";
import type { SaveContextApplication } from "../../modules/save-context/application/index.js";
import type { ApiConfig } from "./api-config.js";

export function buildServer(config: ApiConfig, application?: SaveContextApplication) {
  const server = Fastify({
    logger: {
      level: config.logLevel
    }
  });

  if (application) {
    server.decorate("saveContextApplication", application);
  }

  server.get("/healthz", async () => ({ status: "ok" }));

  return server;
}
