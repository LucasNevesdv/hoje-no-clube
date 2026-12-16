import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["backend/tests/**/*.test.ts", "frontend/tests/unit/**/*.test.ts"],
    // Full official workload requires the prepared, identity-checked QA cluster; run npm run test:world-time:official there.
    exclude: ["backend/tests/integration/world-time-official.integration.test.ts"],
    environment: "node",
    fileParallelism: false,
    coverage: {
      enabled: false
    }
  }
});
