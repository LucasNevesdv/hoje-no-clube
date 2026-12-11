import type { FastifyInstance } from "fastify";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import { WorldQueryError, type WorldStateReader } from "../../modules/world-initialization/application/world-state-reader.js";
import { requireSaveAccess } from "./auth-routes.js";
import type { ApiConfig } from "./api-config.js";

export function registerWorldStateRoutes(
  server: FastifyInstance,
  reader: WorldStateReader,
  authApplication: AuthApplication,
  config: ApiConfig
): void {
  server.get<{ Params: { saveId: string }; Querystring: { clubId: string } }>(
    "/saves/:saveId/world/roster",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: {
        params: { type: "object", required: ["saveId"], properties: { saveId: { type: "string", format: "uuid" } } },
        querystring: { type: "object", additionalProperties: false, required: ["clubId"], properties: { clubId: { type: "string", minLength: 1, maxLength: 200 } } }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try {
        return reply.send(await reader.getRoster(context, request.query.clubId));
      } catch (error) {
        return sendWorldQueryError(error, reply);
      }
    }
  );

  server.get<{ Params: { saveId: string }; Querystring: { divisionId: string } }>(
    "/saves/:saveId/world/standings",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: {
        params: { type: "object", required: ["saveId"], properties: { saveId: { type: "string", format: "uuid" } } },
        querystring: { type: "object", additionalProperties: false, required: ["divisionId"], properties: { divisionId: { type: "string", minLength: 1, maxLength: 200 } } }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try {
        return reply.send(await reader.getStandings(context, request.query.divisionId));
      } catch (error) {
        return sendWorldQueryError(error, reply);
      }
    }
  );

  server.get<{ Params: { saveId: string } }>(
    "/saves/:saveId/world/free-agents",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: { params: { type: "object", required: ["saveId"], properties: { saveId: { type: "string", format: "uuid" } } } }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try {
        return reply.send(await reader.getFreeAgents(context));
      } catch (error) {
        return sendWorldQueryError(error, reply);
      }
    }
  );
}

function sendWorldQueryError(error: unknown, reply: import("fastify").FastifyReply) {
  if (!(error instanceof WorldQueryError)) throw error;
  if (error.code === "CAREER_WORLD_NOT_READY") return reply.code(409).send({ error: "career_world_not_ready" });
  if (error.code === "DIVISION_NOT_FOUND_IN_CAREER" || error.code === "CLUB_NOT_FOUND_IN_CATALOG") {
    return reply.code(404).send({ error: error.code.toLowerCase() });
  }
  return reply.code(409).send({ error: error.code.toLowerCase() });
}
