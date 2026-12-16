import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { AuthApplication } from "../../modules/auth/application/index.js";
import type { AuthenticatedPrincipal } from "../../modules/auth/domain/model.js";
import { SaveAccessDeniedError } from "../../modules/auth/application/errors.js";
import type { ApiConfig } from "./api-config.js";

const sessionCookieName = "futebas_session";

export function registerAuthRoutes(
  server: FastifyInstance,
  application: AuthApplication,
  config: ApiConfig
): void {
  server.decorateRequest("authPrincipal", null);
  server.decorateRequest("authorizedSaveContext", null);
  server.addHook("onRequest", async (request, reply) => {
    if (request.headers.origin === config.authAllowedOrigin) {
      reply.header("access-control-allow-origin", config.authAllowedOrigin);
      reply.header("access-control-allow-credentials", "true");
      reply.header("access-control-expose-headers", "idempotency-replayed");
      reply.header("vary", "Origin");
    }
  });
  server.options(
    "/*",
    {
      preHandler: async (request, reply) => {
        if (request.headers.origin !== config.authAllowedOrigin) {
          return reply.code(403).send({ error: "untrusted_request_origin" });
        }
        const method = request.headers["access-control-request-method"];
        if (method !== "GET" && method !== "POST" && method !== "PUT" && method !== "PATCH" && method !== "DELETE") {
          return reply.code(405).send({ error: "preflight_method_not_allowed" });
        }
        reply.header("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
        reply.header("access-control-allow-headers", "content-type, idempotency-key");
        reply.header("access-control-max-age", "600");
        return;
      }
    },
    async (_request, reply) => reply.code(204).send()
  );

  server.post<{ Body: { login: string; password: string } }>(
    "/auth/login",
    {
      preHandler: [requireTrustedOrigin(config), requireJsonContentType],
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["login", "password"],
          properties: {
            login: { type: "string", minLength: 1, maxLength: 128 },
            password: { type: "string", minLength: 1, maxLength: 1024 }
          }
        }
      }
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      const result = await application.login({
        login: request.body.login,
        password: request.body.password,
        remoteAddress: request.ip
      });
      if (result.kind === "rate_limited") {
        return reply.header("retry-after", String(config.authLoginWindowSeconds)).code(429).send({
          error: "login_temporarily_unavailable"
        });
      }
      if (result.kind === "invalid_credentials") {
        return reply.code(401).send({ error: "invalid_credentials" });
      }

      reply.header(
        "set-cookie",
        formatSessionCookie(result.token, result.expiresAt, request.protocol === "https")
      );
      return reply.send({
        accountId: result.principal.accountId,
        login: result.principal.login
      });
    }
  );

  server.get("/auth/session", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const token = readSessionCookie(request.headers.cookie);
    const principal = token ? await application.resolveSession(token) : null;
    if (!principal) {
      if (token) {
        reply.header("set-cookie", clearSessionCookie(request.protocol === "https"));
      }
      return reply.code(401).send({ error: "authentication_required" });
    }
    return reply.send({ accountId: principal.accountId, login: principal.login });
  });

  server.post(
    "/auth/logout",
    { preHandler: requireTrustedOrigin(config) },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      const token = readSessionCookie(request.headers.cookie);
      if (token) {
        await application.logout(token);
      }
      reply.header("set-cookie", clearSessionCookie(request.protocol === "https"));
      return reply.code(204).send();
    }
  );
}

export function requireTrustedOrigin(config: ApiConfig): preHandlerHookHandler {
  return async (request, reply) => {
    if (request.headers.origin !== config.authAllowedOrigin) {
      return reply.code(403).send({ error: "untrusted_request_origin" });
    }
  };
}

export function requireAuthenticatedPrincipal(
  application: AuthApplication
): preHandlerHookHandler {
  return async (request, reply) => {
    const token = readSessionCookie(request.headers.cookie);
    const principal = token ? await application.resolveSession(token) : null;
    if (!principal) {
      reply.code(401).send({ error: "authentication_required" });
      return;
    }
    request.authPrincipal = principal;
  };
}

export function requireJsonContentType(
  request: FastifyRequest,
  reply: FastifyReply,
  done: (error?: Error) => void
): void {
  const contentType = request.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    reply.code(415).send({ error: "application_json_required" });
    return;
  }
  done();
}

export function requireSaveAccess(
  application: AuthApplication,
  operation: "read" | "mutate",
  config: ApiConfig,
  allowProcessing = false
): preHandlerHookHandler {
  return async (request, reply) => {
    if (operation === "mutate" && request.headers.origin !== config.authAllowedOrigin) {
      return reply.code(403).send({ error: "untrusted_request_origin" });
    }
    const token = readSessionCookie(request.headers.cookie);
    const principal = token ? await application.resolveSession(token) : null;
    if (!principal) {
      reply.code(401).send({ error: "authentication_required" });
      return;
    }
    const params = request.params;
    const saveId = typeof params === "object" && params !== null && "saveId" in params
      ? String((params as { saveId: unknown }).saveId)
      : "";
    try {
      request.authPrincipal = principal;
      request.authorizedSaveContext = await application.authorizeSaveAccess(principal, saveId, operation);
      if (!allowProcessing && await application.isSaveProcessing(principal.accountId, saveId)) {
        return reply.code(409).send({ error: "career_calendar_processing" });
      }
    } catch (error) {
      if (error instanceof SaveAccessDeniedError) {
        reply.code(404).send({ error: "save_not_found" });
        return;
      }
      throw error;
    }
  };
}

export function readSessionCookie(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) {
    return null;
  }
  for (const part of cookieHeader.split(";")) {
    const [name, ...valueParts] = part.trim().split("=");
    if (name === sessionCookieName) {
      const value = valueParts.join("=");
      return /^[A-Za-z0-9_-]{40,64}$/.test(value) ? value : null;
    }
  }
  return null;
}

export function formatSessionCookie(token: string, expiresAt: Date, secure: boolean): string {
  const attributes = [
    `${sessionCookieName}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Expires=${expiresAt.toUTCString()}`,
    `Max-Age=${Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))}`
  ];
  if (secure) {
    attributes.push("Secure");
  }
  return attributes.join("; ");
}

export function clearSessionCookie(secure: boolean): string {
  return [
    `${sessionCookieName}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "Max-Age=0",
    ...(secure ? ["Secure"] : [])
  ].join("; ");
}

declare module "fastify" {
  interface FastifyRequest {
    authPrincipal: AuthenticatedPrincipal | null;
    authorizedSaveContext: { accountId: string; saveId: string } | null;
  }
}
