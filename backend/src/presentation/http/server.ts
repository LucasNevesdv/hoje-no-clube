import Fastify from "fastify";
import type { SaveContextApplication } from "../../modules/save-context/application/index.js";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import type { ApiConfig } from "./api-config.js";
import { registerAuthRoutes } from "./auth-routes.js";
import type { SaveLifecycleApplication } from "../../modules/save-context/application/use-cases/manage-saves.js";
import { registerSaveRoutes } from "./save-routes.js";
import type { QueryCatalog } from "../../modules/catalog/application/use-cases/query-catalog.js";
import { registerCatalogSelectionRoutes } from "./catalog-selection-routes.js";

export function buildServer(
  config: ApiConfig,
  application?: SaveContextApplication,
  authApplication?: AuthApplication,
  savesApplication?: SaveLifecycleApplication,
  catalogApplication?: QueryCatalog
) {
  const server = Fastify({
    logger: {
      level: config.logLevel
    }
  });

  if (application) {
    server.decorate("saveContextApplication", application);
  }

  server.get("/healthz", async () => ({ status: "ok" }));

  if (authApplication) {
    registerAuthRoutes(server, authApplication, config);
  }

  if (authApplication && savesApplication) {
    registerSaveRoutes(server, savesApplication, authApplication, config);
  }

  if (authApplication && catalogApplication) {
    registerCatalogSelectionRoutes(server, catalogApplication, authApplication);
  }

  return server;
}
