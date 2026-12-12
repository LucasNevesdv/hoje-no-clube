import type { FastifyInstance } from "fastify";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import { WorldQueryError, type WorldPlayerMarketStatus, type WorldStateReader } from "../../modules/world-initialization/application/world-state-reader.js";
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

  server.get<{ Params: { saveId: string }; Querystring: {
    countryId?: string; divisionId?: string; name?: string; page?: number; pageSize?: number;
  } }>(
    "/saves/:saveId/world/clubs",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: {
        params: { type: "object", required: ["saveId"], properties: { saveId: { type: "string", format: "uuid" } } },
        querystring: { type: "object", additionalProperties: false, properties: {
          countryId: { type: "string", minLength: 1, maxLength: 200 },
          divisionId: { type: "string", minLength: 1, maxLength: 200 },
          name: { type: "string", minLength: 1, maxLength: 80 },
          page: { type: "integer", minimum: 1 }, pageSize: { type: "integer", minimum: 1, maximum: 100 }
        } }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try { return reply.send(await reader.searchClubs(context, request.query)); }
      catch (error) { return sendWorldQueryError(error, reply); }
    }
  );

  server.get<{ Params: { saveId: string; clubId: string } }>(
    "/saves/:saveId/world/clubs/:clubId",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: { params: { type: "object", required: ["saveId", "clubId"], properties: {
        saveId: { type: "string", format: "uuid" }, clubId: { type: "string", minLength: 1, maxLength: 200 }
      } } }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try { return reply.send(await reader.getClubProfile(context, request.params.clubId)); }
      catch (error) { return sendWorldQueryError(error, reply); }
    }
  );

  server.get<{ Params: { saveId: string }; Querystring: {
    countryId?: string; clubId?: string; name?: string; position?: string;
    minimumOverall?: number; maximumOverall?: number; minimumAge?: number; maximumAge?: number;
    marketStatus?: WorldPlayerMarketStatus; page?: number; pageSize?: number;
  } }>(
    "/saves/:saveId/world/players",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: {
        params: { type: "object", required: ["saveId"], properties: { saveId: { type: "string", format: "uuid" } } },
        querystring: { type: "object", additionalProperties: false, properties: {
          countryId: { type: "string", minLength: 1, maxLength: 200 },
          clubId: { type: "string", minLength: 1, maxLength: 200 },
          name: { type: "string", minLength: 1, maxLength: 80 },
          position: { type: "string", minLength: 1, maxLength: 20 },
          minimumOverall: { type: "integer", minimum: 0, maximum: 100 },
          maximumOverall: { type: "integer", minimum: 0, maximum: 100 },
          minimumAge: { type: "integer", minimum: 0, maximum: 120 },
          maximumAge: { type: "integer", minimum: 0, maximum: 120 },
          marketStatus: { type: "string", enum: ["free", "contracted", "listed_for_transfer", "listed_for_loan"] },
          page: { type: "integer", minimum: 1 }, pageSize: { type: "integer", minimum: 1, maximum: 100 }
        } }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try { return reply.send(await reader.searchPlayers(context, request.query)); }
      catch (error) { return sendWorldQueryError(error, reply); }
    }
  );

  server.get<{ Params: { saveId: string; occurrenceId: string } }>(
    "/saves/:saveId/world/players/:occurrenceId",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: { params: { type: "object", required: ["saveId", "occurrenceId"], properties: {
        saveId: { type: "string", format: "uuid" }, occurrenceId: { type: "string", minLength: 1, maxLength: 200 }
      } } }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try { return reply.send(await reader.getPlayerProfile(context, request.params.occurrenceId)); }
      catch (error) { return sendWorldQueryError(error, reply); }
    }
  );
}

function sendWorldQueryError(error: unknown, reply: import("fastify").FastifyReply) {
  if (!(error instanceof WorldQueryError)) throw error;
  if (error.code === "INVALID_PLAYER_FILTER_RANGE" || error.code === "INVALID_PAGINATION") {
    return reply.code(400).send({ error: error.code.toLowerCase() });
  }
  if (error.code === "CAREER_WORLD_NOT_READY") return reply.code(409).send({ error: "career_world_not_ready" });
  if (error.code === "DIVISION_NOT_FOUND_IN_CAREER" || error.code === "CLUB_NOT_FOUND_IN_CATALOG" || error.code === "PLAYER_NOT_FOUND_IN_CAREER") {
    return reply.code(404).send({ error: error.code.toLowerCase() });
  }
  return reply.code(409).send({ error: error.code.toLowerCase() });
}
