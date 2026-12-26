import type { FastifyInstance } from "fastify";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import { IdempotencyConflictError, SaveRevisionConflictError } from "../../modules/save-context/application/errors.js";
import { WorldAdvance, WorldAdvanceError } from "../../modules/world-time/application/world-advance.js";
import { requireSaveAccess } from "./auth-routes.js";
import type { ApiConfig } from "./api-config.js";

const params = { type: "object", required: ["saveId"], properties: { saveId: { type: "string", format: "uuid" } } } as const;
export function registerWorldAdvanceRoutes(server: FastifyInstance, advance: WorldAdvance, auth: AuthApplication, config: ApiConfig): void {
  server.get<{ Params: { saveId: string } }>("/saves/:saveId/world-time", {
    preHandler: requireSaveAccess(auth, "read", config, true), schema: { params }
  }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (!request.authorizedSaveContext) return reply.code(404).send({ error: "save_not_found" });
    try { return reply.send(await advance.state(request.authorizedSaveContext)); }
    catch (error) { return sendError(reply, error); }
  });
  server.post<{ Params: { saveId: string }; Body: { expectedRevision: string; expectedWorldDate?: string } }>("/saves/:saveId/world-time/continue", {
    preHandler: requireSaveAccess(auth, "mutate", config, true),
    schema: { params, headers: { type: "object", required: ["idempotency-key"], properties: {
      "idempotency-key": { type: "string", minLength: 1, maxLength: 200 }
    } }, body: { type: "object", additionalProperties: false, required: ["expectedRevision"], properties: {
      expectedRevision: { type: "string", pattern: "^(0|[1-9][0-9]*)$", maxLength: 20 },
      expectedWorldDate: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$", maxLength: 10 }
    } } }
  }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (!request.authorizedSaveContext) return reply.code(404).send({ error: "save_not_found" });
    try {
      const result = await advance.request(request.authorizedSaveContext, String(request.headers["idempotency-key"]),
        BigInt(request.body.expectedRevision), request.body.expectedWorldDate);
      reply.header("idempotency-replayed", String(result.replayed));
      return reply.code(result.job ? 202 : 200).send(result);
    } catch (error) { return sendError(reply, error); }
  });
  server.post<{ Params: { saveId: string; jobId: string } }>("/saves/:saveId/world-time/jobs/:jobId/retry", {
    preHandler: requireSaveAccess(auth, "mutate", config, true),
    schema: { params: { type: "object", required: ["saveId", "jobId"], properties: {
      saveId: { type: "string", format: "uuid" }, jobId: { type: "string", format: "uuid" }
    } }, headers: { type: "object", required: ["idempotency-key"], properties: {
      "idempotency-key": { type: "string", minLength: 1, maxLength: 200 }
    } } }
  }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (!request.authorizedSaveContext) return reply.code(404).send({ error: "save_not_found" });
    try {
      const result = await advance.retry(request.authorizedSaveContext, String(request.headers["idempotency-key"]), request.params.jobId);
      reply.header("idempotency-replayed", String(result.replayed));
      return reply.code(result.job.status === "accepted" || result.job.status === "running" ? 202 : 200).send(result);
    } catch (error) { return sendError(reply, error); }
  });
}

function sendError(reply: import("fastify").FastifyReply, error: unknown) {
  if (error instanceof SaveRevisionConflictError || error instanceof IdempotencyConflictError) return reply.code(409).send({ error: "career_changed" });
  if (error instanceof WorldAdvanceError) {
    if (error.code === "CAREER_NOT_READY") return reply.code(409).send({ error: "career_not_ready" });
    if (error.code === "ADVANCE_ALREADY_RUNNING") return reply.code(409).send({ error: "advance_already_running" });
    if (error.code === "ADVANCE_JOB_NOT_FOUND") return reply.code(404).send({ error: "job_not_found" });
    if (error.code === "ADVANCE_DIAGNOSTIC") return reply.code(409).send({ error: "advance_requires_review" });
    if (error.code === "IDEMPOTENCY_KEY_REQUIRED") return reply.code(400).send({ error: "idempotency_key_required" });
    if (error.code === "EXPECTED_WORLD_DATE_REQUIRED") return reply.code(400).send({ error: "expected_world_date_required" });
    if (error.code === "MANUAL_MATCH_PENDING" || error.code === "MANUAL_MATCH_BARRIER") return reply.code(409).send({ error: "manual_match_pending" });
    return reply.code(422).send({ error: "invalid_advance" });
  }
  throw error;
}
