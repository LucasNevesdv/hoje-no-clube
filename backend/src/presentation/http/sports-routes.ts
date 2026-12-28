import type { FastifyInstance, FastifyReply } from "fastify";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import type { SaveContext } from "../../modules/save-context/domain/model.js";
import {
  SportsQueryError, type CalendarQuery, type CompetitionsQuery, type EditionQuery, type SportsReader
} from "../../modules/competition-catalog/application/sports-reader.js";
import { requireSaveAccess } from "./auth-routes.js";
import type { ApiConfig } from "./api-config.js";

const identifier = { type: "string", minLength: 1, maxLength: 200 };
const token = { type: "string", pattern: "^[a-f0-9]{64}$" };
const paging = {
  page: { type: "integer", minimum: 1, maximum: 10000 },
  pageSize: { type: "integer", minimum: 1, maximum: 50 },
  snapshot: token
};
const pendingPage = { type: "integer", minimum: 1, maximum: 10000 };

type Params = { saveId: string; editionId?: string; matchId?: string };

export function registerSportsRoutes(server: FastifyInstance, reader: SportsReader, auth: AuthApplication, config: ApiConfig): void {
  function read<Query>(path: string, properties: object, handler: (scope: SaveContext, query: Query, params: Params) => Promise<unknown>) {
    const params = {
      saveId: { type: "string", format: "uuid" },
      ...(path.includes(":editionId") ? { editionId: token } : {}),
      ...(path.includes(":matchId") ? { matchId: token } : {})
    };
    server.get<{ Params: Params; Querystring: Query }>("/saves/:saveId/world/" + path, {
      onRequest: async (_request, reply) => { reply.header("cache-control", "no-store"); },
      preHandler: requireSaveAccess(auth, "read", config, true),
      schema: {
        params: { type: "object", required: Object.keys(params), properties: params },
        querystring: { type: "object", additionalProperties: false, properties }
      }
    }, async (request, reply) => {
      if (!request.authorizedSaveContext) return reply.code(404).send({ error: "save_not_found" });
      try { return reply.send(await handler(request.authorizedSaveContext, request.query as Query, request.params)); }
      catch (error) { return sendQueryError(reply, error); }
    });
  }

  read("sports-summary", {}, (scope) => reader.summary(scope));
  read<CalendarQuery>("calendar", {
    ...paging, pendingPage,
    year: { type: "integer", minimum: 1000, maximum: 9998 },
    month: { type: "integer", minimum: 1, maximum: 12 },
    clubId: identifier, editionId: token, competitionId: token,
    venue: { type: "string", enum: ["home", "away", "neutral"] },
    state: { type: "string", enum: ["confirmed", "today", "upcoming", "overdue", "postponed", "awaiting-opponent", "rescheduled"] }
  }, (scope, query) => reader.calendar(scope, query));
  read<CompetitionsQuery>("competitions", {
    ...paging, countryId: identifier, region: identifier,
    q: { type: "string", minLength: 1, maxLength: 80 },
    scope: { type: "string", enum: ["national", "continental", "intercontinental"] }
  }, (scope, query) => reader.competitions(scope, query));
  read<EditionQuery>("competitions/:editionId", {
    ...paging, pendingPage, phaseId: identifier, groupId: identifier,
    round: { type: "integer", minimum: 1, maximum: 10000 }
  }, (scope, query, params) => reader.edition(scope, params.editionId!, query));
  read<{ snapshot?: string }>("competitions/:editionId/matches/:matchId", {
    snapshot: token
  }, (scope, query, params) => reader.match(scope, params.editionId!, params.matchId!, query.snapshot));
}

function sendQueryError(reply: FastifyReply, error: unknown) {
  if (!(error instanceof SportsQueryError)) throw error;
  const status = error.code.endsWith("_not_found") ? 404 : error.code === "invalid_sports_filter" ? 400 : 409;
  return reply.code(status).send({ error: error.code });
}
