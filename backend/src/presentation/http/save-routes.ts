import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import {
  CatalogReferenceNotFoundError,
  CatalogWorldBaseNotReadyError,
  IdempotencyConflictError,
  SaveDeleteConfirmationRequiredError,
  SaveInputValidationError,
  SaveLifecycleConflictError,
  SaveLimitReachedError,
  SaveNotFoundError,
  SaveRevisionConflictError,
  SaveSlotAlreadyTakenError
} from "../../modules/save-context/application/errors.js";
import type { SaveLifecycleApplication } from "../../modules/save-context/application/use-cases/manage-saves.js";
import {
  requireAuthenticatedPrincipal,
  requireJsonContentType,
  requireSaveAccess,
  requireTrustedOrigin
} from "./auth-routes.js";
import type { ApiConfig } from "./api-config.js";

interface CreateSaveBody {
  managerName?: string;
  /** Legacy API input, interpreted as managerName. */
  name?: string;
  catalogVersion: string;
  clubId: string;
  slotNumber?: number;
}

interface RevisionBody {
  expectedRevision: string;
}

interface RenameBody extends RevisionBody {
  managerName?: string;
  /** Legacy API input, interpreted as managerName. */
  name?: string;
}

interface DeleteBody extends RevisionBody {
  confirm: true;
}

const idempotencyHeaderSchema = {
  type: "object",
  required: ["idempotency-key"],
  additionalProperties: true,
  properties: {
    "idempotency-key": { type: "string", minLength: 1, maxLength: 200 }
  }
} as const;

const revisionSchema = {
  type: "string",
  pattern: "^(0|[1-9][0-9]*)$",
  maxLength: 20
} as const;

export function registerSaveRoutes(
  server: FastifyInstance,
  application: SaveLifecycleApplication,
  authApplication: AuthApplication,
  config: ApiConfig
): void {
  const authenticate = requireAuthenticatedPrincipal(authApplication);

  server.get(
    "/saves",
    { preHandler: authenticate },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      const accountId = request.authPrincipal?.accountId;
      if (!accountId) return reply.code(401).send({ error: "authentication_required" });
      return reply.send({ saves: await application.list(accountId) });
    }
  );

  server.post<{ Body: CreateSaveBody }>(
    "/saves",
    {
      preHandler: [requireTrustedOrigin(config), requireJsonContentType, authenticate],
      schema: {
        headers: idempotencyHeaderSchema,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["catalogVersion", "clubId"],
          anyOf: [{ required: ["managerName"] }, { required: ["name"] }],
          properties: {
            managerName: { type: "string", minLength: 1, maxLength: 80 },
            name: { type: "string", minLength: 1, maxLength: 80 },
            catalogVersion: { type: "string", pattern: "^[0-9a-f]{64}$" },
            clubId: { type: "string", minLength: 1, maxLength: 200 },
            slotNumber: { type: "integer", minimum: 1, maximum: 5 }
          }
        }
      }
    },
    async (request, reply) => {
      const accountId = request.authPrincipal?.accountId;
      if (!accountId) return reply.code(401).send({ error: "authentication_required" });
      try {
        const result = await application.create(
          accountId,
          requiredIdempotencyKey(request),
          request.body
        );
        reply.header("cache-control", "no-store");
        reply.header("idempotency-replayed", String(result.replayed));
        return reply.code(201).send({ save: result.save });
      } catch (error) {
        if (error instanceof CatalogWorldBaseNotReadyError) {
          request.log.warn({ err: error, catalogVersion: request.body.catalogVersion }, "Save creation rejected because the prepared world base is unavailable");
        }
        return sendSaveError(error, reply);
      }
    }
  );

  server.get<{ Params: { saveId: string } }>(
    "/saves/:saveId",
    {
      // The career snapshot exposes only the confirmed date and masks cash while a day is partial.
      // It must remain accessible so a reopened career can display and observe the advance job.
      preHandler: requireSaveAccess(authApplication, "read", config, true),
      schema: {
        params: {
          type: "object",
          required: ["saveId"],
          properties: { saveId: { type: "string", format: "uuid" } }
        }
      }
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      const save = await application.get(context);
      if (!save) return reply.code(404).send({ error: "save_not_found" });
      return reply.send({ save });
    }
  );

  server.patch<{ Params: { saveId: string }; Body: RenameBody }>(
    "/saves/:saveId",
    {
      preHandler: [requireJsonContentType, requireSaveAccess(authApplication, "mutate", config)],
      schema: {
        headers: idempotencyHeaderSchema,
        params: { type: "object", required: ["saveId"], properties: { saveId: { type: "string", format: "uuid" } } },
        body: {
          type: "object", additionalProperties: false, required: ["expectedRevision"],
          anyOf: [{ required: ["managerName"] }, { required: ["name"] }],
          properties: {
            managerName: { type: "string", minLength: 1, maxLength: 80 },
            name: { type: "string", minLength: 1, maxLength: 80 },
            expectedRevision: revisionSchema
          }
        }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      try {
        const result = await application.rename(
          context,
          requiredIdempotencyKey(request),
          parseExpectedRevision(request.body.expectedRevision),
          request.body.managerName ?? request.body.name ?? ""
        );
        reply.header("cache-control", "no-store");
        reply.header("idempotency-replayed", String(result.replayed));
        return reply.send({ save: result.result });
      } catch (error) {
        return sendSaveError(error, reply);
      }
    }
  );

  server.post<{ Params: { saveId: string }; Body: RevisionBody }>(
    "/saves/:saveId/retry",
    {
      preHandler: [requireJsonContentType, requireSaveAccess(authApplication, "mutate", config)],
      schema: {
        headers: idempotencyHeaderSchema,
        params: { type: "object", required: ["saveId"], properties: { saveId: { type: "string", format: "uuid" } } },
        body: {
          type: "object", additionalProperties: false, required: ["expectedRevision"],
          properties: { expectedRevision: revisionSchema }
        }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      try {
        const result = await application.retryInitialization(
          context,
          requiredIdempotencyKey(request),
          parseExpectedRevision(request.body.expectedRevision)
        );
        reply.header("cache-control", "no-store");
        reply.header("idempotency-replayed", String(result.replayed));
        return reply.code(202).send({ save: result.result });
      } catch (error) {
        return sendSaveError(error, reply);
      }
    }
  );

  server.delete<{ Params: { saveId: string }; Body: DeleteBody }>(
    "/saves/:saveId",
    {
      preHandler: [requireJsonContentType, requireSaveAccess(authApplication, "mutate", config)],
      schema: {
        headers: idempotencyHeaderSchema,
        params: { type: "object", required: ["saveId"], properties: { saveId: { type: "string", format: "uuid" } } },
        body: {
          type: "object", additionalProperties: false, required: ["confirm", "expectedRevision"],
          properties: { confirm: { const: true }, expectedRevision: revisionSchema }
        }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      try {
        const result = await application.delete(
          context,
          requiredIdempotencyKey(request),
          parseExpectedRevision(request.body.expectedRevision),
          request.body.confirm
        );
        reply.header("cache-control", "no-store");
        reply.header("idempotency-replayed", String(result.replayed));
        return reply.send({ save: result.result });
      } catch (error) {
        return sendSaveError(error, reply);
      }
    }
  );
}

function requiredIdempotencyKey(request: FastifyRequest): string {
  const key = request.headers["idempotency-key"];
  if (typeof key !== "string") throw new SaveInputValidationError("Envie o cabeçalho Idempotency-Key.");
  return key;
}

function parseExpectedRevision(value: string): bigint {
  const revision = BigInt(value);
  if (revision > 9_223_372_036_854_775_807n) {
    throw new SaveInputValidationError("A revisão excede o limite suportado.");
  }
  return revision;
}

function sendSaveError(error: unknown, reply: FastifyReply) {
  if (error instanceof SaveNotFoundError) return reply.code(404).send({ error: "save_not_found" });
  if (error instanceof SaveLimitReachedError) return reply.code(409).send({ error: "save_limit_reached" });
  if (error instanceof SaveSlotAlreadyTakenError) return reply.code(409).send({
    error: "save_slot_taken",
    slotNumber: error.slotNumber
  });
  if (error instanceof IdempotencyConflictError) return reply.code(409).send({ error: "idempotency_conflict" });
  if (error instanceof SaveRevisionConflictError) return reply.code(409).send({ error: "revision_conflict" });
  if (error instanceof SaveLifecycleConflictError) return reply.code(409).send({ error: "save_state_conflict", message: error.message });
  if (error instanceof CatalogReferenceNotFoundError) return reply.code(422).send({ error: "catalog_reference_invalid" });
  if (error instanceof CatalogWorldBaseNotReadyError) return reply.code(503).send({
    error: "catalog_world_base_not_ready",
    message: "A base do mundo desta versão está indisponível no momento. Nenhuma vaga foi ocupada; tente novamente depois que a preparação for concluída."
  });
  if (error instanceof SaveDeleteConfirmationRequiredError) return reply.code(400).send({ error: "delete_confirmation_required" });
  if (error instanceof SaveInputValidationError) return reply.code(400).send({ error: "save_request_invalid", message: error.message });
  throw error;
}
