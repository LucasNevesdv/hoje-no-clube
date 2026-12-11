import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./frontend/tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5173",
    headless: true,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo"
  },
  webServer: [
    {
      command: "node --env-file-if-exists=.env --import tsx backend/scripts/auth-e2e-server.ts",
      url: "http://127.0.0.1:3000/healthz",
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "pipe",
      env: { API_HOST: "127.0.0.1", API_PORT: "3000", API_LOG_LEVEL: "warn" }
    },
    {
      command: "npm run dev:frontend",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: false,
      timeout: 30_000,
      env: { VITE_API_BASE_URL: "http://127.0.0.1:3000" }
    }
  ]
});
