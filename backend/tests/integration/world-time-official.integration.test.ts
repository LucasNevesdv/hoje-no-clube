import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, expect, it, vi } from "vitest";
import { nodeInitializationSeedGenerator } from "../../src/modules/save-context/infrastructure/postgres/node-runtime-services.js";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { createBackendComposition } from "../../src/shared/composition.js";

const official = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
const settings = readTestDatabaseSettings();
const admin = createPostgresPool(settings.migratorUrl, 2);
const statsAdmin = process.env.DATABASE_ADMIN_URL ? (() => {
  const url = new URL(process.env.DATABASE_ADMIN_URL!);
  const migrator = new URL(settings.migratorUrl);
  const expectedPort = process.env.WORLD_TIME_EXPECTED_PORT;
  const expectedCluster = process.env.WORLD_TIME_EXPECTED_CLUSTER;
  if (!expectedPort || !/^\d{4,5}$/.test(expectedPort) || !expectedCluster || !/^\d+$/.test(expectedCluster)) {
    throw new Error("QA statistics expected port/cluster missing");
  }
  if (url.hostname !== migrator.hostname || url.port !== migrator.port ||
      !["127.0.0.1", "localhost"].includes(url.hostname) || url.port !== expectedPort ||
      decodeURIComponent(url.username) !== "postgres" ||
      decodeURIComponent(migrator.username) !== "futebas_migrator" ||
      decodeURIComponent(migrator.pathname) !== "/gestor_futebol_test") {
    throw new Error("QA statistics URL does not match the verified migrator target");
  }
  url.pathname = "/gestor_futebol_test";
  return createPostgresPool(url.toString(), 1);
})() : admin;
let statsIdentityVerified = false;
const composition = createBackendComposition("test");
const accounts: string[] = [];
let baseline: Record<string, unknown> | undefined;
let workerDeadline = 0;
const output = resolve(process.env.WORLD_TIME_EVIDENCE_DIR ?? `artifacts/world-time-${Date.now()}`);
async function inventory(): Promise<Record<string, unknown>> {
  const result = await admin.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT md5(coalesce(string_agg(row_to_json(s)::text,'|' ORDER BY s.id),'')) FROM saves s) saves_digest,
    (SELECT md5(coalesce(string_agg(row_to_json(w)::text,'|' ORDER BY w.save_id),'')) FROM save_worlds w) worlds_digest,
    (SELECT md5(coalesce(string_agg(row_to_json(c)::text,'|' ORDER BY c.id),'')) FROM save_recovery_copies c) copies_digest,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches`, [official]);
  return result.rows[0] as Record<string, unknown>;
}
async function runNormalWorker(saveId: string, model: string): Promise<{ workerMs: number; stages: Array<Record<string, unknown>> }> {
  void model;
  const started = performance.now();
  const originalInfo = console.info;
  const stages: Array<Record<string, unknown>> = [];
  console.info = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith("FUTEBAS_C5_")) {
      const separator = args[0].indexOf(" ");
      try { stages.push({ event: args[0].slice(0,separator), ...JSON.parse(args[0].slice(separator + 1)) as Record<string, unknown> }); }
      catch { /* Keep timing usable if diagnostic output changes format. */ }
      return;
    }
    originalInfo(...args);
  };
  const maxSteps = process.env.WORLD_TIME_PROFILE_MAX_STEPS
    ? Number(process.env.WORLD_TIME_PROFILE_MAX_STEPS) : 100;
  try {
    if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 1000) throw new Error("Invalid worker step bound");
    for (let index = 0; index < maxSteps; index += 1) {
      if (performance.now() > workerDeadline) throw new Error("Official benchmark exceeded its measurement budget");
      const result = await composition.worldAdvance.runStep(saveId);
      if (!result.claimed) return { workerMs: performance.now() - started, stages };
    }
    if (process.env.WORLD_TIME_PROFILE_MAX_STEPS) return { workerMs: performance.now() - started, stages };
    throw new Error("World worker did not become idle within the bounded test steps");
  } finally {
    console.info = originalInfo;
  }
}
function nextDate(date: string): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}
function monthEnd(date: string): string {
  return new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0))
    .toISOString().slice(0, 10);
}
async function sqlCounters() {
  await verifyStatsConnection();
  const extension = await statsAdmin.query<{ relation: string | null }>(
    "SELECT to_regclass('pg_stat_statements')::text AS relation"
  );
  if (!extension.rows[0]?.relation) {
    return { available: false, reason: "pg_stat_statements is not installed in this QA cluster", rows: [] };
  }
  const preload = await statsAdmin.query<{ libraries: string }>("SELECT current_setting('shared_preload_libraries') libraries");
  if (!preload.rows[0]?.libraries.split(",").map(value => value.trim()).includes("pg_stat_statements")) {
    return { available: false, reason: "pg_stat_statements is not loaded via shared_preload_libraries", rows: [] };
  }
  const result = await statsAdmin.query(`SELECT queryid::text,
    calls::text,total_exec_time,rows::text,shared_blks_hit::text,shared_blks_read::text,
    shared_blk_read_time,shared_blk_write_time,wal_bytes::text
    FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname='gestor_futebol_test')
    ORDER BY total_exec_time DESC`);
  const functions = await statsAdmin.query(`SELECT funcid::text,schemaname,funcname,calls::text,total_time,self_time
    FROM pg_stat_user_functions WHERE schemaname='public' ORDER BY total_time DESC`);
  return { available: true, rows: result.rows, functions: functions.rows };
}
async function verifyStatsConnection() {
  if (statsAdmin !== admin && !statsIdentityVerified) {
    const { rows: [target] } = await admin.query<{ cluster: string; port: number }>(`SELECT
      (SELECT system_identifier::text FROM pg_control_system()) cluster, inet_server_port() port`);
    const { rows: [source] } = await statsAdmin.query<{ cluster: string; port: number; db: string; role: string; owner: string; marker: string }>(`SELECT
      (SELECT system_identifier::text FROM pg_control_system()) cluster,
      inet_server_port() port, current_database() db, current_user role,
      pg_get_userbyid(datdba) owner, shobj_description(oid,'pg_database') marker
      FROM pg_database WHERE datname=current_database()`);
    if (target?.cluster !== process.env.WORLD_TIME_EXPECTED_CLUSTER ||
        target?.port !== Number(process.env.WORLD_TIME_EXPECTED_PORT) ||
        source?.cluster !== target?.cluster || source?.port !== target?.port ||
        source?.db !== "gestor_futebol_test" || source?.role !== "postgres" ||
        source?.owner !== "futebas_migrator" || source?.marker !== "futebas:task-004:test") {
      throw new Error("QA statistics connection identity/owner/marker mismatch");
    }
    statsIdentityVerified = true;
  }
}
async function functionSnapshot(): Promise<{ trackFunctions: string; rows: Array<{ key: string; calls: number; totalTime: number; selfTime: number }> } | null> {
  if (process.env.WORLD_TIME_FUNCTION_STATS !== "1") return null;
  await verifyStatsConnection();
  const setting = await statsAdmin.query<{ track_functions: string }>("SHOW track_functions");
  const result = await statsAdmin.query<{ schemaname: string; funcname: string; calls: string; total_time: number; self_time: number }>(
    "SELECT schemaname,funcname,calls::text,total_time,self_time FROM pg_stat_user_functions ORDER BY schemaname,funcname");
  return { trackFunctions: setting.rows[0]?.track_functions ?? "unknown",
    rows: result.rows.map(row => ({ key: `${row.schemaname}.${row.funcname}`, calls: Number(row.calls),
      totalTime: Number(row.total_time), selfTime: Number(row.self_time) })) };
}
function functionDelta(before: Awaited<ReturnType<typeof functionSnapshot>>, after: Awaited<ReturnType<typeof functionSnapshot>>) {
  if (!before || !after) return null;
  const prior = new Map(before.rows.map(row => [row.key, row]));
  return { trackFunctions: after.trackFunctions, functions: after.rows.map(row => {
    const old = prior.get(row.key);
    return { function: row.key, calls: row.calls - (old?.calls ?? 0), totalTimeMs: row.totalTime - (old?.totalTime ?? 0),
      selfTimeMs: row.selfTime - (old?.selfTime ?? 0) };
  }).filter(row => row.calls !== 0 || row.totalTimeMs !== 0 || row.selfTimeMs !== 0) };
}
async function resetCleanProfileStats(): Promise<{ pgStatStatementsReset: boolean; pgStatStatementsAvailable: boolean; functionsReset: boolean }> {
  if (process.env.WORLD_TIME_CLEAN_PROFILE !== '1' && process.env.WORLD_TIME_FUNCTION_STATS !== '1') {
    return { pgStatStatementsReset: false, pgStatStatementsAvailable: false, functionsReset: false };
  }
  if (statsAdmin === admin || !statsIdentityVerified) throw new Error('Clean profile needs verified QA superuser connection');
  const extension = await statsAdmin.query<{ relation: string | null; reset_function: string | null }>(
    `SELECT to_regclass('pg_stat_statements')::text relation,to_regprocedure('pg_stat_statements_reset()')::text reset_function`);
  const pgStatStatementsAvailable = !!extension.rows[0]?.relation && !!extension.rows[0]?.reset_function;
  if (pgStatStatementsAvailable) await statsAdmin.query('SELECT pg_stat_statements_reset()');
  await statsAdmin.query('SELECT pg_stat_reset()');
  return { pgStatStatementsReset: pgStatStatementsAvailable, pgStatStatementsAvailable, functionsReset: true };
}
function sampleCleanProfileActivity(): { stop: () => Promise<{ samples: Array<Record<string, unknown>>; invalid: Array<Record<string, unknown>> }> } {
  const sampleWaitEvents = process.env.WORLD_TIME_FUNCTION_STATS === '1';
  if (process.env.WORLD_TIME_CLEAN_PROFILE !== '1' && !sampleWaitEvents) return { stop: async () => ({ samples: [], invalid: [] }) };
  const tag = process.env.PGAPPNAME;
  if (!/^task024-(e0|e1|e2|e3|e4)-[a-z0-9-]+$/.test(tag ?? '')) throw new Error('Profile sampling requires unique PGAPPNAME');
  const samples: Array<Record<string, unknown>> = [];
  const invalid: Array<Record<string, unknown>> = [];
  let active: Promise<void> | null = null;
  const sample = () => {
    if (active) return;
    active = (async () => {
      const result = await statsAdmin.query<{ pid: number; datname: string | null; application_name: string;
        backend_type: string; state: string | null; wait_event_type: string | null; wait_event: string | null; query: string }>(
        `SELECT pid,datname,application_name,backend_type,state,wait_event_type,wait_event,
          left(regexp_replace(query,'[[:space:]]+',' ','g'),500) query
         FROM pg_stat_activity WHERE backend_type='client backend' AND pid<>pg_backend_pid()
           AND datname='gestor_futebol_test' AND application_name=$1 ORDER BY pid`, [tag]);
      const observed = { at: new Date().toISOString(), clients: result.rows };
      samples.push(observed);
      if (result.rows.some(row => row.datname !== 'gestor_futebol_test' || row.application_name !== tag)) invalid.push(observed);
    })().finally(() => { active = null; });
  };
  sample();
  const interval = setInterval(sample, 1000);
  return { stop: async () => { clearInterval(interval); if (active) await active; return { samples, invalid }; } };
}
afterAll(async () => {
  try {
    // The official benchmark invokes the same composed worker step in-process,
    // so account cleanup cannot race an external worker process.
    if (accounts.length) await admin.query("DELETE FROM accounts WHERE id=ANY($1::uuid[])", [accounts]);
    if (!baseline) return;
    const after = await admin.query<{ accounts: number; saves: number; copies: number; players: number; matches: number }>(`SELECT
      (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
      (SELECT count(*)::int FROM save_recovery_copies) copies,
      (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
      (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches`, [official]);
    const preserved = await inventory();
    await writeFile(resolve(output, "oficial-anual-cruzado-post.json"), JSON.stringify({
      at: new Date().toISOString(), after: after.rows[0], baseline, preserved
    }, null, 2));
    expect(preserved).toEqual(baseline);
  } finally {
    await composition.close();
    await admin.end();
    if (statsAdmin !== admin) await statsAdmin.end();
  }
}, 240_000);

it("TASK-024 oficial: calendário anual/cruzado usa base preparada e compromisso real sem fixture de partida", async () => {
  workerDeadline = performance.now() + 540_000;
  const identity = await admin.query<{ id: string }>("SELECT system_identifier::text AS id FROM pg_control_system()");
  expect(process.env.WORLD_TIME_EXPECTED_CLUSTER).toMatch(/^\d+$/);
  expect(identity.rows[0]?.id).toBe(process.env.WORLD_TIME_EXPECTED_CLUSTER);
  const location = await admin.query(`SELECT current_database() db,current_user role,inet_server_port() port,
    pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`);
  expect(location.rows[0]).toEqual({ db: "gestor_futebol_test", role: "futebas_migrator", owner: "futebas_migrator",
    marker: "futebas:task-004:test", port: Number(process.env.WORLD_TIME_EXPECTED_PORT) });
  await mkdir(output, { recursive: true });
  await writeFile(resolve(output, "run.json"), JSON.stringify({ cluster: identity.rows[0]?.id, location: location.rows[0] }), { flag: "wx" });
  baseline = await inventory();
  const prior = await admin.query<{ accounts: number; saves: number; copies: number }>(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies`);
  expect(prior.rows[0]).toEqual({ accounts: baseline.accounts, saves: baseline.saves, copies: baseline.copies });
  const source = await admin.query<{ players: number; matches: number }>(`SELECT
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches`, [official]);
  expect(source.rows[0]).toEqual({ players: 78405, matches: 8232 });
  const login = `task024_${randomUUID().replaceAll("-","")}`;
  await composition.authApplication.createInitialAccount(login, `${randomBytes(24).toString("base64url")}A7!`);
  const owner = await admin.query<{ account_id: string }>("SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login]);
  const accountId = owner.rows[0]!.account_id;
  accounts.push(accountId);
  const clubs = await admin.query<{ calendar_type: string; id: string; world_date: string }>(`SELECT DISTINCT ON(t.calendar_type)
    t.calendar_type,c.id,t.world_date::text FROM catalog_world_calendar_templates t
    JOIN catalog_clubs c ON c.source_sha256=t.source_sha256 AND c.division_id=t.division_id
    WHERE t.source_sha256=$1 AND t.is_default AND t.calendar_type IN ('annual','crossed')
      AND EXISTS(SELECT 1 FROM catalog_players p WHERE p.source_sha256=c.source_sha256 AND p.club_id=c.id)
    ORDER BY t.calendar_type,c.id`, [official]);
  expect(clubs.rows.map(row => row.calendar_type).sort()).toEqual(["annual","crossed"]);
  const probes: Array<Record<string, unknown>> = [];
  const selectedClubs = process.env.WORLD_TIME_CALENDAR_TYPE
    ? clubs.rows.filter(club => club.calendar_type === process.env.WORLD_TIME_CALENDAR_TYPE) : clubs.rows;
  expect(selectedClubs.length).toBeGreaterThan(0);
  for (const [index, club] of selectedClubs.entries()) {
    const started = performance.now();
    const seed = process.env.WORLD_TIME_FIXTURE_SEED;
    if (seed) expect(seed).toMatch(/^[a-f0-9]{64}$/);
    // Inject only the seed port in this opt-in fixture; creation and processing remain real.
    const seedPort = seed ? vi.spyOn(nodeInitializationSeedGenerator, "next").mockReturnValue(Buffer.from(seed, "hex")) : undefined;
    const created = await composition.savesApplication.create(accountId, randomUUID(), {
      managerName: `TASK-024 ${club.calendar_type}`, catalogVersion: official, clubId: club.id, slotNumber: index + 1
    }).finally(() => seedPort?.mockRestore());
    const context = { accountId, saveId: created.save.id };
    let ready = false;
    for (let step = 0; step < 80; step += 1) {
      const state = await composition.savesApplication.get(context);
      if (state?.status === "ready") { ready = true; break; }
      await composition.worldInitializationWorker.runStep({ saveId: context.saveId });
    }
    expect(ready).toBe(true);
    const creationMs = performance.now() - started;
    const state = await composition.worldAdvance.state(context);
    expect(state.worldDate).toBe(club.world_date);
    expect(state.nextMatch).toBeNull();
    expect(state.nextCommitment).not.toBeNull();
    expect(state.nextCommitment!.date > state.worldDate).toBe(true);
    const count = await admin.query<{ n: number }>(`SELECT count(*)::int AS n FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND state='scheduled'
      AND (home_club_id=$3 OR away_club_id=$3)`, [accountId,context.saveId,club.id]);
    expect(count.rows[0]?.n).toBe(0);
    const sqlBefore = await sqlCounters();
    const statsReset = await resetCleanProfileStats();
    const activitySampler = sampleCleanProfileActivity();
    const dayMeasurements: Array<{ date: string; requestMs: number; workerMs: number; totalMs: number;
      phase: "month" | "rollover"; stages: Array<Record<string, unknown>>;
      functionStats: ReturnType<typeof functionDelta> }> = [];
    let activity: Awaited<ReturnType<typeof activitySampler.stop>>;
    let after = state;
    try {
      const lastDay = monthEnd(state.worldDate);
      let phase: "month" | "rollover" = "month";
      while (after.worldDate < nextDate(lastDay)) {
        const requestStarted = performance.now();
        const request = await composition.worldAdvance.request(context, randomUUID(), BigInt(after.revision), after.worldDate);
        const requestMs = performance.now() - requestStarted;
        expect(request.job?.targetDate).toBe(nextDate(after.worldDate));
        expect(request.noCommitment).toBe(false);
        const targetDate = request.job!.targetDate;
        const functionsBefore = await functionSnapshot();
        const worker = await runNormalWorker(context.saveId, `${club.calendar_type}-${after.worldDate}`);
        const functionsAfter = await functionSnapshot();
        const measuredFunctionDelta = functionDelta(functionsBefore, functionsAfter);
        const next = await composition.worldAdvance.state(context);
        if (process.env.WORLD_TIME_PROFILE_MAX_STEPS) {
          expect(["accepted", "running"]).toContain(next.job?.status);
          expect(next.worldDate < targetDate).toBe(true);
          dayMeasurements.push({ date: targetDate, requestMs, workerMs: worker.workerMs,
            totalMs: requestMs + worker.workerMs, phase, stages: worker.stages, functionStats: measuredFunctionDelta });
          after = next;
          break;
        }
        expect(next.job?.status).toBe("completed");
        expect(next.worldDate).toBe(targetDate);
        dayMeasurements.push({ date: targetDate, requestMs, workerMs: worker.workerMs,
          totalMs: requestMs + worker.workerMs, phase, stages: worker.stages, functionStats: measuredFunctionDelta });
        after = next;
        if (after.worldDate === lastDay) phase = "rollover";
      }
    } finally {
      activity = await activitySampler.stop();
      if (process.env.WORLD_TIME_CLEAN_PROFILE === '1' || process.env.WORLD_TIME_FUNCTION_STATS === '1')
        await writeFile(resolve(output, `${club.calendar_type}-activity.json`), JSON.stringify(activity, null, 2));
    }
    const sqlAfter = await sqlCounters();
    if (process.env.WORLD_TIME_CLEAN_PROFILE === '1') expect(activity!.invalid).toHaveLength(0);
    await writeFile(resolve(output, `${club.calendar_type}-sql.json`), JSON.stringify({ before: sqlBefore, after: sqlAfter }, null, 2));
    const monthMs = dayMeasurements.filter(row => row.phase === "month").reduce((sum, row) => sum + row.totalMs, 0);
    const rolloverMs = dayMeasurements.filter(row => row.phase === "rollover").reduce((sum, row) => sum + row.totalMs, 0);
    await writeFile(resolve(output, `${club.calendar_type}-daily-timings.json`), JSON.stringify({
      saveId: context.saveId, clubId: club.id, originDate: state.worldDate, monthEnd: monthEnd(state.worldDate),
      days: dayMeasurements, monthProcessingMs: monthMs, monthRolloverMs: rolloverMs,
      monthlyTotalMs: monthMs + rolloverMs, statsReset, node: process.version,
      metadata: (await admin.query(`SELECT source_sha256,world_base_version,rules_version,encode(random_seed,'hex') seed
        FROM save_worlds WHERE account_id=$1 AND save_id=$2`, [accountId,context.saveId])).rows[0]
    }, null, 2));
    await writeFile(resolve(output, `${club.calendar_type}-start.json`), JSON.stringify({
      saveId: context.saveId, clubId: club.id, creationMs, originDate: state.worldDate,
      nextTargetDate: nextDate(state.worldDate), node: process.version
    }, null, 2));
    if (process.env.WORLD_TIME_PROFILE_MAX_STEPS) {
      const partial = await admin.query(`SELECT state,count(*)::int rows FROM save_finance_obligations
        WHERE account_id=$1 AND save_id=$2 GROUP BY state ORDER BY state`, [accountId, context.saveId]);
      expect(["accepted", "running"]).toContain(after.job?.status);
      expect(after.worldDate < nextDate(state.worldDate)).toBe(true);
      await writeFile(resolve(output, "profile-checkpoint.json"), JSON.stringify({
        mode: "bounded diagnostic, not complete benchmark", day: dayMeasurements[0], steps: Number(process.env.WORLD_TIME_PROFILE_MAX_STEPS),
        confirmedDate: after.worldDate, processingDate: after.job?.targetDate, obligations: partial.rows
      }, null, 2));
      return;
    }
    expect(after.job?.status).toBe("completed");
    expect(after.worldDate).toBe(nextDate(monthEnd(state.worldDate)));
    const balancePlan = await admin.query(`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) WITH cash AS MATERIALIZED (
      SELECT club_id,sum(amount_cents)::numeric AS cents FROM save_finance_entries
       WHERE account_id=$1 AND save_id=$2 AND account_code='cash' GROUP BY club_id
    ) SELECT o.club_id,(o.opening_balance_cents::numeric+coalesce(cash.cents,0))::text AS cents
        FROM save_finance_openings o LEFT JOIN cash ON cash.club_id=o.club_id
       WHERE o.account_id=$1 AND o.save_id=$2`, [accountId,context.saveId]);
    await writeFile(resolve(output, `${club.calendar_type}-cash-balance-plan.json`),
      JSON.stringify(balancePlan.rows[0],null,2));
    const finance = await admin.query<{ opening: string; cash_delta: string; transactions: number; obligations: number; future_events: number; duplicate_origins: number }>(`SELECT
      COALESCE((SELECT opening_balance_cents::text FROM save_finance_openings WHERE account_id=$1 AND save_id=$2 AND club_id=$3),
        (SELECT b.balance_cents::text FROM save_worlds w JOIN catalog_world_club_base b
           ON b.source_sha256=w.source_sha256 AND b.projection_version=w.world_base_version
          WHERE w.account_id=$1 AND w.save_id=$2 AND b.club_id=$3)) AS opening,
      (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND account_code='cash') AS cash_delta,
      (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
      (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled') AS obligations,
      (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2 AND effective_game_date>(SELECT world_date FROM saves WHERE id=$2)) AS future_events,
      (SELECT count(*)::int FROM (SELECT source_type,source_id,installment_number FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
        GROUP BY source_type,source_id,installment_number HAVING count(*)>1) duplicates) AS duplicate_origins`, [accountId,context.saveId,club.id]);
    expect(finance.rows[0]?.future_events).toBe(0);
    expect(finance.rows[0]?.duplicate_origins).toBe(0);
    // The controlled club remains individual. AI payroll is represented by
    // reconciled group headers; per-player detail rows are omitted for AI clubs.
    const overview = await composition.financeApplication.overview(context,club.id,"month","summary");
    expect(overview?.summary.cashCents).toBe((BigInt(finance.rows[0]!.opening)+BigInt(finance.rows[0]!.cash_delta)).toString());
    const categoryTotals = await admin.query(`SELECT category,source_type,state,count(*)::int rows,sum(amount_cents)::text cents
      FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled' GROUP BY category,source_type,state ORDER BY 1,2,3`, [accountId,context.saveId]);
    // Independent oracle from raw catalog fields, not generateRecurringInputs or the produced ledger.
    const expectedCategories = await admin.query(`WITH raw_amounts AS (
      SELECT id club_id,
        CASE WHEN id=$2 THEN 'direitos_tv' ELSE 'receitas_ia' END category,
        CASE WHEN id=$2 THEN 'tv.initial-catalog' ELSE 'revenue.ai-catalog-group' END source_type,
        (financial_data->'televisao'->>'valor_mensal')::numeric*100 cents
        FROM catalog_clubs WHERE source_sha256=$1
      UNION ALL SELECT c.id,
        CASE WHEN c.id=$2 THEN 'patrocinio' ELSE 'receitas_ia' END,
        CASE WHEN c.id=$2 THEN 'sponsor.initial-catalog' ELSE 'revenue.ai-catalog-group' END,
        (sponsor->>'valor_mensal')::numeric*100
        FROM catalog_clubs c CROSS JOIN LATERAL jsonb_array_elements(c.financial_data->'patrocinios_iniciais') sponsor
        WHERE c.source_sha256=$1 AND sponsor->>'categoria' IN ('master','comum')
      UNION ALL SELECT club_id,'salario_jogadores',
          CASE WHEN club_id=$2 THEN 'salary.player' ELSE 'salary.ai-payroll-group' END,
          (financial_data->>'salario_mensal')::numeric*100
        FROM catalog_players WHERE source_sha256=$1 AND club_id IS NOT NULL
    ), economic_rows AS (
      SELECT category,source_type,cents FROM raw_amounts
        WHERE source_type NOT IN ('salary.ai-payroll-group','revenue.ai-catalog-group')
      UNION ALL
      SELECT category,source_type,sum(cents) FROM raw_amounts
        WHERE source_type IN ('salary.ai-payroll-group','revenue.ai-catalog-group')
        GROUP BY club_id,category,source_type
    ) SELECT category,source_type,'settled' state,count(*)::int rows,sum(cents)::bigint::text cents,
        count(*) FILTER (WHERE cents IS NULL OR cents<=0 OR cents<>trunc(cents))::int invalid
      FROM economic_rows GROUP BY category,source_type ORDER BY 1,2`, [official,club.id]);
    expect(expectedCategories.rows.every(row => row.invalid === 0)).toBe(true);
    const expectedRows = expectedCategories.rows.reduce((sum,row) => sum + row.rows,0);
    expect(finance.rows[0]?.transactions).toBe(expectedRows);
    expect(finance.rows[0]?.obligations).toBe(expectedRows);
    expect(categoryTotals.rows).toEqual(expectedCategories.rows.map(row => ({ category: row.category,
      source_type: row.source_type, state: row.state, rows: row.rows, cents: row.cents })));
    const salaryOracle = await admin.query<{ expected_members: number; actual_members: number;
      detail_rows: number; aggregate_groups: number; individual_groups: number;
      mismatched_clubs: number; invalid_aggregate_groups: number }>(`WITH expected AS (
        SELECT club_id,count(*)::int members,sum(((financial_data->>'salario_mensal')::numeric*100)::bigint) cents
          FROM catalog_players WHERE source_sha256=$3 AND club_id IS NOT NULL AND club_id<>$4
          GROUP BY club_id
      ), detail_totals AS (
        SELECT d.account_id,d.save_id,d.group_obligation_id,count(*)::int detail_count,
          sum(d.amount_cents)::numeric detail_amount
          FROM save_finance_ai_payroll_details d JOIN save_finance_ai_payroll_groups g
            ON g.account_id=d.account_id AND g.save_id=d.save_id AND g.group_obligation_id=d.group_obligation_id
          WHERE d.account_id=$1 AND d.save_id=$2 AND g.category='salario_jogadores' AND g.due_date<=$5::date
          GROUP BY d.account_id,d.save_id,d.group_obligation_id
      ), actual AS (
        SELECT g.club_id,sum(g.expected_count)::int members,sum(g.expected_amount_cents)::numeric cents,
          count(*) FILTER (WHERE g.details_mode='aggregate')::int aggregate_groups,
          count(*) FILTER (WHERE g.details_mode='individual')::int individual_groups,
          coalesce(sum(d.detail_count),0)::int detail_rows,
          count(*) FILTER (WHERE g.details_mode='aggregate' AND coalesce(d.detail_count,0)<>0 OR
            g.details_mode='individual' AND (coalesce(d.detail_count,0)<>g.expected_count OR
              coalesce(d.detail_amount,0)<>g.expected_amount_cents::numeric))::int invalid_detail_groups
          FROM save_finance_ai_payroll_groups g LEFT JOIN detail_totals d
            ON d.account_id=g.account_id AND d.save_id=g.save_id AND d.group_obligation_id=g.group_obligation_id
          WHERE g.account_id=$1 AND g.save_id=$2 AND g.category='salario_jogadores' AND g.due_date<=$5::date
          GROUP BY g.club_id
      ) SELECT
        (SELECT coalesce(sum(members),0)::int FROM expected) expected_members,
        (SELECT coalesce(sum(members),0)::int FROM actual) actual_members,
        (SELECT coalesce(sum(detail_rows),0)::int FROM actual) detail_rows,
        (SELECT coalesce(sum(aggregate_groups),0)::int FROM actual) aggregate_groups,
        (SELECT coalesce(sum(individual_groups),0)::int FROM actual) individual_groups,
        (SELECT count(*)::int FROM expected e FULL JOIN actual a USING(club_id)
          WHERE e.members IS DISTINCT FROM a.members OR e.cents IS DISTINCT FROM a.cents) mismatched_clubs,
        (SELECT coalesce(sum(invalid_detail_groups),0)::int FROM actual) invalid_aggregate_groups`,
      [accountId,context.saveId,official,club.id,monthEnd(state.worldDate)]);
    expect(salaryOracle.rows[0]?.actual_members).toBe(salaryOracle.rows[0]?.expected_members);
    expect(salaryOracle.rows[0]?.detail_rows).toBe(0);
    expect(salaryOracle.rows[0]?.aggregate_groups).toBeGreaterThan(0);
    expect(salaryOracle.rows[0]?.individual_groups).toBe(0);
    expect(salaryOracle.rows[0]?.mismatched_clubs).toBe(0);
    expect(salaryOracle.rows[0]?.invalid_aggregate_groups).toBe(0);
    const aggregateGroup = await admin.query<{ club_id: string; group_obligation_id: string;
      expected_count: number; amount_cents: string }>(`SELECT club_id,group_obligation_id,expected_count,
        expected_amount_cents::text amount_cents FROM save_finance_ai_payroll_groups
       WHERE account_id=$1 AND save_id=$2 AND details_mode='aggregate' AND category='salario_jogadores'
         AND due_date<=$3::date ORDER BY club_id LIMIT 1`,
      [accountId,context.saveId,monthEnd(state.worldDate)]);
    const group = aggregateGroup.rows[0];
    expect(group).toBeDefined();
    const aggregatePage = await composition.financeApplication.aiPayrollDetails(context,group!.club_id,
      group!.group_obligation_id,1,50);
    expect(aggregatePage).toMatchObject({ detailsMode: 'aggregate', total: group!.expected_count,
      amountCents: group!.amount_cents, details: [] });
    const revenueOracle = await admin.query<{ expected_members: number; actual_members: number;
      mismatched_clubs: number; duplicate_origins: number }>(`WITH raw AS (
        SELECT id club_id,'direitos_tv' category,
          ((financial_data->'televisao'->>'valor_mensal')::numeric*100)::bigint cents
          FROM catalog_clubs WHERE source_sha256=$3 AND id<>$4
        UNION ALL SELECT c.id,'patrocinio',((sponsor->>'valor_mensal')::numeric*100)::bigint
          FROM catalog_clubs c CROSS JOIN LATERAL jsonb_array_elements(c.financial_data->'patrocinios_iniciais') sponsor
          WHERE c.source_sha256=$3 AND c.id<>$4 AND sponsor->>'categoria' IN ('master','comum')
      ), expected AS (
        SELECT club_id,category,count(*)::int members,sum(cents) cents FROM raw GROUP BY club_id,category
      ), actual AS (
        SELECT g.club_id,d.category,count(*)::int members,sum(d.amount_cents) cents
          FROM save_finance_ai_revenue_groups g JOIN save_finance_ai_revenue_details d
            ON d.account_id=g.account_id AND d.save_id=g.save_id AND d.group_obligation_id=g.group_obligation_id
          WHERE g.account_id=$1 AND g.save_id=$2 AND g.due_date<=$5::date GROUP BY g.club_id,d.category
      ) SELECT
        (SELECT count(*)::int FROM raw) expected_members,
        (SELECT count(*)::int FROM save_finance_ai_revenue_details d JOIN save_finance_ai_revenue_groups g
          ON g.account_id=d.account_id AND g.save_id=d.save_id AND g.group_obligation_id=d.group_obligation_id
          WHERE d.account_id=$1 AND d.save_id=$2 AND g.due_date<=$5::date) actual_members,
        (SELECT count(*)::int FROM expected e FULL JOIN actual a USING(club_id,category)
          WHERE e.members IS DISTINCT FROM a.members OR e.cents IS DISTINCT FROM a.cents) mismatched_clubs,
        (SELECT count(*)::int FROM (SELECT source_type,source_id,installment_number
          FROM save_finance_ai_revenue_details d JOIN save_finance_ai_revenue_groups g
            ON g.account_id=d.account_id AND g.save_id=d.save_id AND g.group_obligation_id=d.group_obligation_id
          WHERE d.account_id=$1 AND d.save_id=$2 AND g.due_date<=$5::date
          GROUP BY 1,2,3 HAVING count(*)>1) x) duplicate_origins`,
      [accountId,context.saveId,official,club.id,monthEnd(state.worldDate)]);
    expect(revenueOracle.rows[0]?.actual_members).toBe(revenueOracle.rows[0]?.expected_members);
    expect(revenueOracle.rows[0]?.mismatched_clubs).toBe(0);
    expect(revenueOracle.rows[0]?.duplicate_origins).toBe(0);
    const ledgerIntegrity = await admin.query(`SELECT count(*)::int rows,sum(amount_cents)::text total,
      count(DISTINCT club_id)::int clubs FROM save_finance_entries WHERE account_id=$1 AND save_id=$2`, [accountId,context.saveId]);
    expect(ledgerIntegrity.rows[0]?.total).toBe("0");
    const unbalanced = await admin.query(`SELECT transaction_id FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
      GROUP BY transaction_id HAVING sum(amount_cents)<>0`, [accountId,context.saveId]);
    expect(unbalanced.rows).toHaveLength(0);
    const reconciledClubs = await admin.query(`WITH movements AS (
      SELECT club_id,CASE WHEN direction='receivable' THEN amount_cents ELSE -amount_cents END cents
        FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled'
      UNION ALL SELECT counterparty_id,CASE WHEN direction='payable' THEN amount_cents ELSE -amount_cents END
        FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled' AND counterparty_type='club'
    ), expected AS (SELECT club_id,sum(cents) cents FROM movements GROUP BY club_id),
    actual AS (SELECT club_id,sum(amount_cents) cents FROM save_finance_entries
      WHERE account_id=$1 AND save_id=$2 AND account_code='cash' GROUP BY club_id)
    SELECT coalesce(e.club_id,a.club_id) club_id,coalesce(e.cents,0)::text expected,coalesce(a.cents,0)::text actual
      FROM expected e FULL JOIN actual a USING(club_id) ORDER BY 1`, [accountId,context.saveId]);
    expect(reconciledClubs.rows.length).toBeGreaterThan(0);
    for (const row of reconciledClubs.rows) expect(row.actual).toBe(row.expected);
    const metadata = await admin.query(`SELECT source_sha256,world_base_version,rules_version,encode(random_seed,'hex') seed
      FROM save_worlds WHERE account_id=$1 AND save_id=$2`, [accountId,context.saveId]);
    probes.push({ model: club.calendar_type, saveId: context.saveId, clubId: club.id, worldDate: club.world_date,
      categoryTotals: categoryTotals.rows, expectedCategories: expectedCategories.rows,
      salaryOracle: salaryOracle.rows[0], revenueOracle: revenueOracle.rows[0],
      ledgerIntegrity: ledgerIntegrity.rows[0], metadata: metadata.rows[0],
      reconciledClubs: reconciledClubs.rows,
      nextCommitment: state.nextCommitment, selectedClubScheduledMatches: count.rows[0]?.n,
      creationMs, monthlyTotalMs: monthMs + rolloverMs, completedDate: after.worldDate, jobStatus: after.job?.status,
      elapsedMs: Math.round(performance.now()-started), finance: { ...finance.rows[0], cashCents: overview?.summary.cashCents } });
    await writeFile(resolve(output, "oficial-anual-cruzado.json"), JSON.stringify({
      at: new Date().toISOString(), clusterId: identity.rows[0]?.id, catalogSha: official, catalogCounts: source.rows[0],
      before: prior.rows[0], probes
    }, null, 2));
  }
  await writeFile(resolve(output, "oficial-anual-cruzado.json"), JSON.stringify({
    at: new Date().toISOString(), clusterId: identity.rows[0]?.id, catalogSha: official, catalogCounts: source.rows[0],
    before: prior.rows[0], probes
  }, null, 2));
}, 600_000);
