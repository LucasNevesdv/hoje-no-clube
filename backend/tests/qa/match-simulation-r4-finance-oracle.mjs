import assert from "node:assert/strict";
import console from "node:console";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { URL } from "node:url";
import pg from "pg";
import { readFinanceReceipts } from "./match-simulation-r4-finance-receipts.mjs";

const official = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
const knownClusters = new Map([
  ["55457", "7724722903133410308"],
  ["55458", "7724723439810978440"],
  ["55462", "7724765022509676644"]
]);

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value) + "\n", { flag: "wx", mode: 0o600 });
}

function digest(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

async function snapshot(client, item, gameDate, component) {
  assert.match(item.login, /^qa_t029_clock_[a-f0-9]{32}$/);
  assert.match(item.saveId, /^[a-f0-9-]{36}$/);
  const { rows: [owner] } = await client.query(`SELECT s.account_id, s.world_model AS model, s.revision::text,
      w.world_date::text AS date, s.current_club_id AS manager_club,
      encode(w.random_seed,'hex') AS seed, s.world_base_version AS projection
    FROM saves s JOIN save_worlds w ON (w.account_id,w.save_id)=(s.account_id,s.id)
    JOIN account_credentials a ON a.account_id=s.account_id
    WHERE s.id=$1 AND a.login_normalized=$2 AND s.lifecycle_state='ready' AND s.catalog_version_sha256=$3`,
  [item.saveId, item.login, official]);
  assert(owner, `Carreira oficial descartável ausente, passagem ${item.trial}`);
  const { account_id: account, ...state } = owner;
  assert.equal(state.date, gameDate);
  assert.equal(state.seed, "2a".repeat(32));
  const scope = [account, item.saveId];
  if (component === "receipts") return { trial: item.trial, state, receipts: await readFinanceReceipts(client, ...scope) };
  const query = async sql => (await client.query(sql, scope)).rows;
  if (component === "openings") {
    const openings = await query(`SELECT club_id, source_sha256, opening_balance_cents, opening_source, source_reference
      FROM save_finance_openings WHERE account_id=$1 AND save_id=$2 ORDER BY club_id COLLATE "C"`);
    return { trial: item.trial, state, openings };
  }
  const clubs = await query(`SELECT c.id AS club,
      COALESCE(o.opening_balance_cents, s1.balance_cents,
        (v.field_overrides->>'balanceCents')::bigint, b.balance_cents)::text AS opening,
      o.opening_source AS materialized_opening
    FROM saves s JOIN catalog_clubs c ON c.source_sha256=s.catalog_version_sha256
    LEFT JOIN save_finance_openings o ON (o.account_id,o.save_id,o.club_id)=(s.account_id,s.id,c.id)
    LEFT JOIN save_world_clubs s1 ON (s1.account_id,s1.save_id,s1.club_id)=(s.account_id,s.id,c.id) AND s.world_model=1
    LEFT JOIN catalog_world_club_base b ON (b.source_sha256,b.projection_version,b.club_id)=
      (c.source_sha256,s.world_base_version,c.id) AND s.world_model=2
    LEFT JOIN save_world_club_overrides v ON (v.account_id,v.save_id,v.club_id)=(s.account_id,s.id,c.id) AND s.world_model=2
    WHERE s.account_id=$1 AND s.id=$2 ORDER BY c.id COLLATE "C"`);
  assert.equal(clubs.length, 3326);
  assert(clubs.some(row => row.club === state.manager_club));
  const postings = await query(`SELECT club_id AS club, competence::text, due_date::text AS due,
      posted_game_date::text AS posted, tv_cents AS tv, sponsor_cents AS sponsor,
      player_salary_cents AS salary_player, staff_salary_cents AS salary_staff,
      player_paid_override_cents AS override_player, staff_paid_override_cents AS override_staff,
      paid_player_salary_cents AS paid_player, paid_staff_salary_cents AS paid_staff,
      cash_delta_cents AS cash, tv_count, sponsor_count, player_salary_count, staff_salary_count
    FROM save_finance_ai_daily_postings WHERE account_id=$1 AND save_id=$2
    ORDER BY club_id COLLATE "C",competence,due_date`);
  const late = await query(`SELECT club_id AS club, competence::text, due_date::text AS due,
      category, payment_date::text AS paid, amount_cents AS cents
    FROM save_finance_ai_late_settlements WHERE account_id=$1 AND save_id=$2
    ORDER BY club_id COLLATE "C",competence,due_date,category COLLATE "C",payment_date`);
  const obligations = await query(`SELECT club_id AS club, due_date::text AS due, source_type, source_id,
      installment_number AS installment, origin_fingerprint, counterparty_type, counterparty_id,
      beneficiary_id, beneficiary_sort_key, direction, category, amount_cents AS cents,
      state, created_game_date::text AS created, settled_game_date::text AS paid
    FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2
    ORDER BY club_id COLLATE "C",due_date,source_type COLLATE "C",source_id COLLATE "C",installment_number`);
  const movements = await query(`SELECT e.club_id AS club,t.game_date::text AS date,t.transaction_type AS type,
      e.account_code,e.counterparty_club_id,e.amount_cents AS cents,
      t.source_type,COALESCE(o.source_id,t.source_id) AS source_id,o.source_type AS obligation_source_type,
      o.installment_number AS installment
    FROM save_finance_entries e JOIN save_finance_transactions t USING(account_id,save_id,transaction_id)
    LEFT JOIN save_finance_obligations o ON (o.account_id,o.save_id,o.settlement_transaction_id)=
      (t.account_id,t.save_id,t.transaction_id)
    WHERE e.account_id=$1 AND e.save_id=$2
    ORDER BY e.club_id COLLATE "C",t.game_date,t.transaction_type COLLATE "C",e.account_code COLLATE "C",
      e.counterparty_club_id COLLATE "C",e.amount_cents,t.source_type COLLATE "C",7,8,9`);
  const alerts = await query(`SELECT club_id AS club,game_date::text AS date,state,
      due_cents,cash_cents,shortfall_cents
    FROM save_finance_obligation_alerts WHERE account_id=$1 AND save_id=$2
    ORDER BY club_id COLLATE "C",game_date`);
  const history = await query(`SELECT club_id AS club,epoch,effective_game_date::text AS date
    FROM save_controlled_club_history WHERE account_id=$1 AND save_id=$2 ORDER BY epoch`);
  const violations = await query(`SELECT
    (SELECT count(*)::int FROM (SELECT transaction_id FROM save_finance_entries
      WHERE account_id=$1 AND save_id=$2 GROUP BY transaction_id HAVING sum(amount_cents)<>0) bad) AS unbalanced,
    (SELECT count(*)::int FROM events e WHERE e.account_id=$1 AND e.save_id=$2 AND e.event_type LIKE 'finance.%'
      AND NOT EXISTS (SELECT 1 FROM event_outbox o
        WHERE (o.account_id,o.save_id,o.event_id)=(e.account_id,e.save_id,e.event_id))) AS missing_outbox,
    (SELECT count(*)::int FROM save_finance_ai_daily_postings p JOIN events e USING(account_id,save_id,event_id)
      WHERE p.account_id=$1 AND p.save_id=$2 AND (e.event_type<>'finance.ai-monthly-posted'
        OR e.effective_game_date<>p.posted_game_date)) AS wrong_posting_event`);
  assert.deepEqual(violations, [{ unbalanced: 0, missing_outbox: 0, wrong_posting_event: 0 }]);
  for (const posting of postings) {
    const player = BigInt(posting.override_player ?? posting.salary_player);
    const staff = BigInt(posting.override_staff ?? posting.salary_staff);
    assert.equal(BigInt(posting.paid_player), player);
    assert.equal(BigInt(posting.paid_staff), staff);
    assert.equal(BigInt(posting.cash), BigInt(posting.tv) + BigInt(posting.sponsor) - player - staff);
  }
  return { trial: item.trial, state, clubs, postings, late, obligations, movements, alerts, history };
}

async function capture(port, manifestPath, gameDate, output, component) {
  assert(knownClusters.has(port));
  assert(manifestPath.endsWith(".private.json"));
  assert.match(gameDate, /^\d{4}-\d{2}-\d{2}$/);
  const url = new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
  assert.equal(url.host, `127.0.0.1:${port}`);
  assert.equal(url.username, "futebas_migrator");
  assert.equal(url.pathname, "/gestor_futebol_test");
  url.searchParams.set("options", "-c default_transaction_read_only=on");
  const manifest = readJson(manifestPath);
  assert.equal(manifest.catalogVersion, official);
  const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows: [identity] } = await client.query(`SELECT system_identifier::text AS cluster,
        inet_server_port()::text AS port,current_user AS role,pg_get_userbyid(datdba) AS owner,
        shobj_description(oid,'pg_database') AS marker,current_setting('transaction_read_only') AS read_only
      FROM pg_control_system(), pg_database WHERE datname=current_database()`);
    assert.deepEqual(identity, { cluster: knownClusters.get(port), port, role: "futebas_migrator",
      owner: "futebas_migrator", marker: "futebas:task-004:test", read_only: "on" });
    const scopes = [];
    for (const item of manifest.cases) scopes.push(await snapshot(client, item, gameDate, component));
    assert(scopes.length > 0);
    await client.query("COMMIT");
    const result = { catalog: official, gameDate, cases: scopes };
    writeJson(output, result);
    const counts = component === "receipts" ? { receipts: scopes.map(scope => scope.receipts.commands.length),
      events: scopes.map(scope => scope.receipts.events), settledCents: scopes.map(scope => scope.receipts.settledCents) }
      : component === "openings" ? { openings: scopes.map(scope => scope.openings.length) }
      : { clubs: scopes.map(scope => scope.clubs.length), obligations: scopes.map(scope => scope.obligations.length),
        postings: scopes.map(scope => scope.postings.length) };
    console.info(JSON.stringify({ date: gameDate, port, trials: scopes.length, ...counts, digest: digest(result) }));
  } finally {
    client.release();
    await pool.end();
  }
}

function clubStatements(scope, competence) {
  assert.match(competence, /^\d{4}-(0[1-9]|1[0-2])-01$/);
  const end = new Date(`${competence}T00:00:00.000Z`);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const next = end.toISOString().slice(0, 10);
  const inMonth = date => date >= competence && date < next;
  const clubs = new Map(scope.clubs.map(club => [club.club, {
    opening: BigInt(club.opening), monthOpening: BigInt(club.opening), cash: BigInt(club.opening),
    credits: 0n, debits: 0n, infrastructureDebt: 0n, tv: 0n, sponsor: 0n, salaryPlayer: 0n,
    salaryStaff: 0n, paidPlayer: 0n, paidStaff: 0n, openPayable: 0n, overduePayable: 0n,
    openReceivable: 0n, overdueReceivable: 0n, scheduled: 0, overdue: 0, settled: 0
  }]));
  function cash(row, date, cents) {
    row.cash += cents;
    if (date < competence) row.monthOpening += cents;
    if (inMonth(date)) {
      if (cents > 0n) row.credits += cents;
      else row.debits -= cents;
    }
  }
  const facts = new Map();
  for (const posting of scope.postings) {
    const row = clubs.get(posting.club);
    const tv = BigInt(posting.tv);
    const sponsor = BigInt(posting.sponsor);
    const paidPlayer = BigInt(posting.override_player ?? posting.salary_player);
    const paidStaff = BigInt(posting.override_staff ?? posting.salary_staff);
    for (const cents of [tv, sponsor, -paidPlayer, -paidStaff]) cash(row, posting.posted, cents);
    const salaryPlayer = BigInt(posting.salary_player);
    const salaryStaff = BigInt(posting.salary_staff);
    if (posting.competence === competence) {
      row.tv += tv;
      row.sponsor += sponsor;
      row.salaryPlayer += salaryPlayer;
      row.salaryStaff += salaryStaff;
      row.paidPlayer += paidPlayer;
      row.paidStaff += paidStaff;
      row.openPayable += salaryPlayer + salaryStaff - paidPlayer - paidStaff;
      if (posting.due < scope.state.date) row.overduePayable += salaryPlayer + salaryStaff - paidPlayer - paidStaff;
    }
    facts.set(JSON.stringify([posting.club, posting.competence, posting.due]), posting);
  }
  for (const payment of scope.late) {
    assert(facts.has(JSON.stringify([payment.club, payment.competence, payment.due])));
    const row = clubs.get(payment.club);
    const cents = BigInt(payment.cents);
    cash(row, payment.paid, -cents);
    if (payment.competence === competence) {
      if (payment.category === "salario_jogadores") row.paidPlayer += cents;
      else row.paidStaff += cents;
      row.openPayable -= cents;
      if (payment.due < scope.state.date) row.overduePayable -= cents;
    }
  }
  for (const entry of scope.movements) {
    const row = clubs.get(entry.club);
    if (entry.account_code === "cash") cash(row, entry.date, BigInt(entry.cents));
    if (entry.account_code === "infrastructure_debt") row.infrastructureDebt -= BigInt(entry.cents);
  }
  for (const obligation of scope.obligations) {
    if (!inMonth(obligation.due)) continue;
    const row = clubs.get(obligation.club);
    const cents = BigInt(obligation.cents);
    row[obligation.state]++;
    if (obligation.state !== "settled") {
      if (obligation.direction === "payable") {
        row.openPayable += cents;
        if (obligation.state === "overdue") row.overduePayable += cents;
      } else {
        row.openReceivable += cents;
        if (obligation.state === "overdue") row.overdueReceivable += cents;
      }
    }
    if (obligation.category === "direitos_tv") row.tv += cents;
    if (obligation.category === "patrocinio") row.sponsor += cents;
    if (obligation.category === "salario_jogadores") {
      row.salaryPlayer += cents;
      if (obligation.paid !== null) row.paidPlayer += cents;
    }
    if (obligation.category === "salario_funcionarios") {
      row.salaryStaff += cents;
      if (obligation.paid !== null) row.paidStaff += cents;
    }
  }
  return Object.fromEntries(clubs);
}

function statements(before, after, competence) {
  assert.equal(before.catalog, after.catalog);
  assert.equal(before.cases.length, after.cases.length);
  return after.cases.map((scope, index) => {
    const initial = before.cases[index];
    assert.equal(initial.trial, scope.trial);
    assert.equal(initial.state.seed, scope.state.seed);
    assert.equal(initial.state.model, scope.state.model);
    const openings = clubStatements(initial, competence);
    const closing = clubStatements(scope, competence);
    const clubs = Object.entries(closing).map(([club, row]) => {
      const beforeRow = openings[club];
      assert(beforeRow);
      assert.equal(row.opening, beforeRow.opening);
      assert(row.openPayable >= 0n && row.openReceivable >= 0n);
      assert(row.overduePayable <= row.openPayable && row.overdueReceivable <= row.openReceivable);
      return { club, ...row, cashBefore: beforeRow.cash, changeDuringTest: row.cash - beforeRow.cash };
    });
    return { trial: scope.trial, managerClub: scope.state.manager_club, clubs };
  });
}

const [action, ...args] = process.argv.slice(2);
if (action === "capture") {
  await capture(...args);
} else if (action === "receipt-capture") {
  await capture(...args, "receipts");
} else if (action === "opening-capture") {
  await capture(...args, "openings");
} else if (action === "compare") {
  const before = readJson(args[0]);
  const after = readJson(args[1]);
  assert.equal(before.catalog, after.catalog);
  assert.equal(before.gameDate, after.gameDate);
  assert.equal(before.cases.length, after.cases.length);
  for (const [index, reference] of before.cases.entries()) {
    const candidate = after.cases[index];
    for (const field of Object.keys(reference)) {
      assert.equal(digest(reference[field]), digest(candidate[field]), `Passagem ${index + 1}, campo ${field}`);
    }
  }
  const counts = before.cases[0]?.receipts ? { receipts: after.cases.map(scope => scope.receipts.commands.length) }
    : before.cases[0]?.openings ? { openings: after.cases.map(scope => scope.openings.length) }
    : { clubs: after.cases.length * 3326 };
  console.info(JSON.stringify({ date: before.gameDate, trials: after.cases.length,
    ...counts, identical: true, digest: digest(after) }));
} else if (action === "statement") {
  const [beforePath, afterPath, competence, output] = args;
  const before = readJson(beforePath);
  const after = readJson(afterPath);
  const result = statements(before, after, competence);
  const encoded = JSON.stringify({ competence, beforeDate: before.gameDate, afterDate: after.gameDate, cases: result },
    (_, value) => typeof value === "bigint" ? value.toString() : value);
  writeFileSync(output, encoded + "\n", { flag: "wx", mode: 0o600 });
  console.info(JSON.stringify({ competence, trials: result.length, clubs: result.length * 3326,
    digest: createHash("sha256").update(encoded).digest("hex") }));
} else {
  throw new Error("Use capture, receipt-capture ou opening-capture PORT MANIFEST DATE OUTPUT, compare REFERENCE CANDIDATE ou statement BEFORE AFTER COMPETENCE OUTPUT");
}
