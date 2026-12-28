import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const apiPort = process.env.E2E_API_PORT ?? "3000";
const webPort = process.env.E2E_WEB_PORT ?? "5173";
const apiBaseUrl = process.env.E2E_API_BASE_URL ?? `http://127.0.0.1:${apiPort}`;
const webBaseUrl = process.env.E2E_WEB_BASE_URL ?? `http://127.0.0.1:${webPort}`;
const diagnosticMode = process.env.E2E_DIAGNOSTICS === "1";
if (process.env.E2E_C5_EXTERNAL_DEV !== "1" && !process.argv.includes("--list")) {
  process.env.FUTEBAS_E2E_HTTP_LOG ??= join(mkdtempSync(join(tmpdir(), "futebas-e2e-http-")), "backend.ndjson");
}

export default defineConfig({
  testDir: "./frontend/tests/e2e",
  // The browser scenarios share PostgreSQL state and sometimes switch the active catalog.
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["./frontend/tests/e2e/lifecycle-reporter.mjs"]],
  use: {
    baseURL: webBaseUrl,
    headless: true,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    ...(diagnosticMode ? { trace: "retain-on-failure", screenshot: "only-on-failure" } : {})
  },
  ...(process.env.E2E_C5_EXTERNAL_DEV === "1" ? {} : {
    webServer: [
      {
        command: "node --import tsx backend/scripts/auth-e2e-server.ts",
        url: `${apiBaseUrl}/healthz`,
        reuseExistingServer: false,
        timeout: 30_000,
        stdout: "pipe",
        env: {
          API_HOST: "127.0.0.1", API_PORT: apiPort, API_LOG_LEVEL: "warn", AUTH_ALLOWED_ORIGIN: webBaseUrl,
          ...(process.env.E2E_USE_OFFICIAL_CATALOG === "1" ? { E2E_USE_OFFICIAL_CATALOG: "1" } : {}),
          ...(process.env.E2E_C5_STAGE_LOG_PATH ? { E2E_C5_STAGE_LOG_PATH: process.env.E2E_C5_STAGE_LOG_PATH } : {})
        }
      },
      {
        command: `npm run dev --workspace=@futebas/frontend -- --port ${webPort} --bypass-lock`,
        url: webBaseUrl,
        reuseExistingServer: false,
        timeout: 30_000,
        env: { VITE_API_BASE_URL: apiBaseUrl }
      }
    ]
  })
});
