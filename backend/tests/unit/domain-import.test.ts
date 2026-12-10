import { expect, it } from "vitest";

it("pode ser importado sem iniciar servidor ou worker", async () => {
  const listenersBeforeImport = process.listenerCount("SIGINT");
  const domain = await import("../../src/modules/save-context/domain/index.js");

  expect(Object.keys(domain)).toContain("assertSaveContext");
  expect(process.listenerCount("SIGINT")).toBe(listenersBeforeImport);
});
