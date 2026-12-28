import Fastify from "fastify";
import type { SaveContextApplication } from "../../modules/save-context/application/index.js";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import type { ApiConfig } from "./api-config.js";
import { registerAuthRoutes } from "./auth-routes.js";
import type { SaveLifecycleApplication } from "../../modules/save-context/application/use-cases/manage-saves.js";
import { registerSaveRoutes } from "./save-routes.js";
import type { QueryCatalog } from "../../modules/catalog/application/use-cases/query-catalog.js";
import { registerCatalogSelectionRoutes } from "./catalog-selection-routes.js";
import { registerWorldStateRoutes } from "./world-state-routes.js";
import type { WorldStateReader } from "../../modules/world-initialization/application/world-state-reader.js";
import type {TacticsApplication} from "../../modules/tactics/application/manage-tactics.js";
import {registerTacticsRoutes} from "./tactics-routes.js";
import type { FinanceApplication } from "../../modules/finance/application/index.js";
import { registerFinanceRoutes } from "./finance-routes.js";
import type { WorldAdvance } from "../../modules/world-time/application/world-advance.js";
import { registerWorldAdvanceRoutes } from "./world-advance-routes.js";

import type { SportsReader } from "../../modules/competition-catalog/application/sports-reader.js";
import { registerSportsRoutes } from "./sports-routes.js";

export function buildServer(
  config: ApiConfig,
  application?: SaveContextApplication,
  authApplication?: AuthApplication,
  savesApplication?: SaveLifecycleApplication,
  catalogApplication?: QueryCatalog,
  worldStateReader?: WorldStateReader,
  tacticsApplication?: TacticsApplication,
  financeApplication?: FinanceApplication,
  worldAdvance?: WorldAdvance,
  sportsReader?: SportsReader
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

  if (authApplication && worldStateReader) {
    registerWorldStateRoutes(server, worldStateReader, authApplication, config);
  }
  if(authApplication && tacticsApplication)registerTacticsRoutes(server,tacticsApplication,authApplication,config);
  if(authApplication && financeApplication)registerFinanceRoutes(server,financeApplication,authApplication,config);
  if(authApplication && worldAdvance)registerWorldAdvanceRoutes(server,worldAdvance,authApplication,config);

  if (authApplication && sportsReader) registerSportsRoutes(server, sportsReader, authApplication, config);

  return server;
}
