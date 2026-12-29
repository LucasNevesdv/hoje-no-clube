import { expect, it } from "vitest";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { worldAdvanceChannel, worldAdvanceNotifications } from "../../src/modules/world-time/infrastructure/postgres/world-advance-notifications.js";

it("wakes a listening worker after commit and drops a rolled back signal", async () => {
  const { runtimeUrl } = readTestDatabaseSettings();
  const pool = createPostgresPool(runtimeUrl, 1);
  let wakeCount = 0;
  let received!: () => void;
  const delivered = new Promise<void>(resolve => { received = resolve; });
  const listener = worldAdvanceNotifications(runtimeUrl, () => { wakeCount++; received(); });
  try {
    await verifyDatabaseIdentity(pool, "test", "futebas_app");
    await listener.start();
    const writer = await pool.connect();
    try {
      await writer.query("BEGIN");
      await writer.query("SELECT pg_notify($1, '')", [worldAdvanceChannel]);
      await writer.query("ROLLBACK");
      await writer.query("BEGIN");
      await writer.query("SELECT pg_notify($1, '')", [worldAdvanceChannel]);
      expect(wakeCount).toBe(0);
      await writer.query("COMMIT");
      await delivered;
      expect(wakeCount).toBe(1);
    } finally {
      writer.release(true);
    }
  } finally {
    await listener.close();
    await pool.end();
  }
});

