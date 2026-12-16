import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["backend/tests/integration/world-time-official.integration.test.ts"],
    environment: "node",
    fileParallelism: false
  }
});
