import pg from 'pg';
import process from 'node:process';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createBackendComposition } from '../../../../backend/src/shared/composition.ts';
import { PostgresSaveRecovery } from '../../../../backend/src/modules/save-context/infrastructure/postgres/postgres-save-recovery.ts';

const expectedCluster = '7719575185206327136';
const fixture = '54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const db = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 2 });
const composition = createBackendComposition('test');
let resumedComposition;
const createdAccounts = [];
const createdCopies = [];
const target = process.argv[2] ?? '2027-01-21';
const label = process.argv[3] ?? 'qa-adversarial';
if (!/^202[78]-(0[1-9]|1[0-2])-\d{2}$/.test(target) || !/^[a-z0-9-]+$/.test(label)) throw new Error('Invalid QA arguments');
const expectedDays = Math.round((Date.parse(`${target}T00:00:00Z`) - Date.parse('2027-01-01T00:00:00Z')) / 86_400_000);
const evidence = { at: new Date().toISOString(), target, checks: [], saves: [] };
function check(condition, label, detail = {}) {
  evidence.checks.push({ label, passed: Boolean(condition), ...detail });
  if (!condition) throw new Error(`QA check failed: ${label}`);
}
async function snapshot() {
  const { rows: [row] } = await db.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) official_matches,
    (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active_catalog`, [official]);
  return row;
}
try {
  const { rows: [identity] } = await db.query(`SELECT current_database() db,current_user role,
    inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster`);
  check(identity.cluster === expectedCluster && identity.db === 'gestor_futebol_test' &&
    identity.role === 'futebas_migrator' && identity.port === 5433, 'qa-identity', identity);
  const before = await snapshot();
  evidence.before = before;
  check(before.accounts === 0 && before.saves === 0 && before.copies === 0, 'qa-empty-before', before);
  check(before.official_players === 78405 && before.official_matches === 8232 && before.active_catalog === fixture,
    'qa-catalog-before', before);

  const login = `qa024_${randomUUID().replaceAll('-','')}`;
  await composition.authApplication.createInitialAccount(login, `${randomBytes(24).toString('base64url')}A7!`);
  const { rows: [owner] } = await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login]);
  check(Boolean(owner?.account_id), 'created-account');
  createdAccounts.push(owner.account_id);
  const contexts = [];
  for (const [clubId, slot] of [['fixture-club-northvale',1],['fixture-club-eastfield',2]]) {
    const result = await composition.savesApplication.create(owner.account_id, randomUUID(), {
      managerName: `QA TASK024 ${slot}`, catalogVersion: fixture, clubId, slotNumber: slot
    });
    const context = { accountId: owner.account_id, saveId: result.save.id };
    contexts.push(context);
    for (let i = 0; i < 80; i++) {
      if ((await composition.savesApplication.get(context))?.status === 'ready') break;
      await composition.worldInitializationWorker.runStep({ saveId: context.saveId });
    }
    check((await composition.savesApplication.get(context))?.status === 'ready', `save-${slot}-ready`);
  }
  const [a,b] = contexts;
  const first = await composition.worldAdvance.state(a);
  const untouchedBefore = await composition.worldAdvance.state(b);
  check(first.worldDate === '2027-01-01', 'initial-date-a', { actual: first.worldDate });
  const key = randomUUID();
  const requested = await composition.worldAdvance.requestUntilForTest(a,key,BigInt(first.revision),target);
  const recovery = label.startsWith('qa-recovery') ? new PostgresSaveRecovery(db) : null;
  if (recovery) {
    let blocked = false;
    try { await recovery.copy(a.saveId,`qa024-active-${randomUUID()}`); }
    catch (error) { blocked = /Aguarde a conclusão/.test(String(error?.message)); }
    check(blocked,'copy-blocked-while-world-job-active');
  }
  const replay = await composition.worldAdvance.requestUntilForTest(a,key,BigInt(first.revision),target);
  check(requested.job?.id === replay.job?.id && replay.replayed, 'same-key-replays-same-job');
  let secondKeyConflict = false;
  try { await composition.worldAdvance.requestUntilForTest(a,randomUUID(),BigInt(first.revision),target); }
  catch (error) { secondKeyConflict = error?.code === 'ADVANCE_ALREADY_RUNNING'; }
  check(secondKeyConflict, 'different-key-cannot-create-second-active-job');
  if (recovery) {
    let checkpoint,checkpointSteps=0;
    for(;checkpointSteps<30;checkpointSteps++){
      const step=await composition.worldAdvance.runStep(a.saveId);
      check(step.claimed,`checkpoint-step-${checkpointSteps}-claimed`);
      ({rows:[checkpoint]}=await db.query(`SELECT s.world_date::text confirmed_date,j.processing_date::text processing_date,
        j.cursor_date::text cursor_date,j.status FROM save_world_advance_jobs j JOIN saves s ON s.account_id=j.account_id AND s.id=j.save_id
        WHERE j.account_id=$1 AND j.save_id=$2`,[a.accountId,a.saveId]));
      if(checkpoint?.processing_date==='2027-01-02')break;
    }
    check(checkpoint.confirmed_date === '2027-01-01' && checkpoint.cursor_date === '2027-01-01' &&
      checkpoint.processing_date === '2027-01-02','durable-inflight-checkpoint',checkpoint);
    resumedComposition = createBackendComposition('test');
    evidence.restart = { checkpoint, checkpointSteps:checkpointSteps+1,newComposition: true };
  }
  let activeSteps = 0;
  for (; activeSteps < 1500; activeSteps++) {
    const runner = resumedComposition ?? composition;
    const pair = await Promise.allSettled([runner.worldAdvance.runStep(a.saveId),runner.worldAdvance.runStep(a.saveId)]);
    for (const item of pair) if (item.status === 'rejected') throw item.reason;
    const state = await composition.worldAdvance.state(a);
    if (state.job?.status === 'completed' || state.job?.status === 'manual_stop') break;
  }
  const finished = await composition.worldAdvance.state(a);
  check(finished.job?.status === 'completed' && finished.worldDate === target, 'target-completion',
    { status: finished.job?.status, actual: finished.worldDate, attempts: activeSteps });
  const consistent = await db.query(`SELECT s.world_date::text save_date,w.world_date::text world_date,
    (SELECT count(*)::int FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id) jobs,
    (SELECT count(*)::int FROM events WHERE account_id=s.account_id AND save_id=s.id AND event_type='world.date-advanced') days,
    (SELECT count(*)::int FROM (SELECT source_type,source_id,installment_number FROM save_finance_obligations
       WHERE account_id=s.account_id AND save_id=s.id GROUP BY 1,2,3 HAVING count(*)>1) x) duplicate_obligations
    FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
    WHERE s.account_id=$1 AND s.id=$2`, [a.accountId,a.saveId]);
  const row = consistent.rows[0];
  check(row.save_date === target && row.world_date === target && row.jobs === 1 && row.days === expectedDays && row.duplicate_obligations === 0,
    'db-consistency-target-days', row);
  const { rows: finances } = await db.query(`SELECT settled_game_date::text date,source_type,count(*)::int count,
      sum(amount_cents)::text amount_cents
    FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled'
    GROUP BY settled_game_date,source_type ORDER BY settled_game_date,source_type`, [a.accountId,a.saveId]);
  evidence.finances = finances;
  check(finances.every(x => x.date <= target), 'no-future-settlements', { finances });
  const { rows: [money] } = await db.query(`SELECT
    COALESCE((SELECT opening_balance_cents::text FROM save_finance_openings
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3),
      (SELECT balance_cents::text FROM catalog_world_club_base WHERE source_sha256=$4
        AND projection_version=1 AND club_id=$3)) opening_cents,
    (SELECT COALESCE(sum(amount_cents),0)::text FROM save_finance_entries
      WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND account_code='cash') cash_delta_cents,
    (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) transactions`,
    [a.accountId,a.saveId,'fixture-club-northvale',fixture]);
  const overview = await composition.financeApplication.overview(a,'fixture-club-northvale','month','summary');
  evidence.cash = { ...money, overview_cents: overview?.summary.cashCents };
  check(BigInt(money.opening_cents) + BigInt(money.cash_delta_cents) === BigInt(overview.summary.cashCents),
    'cash-reconciles-with-ledger', evidence.cash);
  if (target >= '2027-07-01') {
    const { rows: alerts } = await db.query(`SELECT occurrence_id,threshold_date::text threshold_date,
      ends_on::text ends_on,created_game_date::text created_game_date,active
      FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2
      ORDER BY occurrence_id,threshold_date`, [a.accountId,a.saveId]);
    evidence.alerts = alerts;
    check(alerts.length > 0 && alerts.every(x => x.created_game_date === x.threshold_date && x.created_game_date <= target),
      'alert-at-six-month-threshold', { alerts });
    if (label.startsWith('qa-expired-alert')) {
      check(alerts.filter(x => x.ends_on <= target && x.active).length === 0,
        'expired-contract-alert-not-active',{expiredActive:alerts.filter(x => x.ends_on <= target && x.active)});
    }
  }
  const untouchedAfter = await composition.worldAdvance.state(b);
  check(untouchedAfter.worldDate === untouchedBefore.worldDate && untouchedAfter.revision === untouchedBefore.revision && !untouchedAfter.job,
    'save-isolation', { before: untouchedBefore.worldDate, after: untouchedAfter.worldDate });
  const replayAfter = await composition.worldAdvance.requestUntilForTest(a,key,BigInt(first.revision),target);
  check(replayAfter.replayed && replayAfter.job?.id === requested.job.id, 'lost-response-replay-after-completion');
  if (label === 'qa-alert-cross') {
    const beforeAlerts = (await db.query('SELECT count(*)::int n FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2',
      [a.accountId,a.saveId])).rows[0].n;
    check(beforeAlerts === 0,'no-alert-before-threshold',{count:beforeAlerts});
    const nextState = await composition.worldAdvance.state(a);
    const crossing = await composition.worldAdvance.requestUntilForTest(a,randomUUID(),BigInt(nextState.revision),'2027-07-10');
    check(Boolean(crossing.job),'twenty-day-crossing-request');
    let crossingSteps = 0;
    for (; crossingSteps < 200; crossingSteps++) {
      const work = await composition.worldAdvance.runStep(a.saveId);
      if (work.status === 'completed') break;
    }
    const crossedState = await composition.worldAdvance.state(a);
    check(crossedState.worldDate === '2027-07-10' && crossedState.job?.status === 'completed',
      'twenty-day-crossing-completed',{date:crossedState.worldDate,steps:crossingSteps});
    const { rows: alerts } = await db.query(`SELECT occurrence_id,threshold_date::text threshold_date,
      created_game_date::text created_game_date FROM save_contract_expiry_alerts
      WHERE account_id=$1 AND save_id=$2 ORDER BY occurrence_id`,[a.accountId,a.saveId]);
    check(alerts.length === 1 && alerts[0].threshold_date === '2027-07-01' && alerts[0].created_game_date === '2027-07-01',
      'alert-not-lost-in-twenty-day-jump',{alerts});
    evidence.crossing = { from:target, to:'2027-07-10', steps:crossingSteps,alerts };
  }
  if (recovery) {
    const destination = `qa024-complete-${randomUUID()}`;
    const copied = await recovery.copy(a.saveId,destination);
    createdCopies.push(copied.id);
    check(copied.usable === true,'completed-save-copy-usable',{diagnostics:copied.diagnostics});
    const snapshot = await recovery.loadCopy(destination);
    check(snapshot.save.world_date === target && !('save_world_advance_jobs' in snapshot.tables),
      'copy-has-confirmed-date-without-live-job',{date:snapshot.save.world_date,tableCount:Object.keys(snapshot.tables).length});
    evidence.recovery = { copyUsable:copied.usable,worldDate:snapshot.save.world_date,
      hasActiveJobTable:'save_world_advance_jobs' in snapshot.tables };
    if (label === 'qa-recovery-alerts') {
      const liveAlerts=(await db.query(`SELECT occurrence_id,term_key,threshold_date::text,ends_on::text,created_game_date::text,active
        FROM save_contract_expiry_alerts WHERE account_id=$1 AND save_id=$2 ORDER BY occurrence_id,term_key`,
      [a.accountId,a.saveId])).rows;
      const copiedAlerts=snapshot.tables.save_contract_expiry_alerts ?? [];
      const liveFinance=(await db.query(`SELECT count(*)::int entries,COALESCE(sum(amount_cents),0)::text amount_cents
        FROM save_finance_entries WHERE account_id=$1 AND save_id=$2`,[a.accountId,a.saveId])).rows[0];
      const copiedFinance=snapshot.tables.save_finance_entries ?? [];
      evidence.recovery.alerts={live:liveAlerts.length,copied:copiedAlerts.length,
        activeLive:liveAlerts.filter(x=>x.active).length,activeCopied:copiedAlerts.filter(x=>x.active).length};
      evidence.recovery.finance={live:liveFinance,copiedEntries:copiedFinance.length,
        copiedAmountCents:copiedFinance.reduce((sum,row)=>sum+BigInt(String(row.amount_cents)),0n).toString()};
      check(liveAlerts.length>0&&copiedAlerts.length===liveAlerts.length&&
        liveAlerts.every(x=>copiedAlerts.some(y=>y.occurrence_id===x.occurrence_id&&y.term_key===x.term_key&&
          y.threshold_date===x.threshold_date&&y.ends_on===x.ends_on&&y.created_game_date===x.created_game_date&&y.active===x.active))&&
        liveFinance.entries>0&&copiedFinance.length===liveFinance.entries&&evidence.recovery.finance.copiedAmountCents===liveFinance.amount_cents,
      'copy-preserves-alerts-and-finance',evidence.recovery);
      const wrongOwner=randomUUID();
      const changed=await db.query(`UPDATE save_recovery_copies SET snapshot=jsonb_set(snapshot,
        ARRAY['tables','save_contract_expiry_alerts','0','account_id'],to_jsonb($2::text),false)
        WHERE id=$1 AND destination=$3`,[copied.id,wrongOwner,destination]);
      check(changed.rowCount===1,'corrupted-only-own-qa-copy');
      let rejected=false;
      try{await recovery.loadCopy(destination);}catch{rejected=true;}
      evidence.recovery.corruption={field:'save_contract_expiry_alerts[0].account_id',rejected};
      check(rejected,'corrupted-alert-owner-copy-rejected',evidence.recovery.corruption);
    }
  }
  evidence.saves = [{ saveId: a.saveId, target, result: row, steps: activeSteps },
    { saveId: b.saveId, worldDate: untouchedAfter.worldDate, revision: untouchedAfter.revision }];
} finally {
  try {
    if (createdCopies.length) await db.query('DELETE FROM save_recovery_copies WHERE id=ANY($1::uuid[])',[createdCopies]);
    if (createdAccounts.length) await db.query('DELETE FROM accounts WHERE id=ANY($1::uuid[])', [createdAccounts]);
    const after = await snapshot();
    evidence.after = after;
    evidence.cleanupPassed = after.accounts === 0 && after.saves === 0 && after.copies === 0 &&
      after.official_players === 78405 && after.official_matches === 8232 && after.active_catalog === fixture;
    await writeFile(`docs/entregas/evidencias/TASK-024/${label}.json`, `${JSON.stringify(evidence,null,2)}\n`);
    if (!evidence.cleanupPassed) process.exitCode = 1;
  } finally {
    if (resumedComposition) await resumedComposition.close();
    await composition.close();
    await db.end();
  }
}
