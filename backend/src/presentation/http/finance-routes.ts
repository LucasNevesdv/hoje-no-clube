import type { FastifyInstance } from "fastify";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import type { FinanceApplication } from "../../modules/finance/application/index.js";
import { FinanceInputError, FinanceInsufficientFundsError } from "../../modules/finance/domain/ledger.js";
import { FinancePlayerContractStateError } from "../../modules/finance/domain/recurring-contracts.js";
import {
  FinanceObligationHasSettlementError,
  FinanceObligationNotFoundError,
  FinanceObligationOriginConflictError
} from "../../modules/finance/domain/obligations.js";
import {
  IdempotencyConflictError,
  SaveLifecycleConflictError,
  SaveNotFoundError,
  SaveRevisionConflictError
} from "../../modules/save-context/application/errors.js";
import { requireSaveAccess } from "./auth-routes.js";
import type { ApiConfig } from "./api-config.js";

export function registerFinanceRoutes(
  server: FastifyInstance,
  application: FinanceApplication,
  authApplication: AuthApplication,
  config: ApiConfig
): void {
  server.post<{Params:{saveId:string;clubId:string};Body:import("../../modules/finance/domain/impact.js").FinanceImpact}>(
    "/saves/:saveId/finance/clubs/:clubId/simulate-impact",{
      preHandler:requireSaveAccess(authApplication,"read",config),
      schema:{params:{type:"object",required:["saveId","clubId"],properties:{saveId:{type:"string",format:"uuid"},clubId:{type:"string",minLength:1,maxLength:200}}},
        body:{type:"object",additionalProperties:false,required:["immediateCents","installments","monthlySalaryCents","salaryStartsOn","salaryEndsOn"],properties:{
          immediateCents:{type:"string",pattern:"^-?(0|[1-9][0-9]*)$",maxLength:20},monthlySalaryCents:{type:"string",pattern:"^(0|[1-9][0-9]*)$",maxLength:19},
          salaryStartsOn:{type:"string",format:"date"},salaryEndsOn:{type:"string",format:"date"},installments:{type:"array",maxItems:100,items:{type:"object",additionalProperties:false,
            required:["date","cents"],properties:{date:{type:"string",format:"date"},cents:{type:"string",pattern:"^-?(0|[1-9][0-9]*)$",maxLength:20}}}}}}}
    },async(request,reply)=>{
      reply.header("cache-control","no-store");
      if(!request.authorizedSaveContext)return reply.code(404).send({error:"save_not_found"});
      try{
        const simulation=await application.simulateImpact(request.authorizedSaveContext,request.params.clubId,request.body);
        return simulation?reply.send({simulation}):reply.code(404).send({error:"club_not_found"});
      }catch(error){const handled=sendFinanceError(reply,error);if(handled)return handled;throw error;}
    });
  server.get<{ Params: { saveId: string; clubId: string }; Querystring: {
    period?: "month" | "year"; view?: "summary" | "full"; page?: number; pageSize?: number;
  } }>("/saves/:saveId/finance/clubs/:clubId/overview", {
    preHandler: requireSaveAccess(authApplication, "read", config),
    schema: {
      params: { type: "object", required: ["saveId", "clubId"], properties: {
        saveId: { type: "string", format: "uuid" }, clubId: { type: "string", minLength: 1, maxLength: 200 }
      } },
      querystring: { type: "object", additionalProperties: false, properties: {
        period: { type: "string", enum: ["month", "year"] }, view: { type: "string", enum: ["summary", "full"] },
        page: { type: "integer", minimum: 1, maximum: 1_000_000 }, pageSize: { type: "integer", minimum: 1, maximum: 100 }
      } }
    }
  }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    const context=request.authorizedSaveContext;
    if (!context) return reply.code(404).send({error:"save_not_found"});
    try {
      const value=await application.overview(context,request.params.clubId,request.query.period,request.query.view,
        request.query.page,request.query.pageSize);
      return value ? reply.send({finance:value}) : reply.code(404).send({error:"club_not_found"});
    } catch(error) {const handled=sendFinanceError(reply,error);if(handled)return handled;throw error;}
  });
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

  server.get<{ Params: { saveId: string; clubId: string }; Querystring: { page?: number; pageSize?: number } }>(
    "/saves/:saveId/finance/clubs/:clubId/obligations",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: {
        params: {
          type: "object", required: ["saveId", "clubId"],
          properties: { saveId: { type: "string", format: "uuid" }, clubId: { type: "string", minLength: 1, maxLength: 200 } }
        },
        querystring: {
          type: "object", additionalProperties: false,
          properties: { page: { type: "integer", minimum: 1, maximum: 1_000_000 }, pageSize: { type: "integer", minimum: 1, maximum: 100 } }
        }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try {
        const result = await application.agenda(context, request.params.clubId, request.query.page, request.query.pageSize);
        if (!result) return reply.code(404).send({ error: "save_not_found" });
        return reply.send({ financeObligations: result });
      } catch (error) {
        const handled = sendFinanceError(reply, error);
        if (handled) return handled;
        throw error;
      }
    }
  );

  server.get<{ Params: { saveId: string; clubId: string; obligationId: string };
    Querystring: { page?: number; pageSize?: number } }>(
    "/saves/:saveId/finance/clubs/:clubId/obligations/:obligationId/payroll-details",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: {
        params: { type: "object", required: ["saveId", "clubId", "obligationId"],
          properties: { saveId: { type: "string", format: "uuid" },
            clubId: { type: "string", minLength: 1, maxLength: 200 },
            obligationId: { type: "string", format: "uuid" } } },
        querystring: { type: "object", additionalProperties: false,
          properties: { page: { type: "integer", minimum: 1, maximum: 1_000_000 },
            pageSize: { type: "integer", minimum: 1, maximum: 100 } } }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try {
        const details = await application.aiPayrollDetails(context, request.params.clubId,
          request.params.obligationId, request.query.page, request.query.pageSize);
        if (!details) return reply.code(404).send({ error: "payroll_group_not_found" });
        return reply.send({ payrollDetails: details });
      } catch (error) {
        const handled = sendFinanceError(reply, error);
        if (handled) return handled;
        throw error;
      }
    }
  );

  server.get<{ Params: { saveId: string; clubId: string; obligationId: string };
    Querystring: { page?: number; pageSize?: number } }>(
    "/saves/:saveId/finance/clubs/:clubId/obligations/:obligationId/revenue-details",
    {
      preHandler: requireSaveAccess(authApplication, "read", config),
      schema: {
        params: { type: "object", required: ["saveId", "clubId", "obligationId"],
          properties: { saveId: { type: "string", format: "uuid" },
            clubId: { type: "string", minLength: 1, maxLength: 200 },
            obligationId: { type: "string", format: "uuid" } } },
        querystring: { type: "object", additionalProperties: false,
          properties: { page: { type: "integer", minimum: 1, maximum: 1_000_000 },
            pageSize: { type: "integer", minimum: 1, maximum: 100 } } }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try {
        const details = await application.aiRevenueDetails(context, request.params.clubId,
          request.params.obligationId, request.query.page, request.query.pageSize);
        if (!details) return reply.code(404).send({ error: "revenue_group_not_found" });
        return reply.send({ revenueDetails: details });
      } catch (error) {
        const handled = sendFinanceError(reply, error);
        if (handled) return handled;
        throw error;
      }
    }
  );

  server.post<{
    Params: { saveId: string; clubId: string };
    Headers: { "idempotency-key": string };
    Body: { expectedRevision: string; category: string };
  }>(
    "/saves/:saveId/finance/clubs/:clubId/obligations/pay-category",
    {
      preHandler: requireSaveAccess(authApplication, "mutate", config),
      schema: {
        params: {
          type: "object", required: ["saveId", "clubId"],
          properties: { saveId: { type: "string", format: "uuid" }, clubId: { type: "string", minLength: 1, maxLength: 200 } }
        },
        headers: {
          type: "object", required: ["idempotency-key"],
          properties: { "idempotency-key": { type: "string", minLength: 1, maxLength: 200 } }
        },
        body: {
          type: "object", additionalProperties: false, required: ["expectedRevision", "category"],
          properties: {
            expectedRevision: { type: "string", pattern: "^(0|[1-9][0-9]*)$", maxLength: 19 },
            category: { type: "string", minLength: 1, maxLength: 100 }
          }
        }
      }
    },
    async (request, reply) => {
      const context = request.authorizedSaveContext;
      if (!context) return reply.code(404).send({ error: "save_not_found" });
      reply.header("cache-control", "no-store");
      try {
        const result = await application.payCategory(
          context,
          request.headers["idempotency-key"],
          BigInt(request.body.expectedRevision),
          request.params.clubId,
          request.body.category
        );
        reply.header("idempotency-replayed", String(result.replayed));
        return reply.send({ payment: result });
      } catch (error) {
        const handled = sendFinanceError(reply, error);
        if (handled) return handled;
        throw error;
      }
    }
  );
}

function sendFinanceError(reply: import("fastify").FastifyReply, error: unknown) {
  if (error instanceof FinancePlayerContractStateError) {
    reply.request.log.warn({ code: error.code }, "Inconsistent salary contract state");
    return reply.code(409).send({
      error: "finance_contract_state_invalid",
      message: "Não foi possível calcular a projeção. Há um vínculo salarial a conferir nesta carreira."
    });
  }
  if (error instanceof FinanceInputError) return reply.code(400).send({ error: error.code.toLowerCase(), message: error.message });
  if (error instanceof FinanceObligationNotFoundError) return reply.code(404).send({ error: error.code.toLowerCase(), message: error.message });
  if (error instanceof FinanceInsufficientFundsError) return reply.code(409).send({ error: error.code.toLowerCase(), message: error.message });
  if (error instanceof FinanceObligationOriginConflictError || error instanceof FinanceObligationHasSettlementError ||
      error instanceof IdempotencyConflictError || error instanceof SaveRevisionConflictError || error instanceof SaveLifecycleConflictError) {
    return reply.code(409).send({ error: "finance_conflict", message: error.message });
  }
  if (error instanceof SaveNotFoundError) return reply.code(404).send({ error: "save_not_found" });
  return null;
}
