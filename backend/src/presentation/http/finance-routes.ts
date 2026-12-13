import type { FastifyInstance } from "fastify";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import type { FinanceApplication } from "../../modules/finance/application/index.js";
import { FinanceInputError } from "../../modules/finance/domain/ledger.js";
import { requireSaveAccess } from "./auth-routes.js";
import type { ApiConfig } from "./api-config.js";

export function registerFinanceRoutes(
  server: FastifyInstance,
  application: FinanceApplication,
  authApplication: AuthApplication,
  config: ApiConfig
): void {
  server.get<{ Params: { saveId: string; clubId: string }; Querystring: { page?: number; pageSize?: number } }>(
    "/saves/:saveId/finance/clubs/:clubId",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: {
        params: {
          type: "object",
          required: ["saveId", "clubId"],
          properties: {
            saveId: { type: "string", format: "uuid" },
            clubId: { type: "string", minLength: 1, maxLength: 200 }
          }
        },
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: {
            page: { type: "integer", minimum: 1, maximum: 1_000_000 },
            pageSize: { type: "integer", minimum: 1, maximum: 100 }
          }
        }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try {
        const finance = await application.reconcile(
          context,
          request.params.clubId,
          request.query.page,
          request.query.pageSize
        );
        if (!finance) return reply.code(404).send({ error: "club_not_found" });
        return reply.send({ finance });
      } catch (error) {
        if (error instanceof FinanceInputError) {
          return reply.code(400).send({ error: "finance_request_invalid", message: error.message });
        }
        throw error;
      }
    }
  );
}
