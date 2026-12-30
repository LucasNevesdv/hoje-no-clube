import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import type { PlannedReceipt } from "../../../../../../../backend/src/modules/finance/application/daily-finance-plan.js";
import type { AiDailyPosting } from "../../../../../../../backend/src/modules/finance/application/compact-ai-finance-plan.js";
import { createPostgresPool } from "../../../../../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../../../../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresTransaction } from "../../../../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-transaction.js";

const [postingsPath, receiptsPath, rawRounds = "4"] = process.argv.slice(2);
const port = Number(process.env.QA_POSTINGS_PORT);
const clusterId = process.env.QA_POSTINGS_CLUSTER_ID;
assert(postingsPath && receiptsPath && Number.isSafeInteger(port) && port >= 1024 && port !== 5432 && clusterId);
const rounds = Number(rawRounds);
assert(Number.isSafeInteger(rounds) && rounds >= 1 && rounds <= 10);
const migratorUrl = process.env.TEST_MIGRATOR_DATABASE_URL!;
const runtimeUrl = process.env.TEST_DATABASE_URL!;
for (const url of [migratorUrl, runtimeUrl]) {
  const parsed = new URL(url);
  assert.equal(parsed.hostname, "127.0.0.1");
  assert.equal(Number(parsed.port), port);
}
const sourcePostings = JSON.parse(readFileSync(postingsPath, "utf8")) as AiDailyPosting[];
const sourceReceipts = JSON.parse(readFileSync(receiptsPath, "utf8")) as PlannedReceipt[];
assert(sourcePostings.length > 0 && sourceReceipts.length > 0);

const writer = readFileSync("backend/src/modules/finance/infrastructure/postgres/postgres-daily-finance-writer.ts", "utf8");
const postingTemplate = /`(INSERT INTO save_finance_ai_daily_postings\([\s\S]+?)`,\s*\[context/.exec(writer)?.[1];
assert(postingTemplate?.includes("json_to_recordset($4::json)") || postingTemplate?.includes("jsonb_to_recordset($4::jsonb)"));
const postingBase = postingTemplate.replace("json_to_recordset($4::json)", "jsonb_to_recordset($4::jsonb)");
const postingCandidate = postingBase.replace("jsonb_to_recordset($4::jsonb)", "json_to_recordset($4::json)");
const receiptColumns = "command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result";
const receiptBase = `INSERT INTO command_receipts(${receiptColumns})
  SELECT r."commandId"::uuid,$1,$2,r.key,r."commandType",1,r."expectedRevision"::bigint,r."payloadHash",r.result
  FROM jsonb_to_recordset($3::jsonb) AS r("commandId" text,key text,"commandType" text,
    "expectedRevision" text,"payloadHash" text,result jsonb)`;
const receiptCopy = `COPY command_receipts(${receiptColumns}) FROM STDIN WITH (FORMAT csv, DELIMITER E'\\x1f', QUOTE E'\\x1e')`;
const csv = (values: readonly (string | null)[]) => values.map(value => {
  if (value === null) return "";
  assert(!/[\uD800-\uDFFF]/u.test(value));
  return value && !value.includes("\x1e") && !value.includes("\x1f") && !value.includes("\r") && !value.includes("\n")
    ? value : '\x1e' + value.replaceAll('\x1e', '\x1e\x1e') + '\x1e';
}).join("\x1f") + "\n";

const admin = createPostgresPool(migratorUrl, 1);
const runtime = createPostgresPool(runtimeUrl, 1);
const context = [randomUUID(), randomUUID()];
let created = false;
try {
  await verifyDatabaseIdentity(admin, "test", "futebas_migrator");
  await verifyDatabaseIdentity(runtime, "test", "futebas_app");
  const cluster = (await admin.query("SELECT system_identifier::text AS id, inet_server_port() AS port FROM pg_control_system()")).rows[0];
  assert.deepEqual(cluster, { id: clusterId, port });
  const first = sourcePostings[0]!;
  const catalog = (await admin.query(`SELECT c.source_sha256, c.projection_version, c.club_id
    FROM catalog_world_club_base c JOIN catalog_world_base_versions v
      USING (source_sha256,projection_version)
    WHERE v.is_current AND v.player_count > 78000 AND c.club_id <> ALL($1::text[])
    ORDER BY c.club_id LIMIT 1`, [sourcePostings.map(row => row.clubId)])).rows[0];
  assert(catalog, "Provide an official QA base and postings from the same catalog.");
  const eventId = randomUUID();
  const postings = sourcePostings.map(row => ({ ...row, eventId }));
  assert(postings.every(row => row.postedGameDate === first.postedGameDate), "One posting date per probe");
  const receipts = sourceReceipts.map(row => ({ ...row, commandId: randomUUID() }));
  await admin.query("INSERT INTO accounts(id) VALUES($1)", [context[0]]);
  created = true;
  await admin.query(`INSERT INTO saves(id,account_id,name,manager_name,catalog_version_sha256,club_id,
    lifecycle_state,world_date,initialization_completed_at,last_persisted_at,random_seed,world_model,world_base_version,rules_version)
    VALUES($2,$1,'QA writer probe','QA',$3,$4,'ready',$5,clock_timestamp(),clock_timestamp(),$6,2,$7,3)`,
  [...context, catalog.source_sha256, catalog.club_id, first.postedGameDate, randomBytes(32), catalog.projection_version]);

  const expected = new Map<string,string>();
  for (let round = 0; round < rounds; round++) {
    const methods = round % 2 === 0 ? ["current", "candidate"] : ["candidate", "current"];
    for (const kind of ["receipts", "postings"]) for (const method of methods) {
      const client = await runtime.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT id FROM saves WHERE account_id=$1 AND id=$2 FOR UPDATE", context);
        if (kind === "postings") {
          const commandId = randomUUID();
          await client.query(`INSERT INTO command_receipts(${receiptColumns})
            VALUES($3,$1,$2,'qa-posting-probe','finance.recurring-batch',1,0,$4,'{}')`,
          [...context, commandId, "a".repeat(64)]);
          await client.query(`INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,event_index,
            event_type,schema_version,effective_game_date,payload)
            VALUES($4,$1,$2,$3,$3,1,0,'finance.ai-monthly-posted',2,$5,jsonb_build_object('postingCount',$6::int))`,
          [...context, commandId, eventId, first.postedGameDate, postings.length]);
        }
        const started = performance.now();
        let bytes: number;
        let pg: unknown;
        if (kind === "postings") {
          const payload = JSON.stringify(postings);
          bytes = Buffer.byteLength(payload);
          const sql = method === "candidate" ? postingCandidate : postingBase;
          const execution = (await client.query("EXPLAIN (ANALYZE, BUFFERS, WAL, FORMAT JSON) " + sql,
            [...context, catalog.source_sha256, payload])).rows[0]!["QUERY PLAN"][0]!;
          pg = { ms: execution["Execution Time"], hits: execution.Plan["Shared Hit Blocks"],
            reads: execution.Plan["Shared Read Blocks"], walBytes: execution.Plan["WAL Bytes"],
            triggers: execution.Triggers?.map(row => ({name: row["Constraint Name"] ?? row["Trigger Name"], ms: row.Time, calls: row.Calls})) };
        } else if (method === "candidate") {
          const lines = receipts.map(row => csv([row.commandId, context[0]!, context[1]!, row.key, row.commandType,
            "1", row.expectedRevision, row.payloadHash, row.result === null ? null : JSON.stringify(row.result)])).join("");
          bytes = Buffer.byteLength(lines);
          assert.equal(await new PostgresTransaction(client).copyFromLines(receiptCopy, lines), receipts.length);
        } else {
          const payload = JSON.stringify(receipts);
          bytes = Buffer.byteLength(payload);
          assert.equal((await client.query(receiptBase, [...context, payload])).rowCount, receipts.length);
        }
        const elapsed = performance.now() - started;
        const table = kind === "receipts" ? "command_receipts" : "save_finance_ai_daily_postings";
        const key = kind === "receipts" ? "idempotency_key" : "club_id,competence,due_date";
        const stored = (await client.query(`SELECT to_jsonb(r)-'recorded_at' AS value FROM ${table} r
          WHERE account_id=$1 AND save_id=$2 ORDER BY ${key}`, context)).rows;
        assert.equal(stored.length, kind === "receipts" ? receipts.length : postings.length);
        const digest = createHash("sha256").update(JSON.stringify(stored)).digest("hex");
        if (expected.has(kind)) assert.equal(digest, expected.get(kind));
        expected.set(kind, digest);
        console.log(JSON.stringify({round: round+1, kind, method, rows: stored.length, elapsed, bytes, digest, pg}));
      } finally {
        try { await client.query("ROLLBACK"); } finally { client.release(true); }
      }
    }
  }
} finally {
  try { if (created) await admin.query("DELETE FROM accounts WHERE id=$1", [context[0]]); }
  finally { await Promise.all([admin.end(), runtime.end()]); }
}
