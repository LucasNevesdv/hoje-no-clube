import { randomBytes, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { afterAll, expect, it } from "vitest";
import { createPostgresPool } from "../../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readTestDatabaseSettings } from "../../src/shared/config/database-config.js";
import { createBackendComposition } from "../../src/shared/composition.js";

const official = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
const settings = readTestDatabaseSettings();
const admin = createPostgresPool(settings.migratorUrl, 2);
const composition = createBackendComposition("test");
const accounts: string[] = [];
afterAll(async () => {
  try {
    if (accounts.length) await admin.query("DELETE FROM accounts WHERE id=ANY($1::uuid[])", [accounts]);
    const after = await admin.query<{ accounts: number; saves: number; copies: number; players: number; matches: number }>(`SELECT
      (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
      (SELECT count(*)::int FROM save_recovery_copies) copies,
      (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
      (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches`, [official]);
    await writeFile("docs/entregas/evidencias/TASK-024/oficial-anual-cruzado-post.json", JSON.stringify({
      at: new Date().toISOString(), after: after.rows[0]
    }, null, 2));
    expect(after.rows[0]).toEqual({ accounts: 0, saves: 0, copies: 0, players: 78405, matches: 8232 });
  } finally {
    await composition.close();
    await admin.end();
  }
}, 240_000);

it("TASK-024 oficial: calendário anual/cruzado usa base preparada e compromisso real sem fixture de partida", async () => {
  const identity = await admin.query<{ id: string }>("SELECT system_identifier::text AS id FROM pg_control_system()");
  expect(identity.rows[0]?.id).toBe("7719575185206327136");
  const prior = await admin.query<{ accounts: number; saves: number; copies: number }>(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies`);
  expect(prior.rows[0]).toEqual({ accounts: 0, saves: 0, copies: 0 });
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
  for (const [index, club] of clubs.rows.entries()) {
    const started = performance.now();
    const created = await composition.savesApplication.create(accountId, randomUUID(), {
      managerName: `TASK-024 ${club.calendar_type}`, catalogVersion: official, clubId: club.id, slotNumber: index + 1
    });
    const context = { accountId, saveId: created.save.id };
    let ready = false;
    for (let step = 0; step < 80; step += 1) {
      const state = await composition.savesApplication.get(context);
      if (state?.status === "ready") { ready = true; break; }
      await composition.worldInitializationWorker.runStep({ saveId: context.saveId });
    }
    expect(ready).toBe(true);
    const state = await composition.worldAdvance.state(context);
    expect(state.worldDate).toBe(club.world_date);
    expect(state.nextMatch).toBeNull();
    expect(state.nextCommitment).not.toBeNull();
    expect(state.nextCommitment!.date > state.worldDate).toBe(true);
    const count = await admin.query<{ n: number }>(`SELECT count(*)::int AS n FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND state='scheduled'
      AND (home_club_id=$3 OR away_club_id=$3)`, [accountId,context.saveId,club.id]);
    expect(count.rows[0]?.n).toBe(0);
    const request = await composition.worldAdvance.request(context, randomUUID(), BigInt(state.revision));
    expect(request.job?.targetDate).toBe(state.nextCommitment!.date);
    expect(request.noCommitment).toBe(false);
    const first = await composition.worldAdvance.runStep(context.saveId);
    expect(first.claimed).toBe(true);
    expect((await composition.worldAdvance.state(context)).worldDate).toBe(club.world_date);
    let steps = 1;
    let terminal = false;
    for (; steps < 6000; steps += 1) {
      const stepStarted = performance.now();
      const work = await composition.worldAdvance.runStep(context.saveId);
      expect(work.claimed).toBe(true);
      if (steps > 0 && steps % 100 === 0) process.stdout.write(`TASK-024 ${club.calendar_type} step=${steps} status=${work.status} elapsedMs=${Math.round(performance.now()-stepStarted)}\n`);
      if (work.status === "completed" || work.status === "manual_stop") { terminal = true; break; }
    }
    expect(terminal).toBe(true);
    const after = await composition.worldAdvance.state(context);
    expect(after.job?.status).toBe("completed");
    expect(after.worldDate).toBe(state.nextCommitment!.date);
    const finance = await admin.query<{ opening: string; cash_delta: string; transactions: number; obligations: number; future_events: number; duplicate_origins: number }>(`SELECT
      COALESCE((SELECT opening_balance_cents::text FROM save_finance_openings WHERE account_id=$1 AND save_id=$2 AND club_id=$3),
        (SELECT balance_cents::text FROM catalog_world_club_base WHERE source_sha256=$4 AND projection_version=1 AND club_id=$3)) AS opening,
      (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND account_code='cash') AS cash_delta,
      (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
      (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
      (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2 AND effective_game_date>(SELECT world_date FROM saves WHERE id=$2)) AS future_events,
      (SELECT count(*)::int FROM (SELECT source_type,source_id,installment_number FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
        GROUP BY source_type,source_id,installment_number HAVING count(*)>1) duplicates) AS duplicate_origins`, [accountId,context.saveId,club.id,official]);
    expect(finance.rows[0]?.future_events).toBe(0);
    expect(finance.rows[0]?.duplicate_origins).toBe(0);
    expect(finance.rows[0]?.transactions).toBeGreaterThan(0);
    expect(finance.rows[0]?.obligations).toBeGreaterThan(0);
    const overview = await composition.financeApplication.overview(context,club.id,"month","summary");
    expect(overview?.summary.cashCents).toBe((BigInt(finance.rows[0]!.opening)+BigInt(finance.rows[0]!.cash_delta)).toString());
    probes.push({ model: club.calendar_type, saveId: context.saveId, clubId: club.id, worldDate: club.world_date,
      nextCommitment: state.nextCommitment, selectedClubScheduledMatches: count.rows[0]?.n,
      totalSteps: steps, completedDate: after.worldDate, jobStatus: after.job?.status,
      elapsedMs: Math.round(performance.now()-started), finance: { ...finance.rows[0], cashCents: overview?.summary.cashCents } });
    await writeFile("docs/entregas/evidencias/TASK-024/oficial-anual-cruzado.json", JSON.stringify({
      at: new Date().toISOString(), clusterId: identity.rows[0]?.id, catalogSha: official, catalogCounts: source.rows[0],
      before: prior.rows[0], probes
    }, null, 2));
  }
  await writeFile("docs/entregas/evidencias/TASK-024/oficial-anual-cruzado.json", JSON.stringify({
    at: new Date().toISOString(), clusterId: identity.rows[0]?.id, catalogSha: official, catalogCounts: source.rows[0],
    before: prior.rows[0], probes
  }, null, 2));
}, 600_000);
