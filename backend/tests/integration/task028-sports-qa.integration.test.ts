import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  annualEdition, mainCupId, managerClub, opponents, rainMatch, SportsQaFixture, type SportsQaAccount, type SportsQaCareer
} from "../../../frontend/tests/manual/task028-sports-fixture.js";
import type { CalendarResponse, CompetitionsResponse, EditionResponse, SportsSummary } from "../../src/modules/competition-catalog/application/sports-reader.js";
import type { CalendarFixture } from "../../src/modules/competition-catalog/domain/calendar/model.js";

const run = promisify(execFile);
const origin = "http://127.0.0.1:4280";
const startApiProgram = `
  import { createBackendComposition } from './backend/src/shared/composition.ts';
  import { buildServer } from './backend/src/presentation/http/server.ts';
  import { parseApiConfig } from './backend/src/presentation/http/api-config.ts';
  const composition = createBackendComposition('test');
  await composition.verifyRuntimeDatabase();
  const server = buildServer(parseApiConfig({ API_LOG_LEVEL: 'silent', AUTH_ALLOWED_ORIGIN: '${origin}' }),
    composition.application, composition.authApplication, composition.savesApplication,
    composition.catalogApplication, composition.worldStateReader, composition.tacticsApplication,
    composition.financeApplication, composition.worldAdvance, composition.sportsReader);
  process.once('message', async () => {
    await server.close();
    await composition.close();
    process.disconnect();
  });
  process.send(await server.listen({ host: '127.0.0.1', port: 0 }));
`;

async function startApi() {
  const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "--eval", startApiProgram], {
    stdio: ["ignore", "ignore", "inherit", "ipc"], windowsHide: true
  });
  const closed = once(child, "exit");
  try {
    const [url] = await Promise.race([
      once(child, "message", { signal: AbortSignal.timeout(10_000) }),
      closed.then(([code]) => { throw new Error("A API encerrou antes de abrir a porta: " + code); })
    ]);
    if (typeof url !== "string" || !url.startsWith("http://127.0.0.1:")) throw new Error("A API de QA não iniciou em loopback.");
    return {
      url: new URL(url), pid: child.pid,
      async close() {
        if (child.connected) child.send({ type: "shutdown" });
        const [code] = await closed;
        expect(code).toBe(0);
      }
    };
  } catch (error) {
    if (child.exitCode === null) child.kill();
    await closed;
    throw error;
  }
}

async function runWorker(career: SportsQaCareer) {
  const processRun = run(process.execPath, ["--import", "tsx", "backend/src/workers/main.ts", "--target=test",
    "--save-id=" + career.saveId, "--once"], { timeout: 10_000, windowsHide: true });
  const pid = processRun.child.pid;
  const { stdout } = await processRun;
  expect(stdout).toContain("Worker pronto para gestor_futebol_test.");
  expect(stdout).toContain("Worker encerrado");
  return pid;
}

type Api = Awaited<ReturnType<typeof startApi>>;

async function signIn(api: Api, account: SportsQaAccount) {
  const response = await fetch(new URL("/auth/login", api.url), {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ login: account.login, password: account.password })
  });
  expect(response.status).toBe(200);
  await response.json();
  const cookie = response.headers.getSetCookie()[0]?.split(";", 1)[0];
  if (!cookie) throw new Error("O login da conta sintética não abriu sessão.");
  return cookie;
}

async function read<T>(api: Api, cookie: string, career: SportsQaCareer, tail: string): Promise<T> {
  const response = await fetch(new URL(`/saves/${career.saveId}/world/${tail}`, api.url), { headers: { origin, cookie } });
  expect(response.status, tail).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return response.json() as Promise<T>;
}

let qa: SportsQaFixture;
let owner: SportsQaAccount;
beforeAll(async () => {
  qa = await SportsQaFixture.prepare();
  owner = await qa.createAccount();
}, 15_000);
afterAll(async () => qa?.close());

it("TASK-028 R3-01 reconcilia pendência nativa no agendador, no leitor e no HTTP por período civil", async () => {
  const account = await qa.createAccount();
  const career = await qa.createCareer(account, "QA janela de agosto", 1);
  await runWorker(career);
  const api = await startApi();
  try {
    const cookie = await signIn(api, account);
    const august = "calendar?year=2027&month=8&clubId=" + managerClub;
    const original = (await read<CalendarResponse>(api, cookie, career, august)).items.find(item => item.date === rainMatch.date);
    expect(original).toBeDefined();
    expect(await qa.publishCalendar(career, "2027-01-01", false, { startDate: "2027-08-10", endDate: "2027-08-12" }))
      .toMatchObject({ status: "published", revision: 1 });
    expect(await qa.reschedule(career, 1, rainMatch, "2027-08-11", "chuva")).toMatchObject({ revision: 2 });
    expect((await read<CalendarResponse>(api, cookie, career, august)).items).toContainEqual(expect.objectContaining({
      id: original!.id, editionId: original!.editionId, date: "2027-08-11", previousDate: "2027-08-10"
    }));
    expect(await qa.reschedule(career, 2, rainMatch, null, "vistoria")).toMatchObject({ revision: 3 });
    const periods = [
      [2027, 8, "2027-08-01", "2027-09-01", 1], [2027, 9, "2027-09-01", "2027-10-01", 0],
      [2028, 1, "2028-01-01", "2028-02-01", 0], [2040, 8, "2040-08-01", "2040-09-01", 0]
    ] as const;
    for (const [year, month, startDate, endDate, expected] of periods) {
      const domain = await qa.composition.competitionCalendarScheduler.query(career, { period: { startDate, endDate } });
      expect(domain!.pending.map(entry => [entry.fixture.editionId, entry.fixture.matchId]))
        .toEqual(expected ? [[rainMatch.editionId, rainMatch.id]] : []);
      const reader = await qa.composition.sportsReader.calendar(career, { year, month, clubId: managerClub });
      const http = await read<CalendarResponse>(api, cookie, career, "calendar?year=" + year + "&month=" + month + "&clubId=" + managerClub);
      console.info("R3-01", startDate, "esperado/agendador/leitor/http", expected, domain!.pending.length, reader.pendingTotal, http.pendingTotal);
      for (const response of [reader, http]) {
        expect.soft(response.pendingTotal, startDate).toBe(expected);
        expect.soft(response.pending.map(row => [row.editionId, row.id]), startDate)
          .toEqual(expected ? [[original!.editionId, original!.id]] : []);
      }
    }
    const edition = await read<EditionResponse>(api, cookie, career, "competitions/" + original!.editionId);
    expect(edition.pending.map(row => row.id)).toContain(original!.id);
  } finally { await api.close(); }
}, 30_000);

it("TASK-028 R02 R03 janelas inclusivas, fevereiro bissexto, facetas e páginas em publicação persistida", async () => {
  const account = await qa.createAccount();
  const career = await qa.createCareer(account, "QA limites civis", 1);
  const other = await qa.createCareer(account, "QA controle civil", 2);
  await runWorker(career);
  await runWorker(other);
  const otherBefore = await worldFingerprint(other);
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  const matchId = (id: string) => hash(hash(annualEdition) + hash(id));
  function postponed(id: string, start: string | null, end: string | null): CalendarFixture {
    return {
      editionId: annualEdition, matchId: id, competitionId: "annual", phaseId: rainMatch.phaseId, groupId: rainMatch.groupId,
      round: rainMatch.round, leg: 1, venueId: "stadium", homeClubId: rainMatch.home, awayClubId: rainMatch.away,
      window: start && end ? { startDate: start, endDate: end } : null, plannedDate: start, status: "postponed"
    };
  }
  const fixtures = [
    { ...postponed(rainMatch.id, "2027-08-30", "2027-09-01"), plannedDate: rainMatch.date },
    { ...postponed("starts-september", "2027-09-01", "2027-09-03"), homeClubId: opponents[0], awayClubId: managerClub },
    postponed("out-of-month", "2027-08-28", "2027-08-29"),
    postponed("new-year", "2027-12-31", "2028-01-01"),
    postponed("leap-day", "2028-02-29", "2028-02-29"),
    { ...postponed("unknown-window", null, null), homeClubId: opponents[1], awayClubId: "alignment-1-1" }
  ];
  const api = await startApi();
  try {
    const cookie = await signIn(api, account);
    const published = await qa.composition.competitionCalendarScheduler.publish(career, {
      key: randomUUID(), expectedRevision: 0, input: {
        scope: career, worldDate: "2027-01-01", catalogVersion: qa.catalogVersion, fixtures,
        venues: [{ id: "stadium", physicalId: "stadium" }],
        policy: { source: "qa-r3", version: "1", restDays: 0, allowPartial: true, searchBudget: 300 }
      }
    });
    expect(published).toMatchObject({ status: "published", revision: 1 });
    // Concrete membership enumerated independently of the production interval predicate.
    for (const [start, end, expected] of [
      ["2027-08-01", "2027-09-01", [rainMatch.id, "out-of-month"]],
      ["2027-09-01", "2027-10-01", [rainMatch.id, "starts-september"]],
      ["2027-12-01", "2028-01-01", ["new-year"]], ["2028-01-01", "2028-02-01", ["new-year"]],
      ["2028-02-01", "2028-03-01", ["leap-day"]], ["2028-03-01", "2028-04-01", []]
    ] as const) {
      const year = Number(start.slice(0, 4)), month = Number(start.slice(5, 7));
      const domain = await qa.composition.competitionCalendarScheduler.query(career, { clubId: managerClub, period: { startDate: start, endDate: end } });
      expect(domain!.pending.map(item => item.fixture.matchId).sort()).toEqual([...expected].sort());
      const page = await read<CalendarResponse>(api, cookie, career, "calendar?year=" + year + "&month=" + month);
      expect(page.pending.map(row => row.id).sort()).toEqual(expected.map(matchId).sort());
      expect(page.pendingTotal).toBe(expected.length);
      const unknown = await read<CalendarResponse>(api, cookie, career, "calendar?year=" + year + "&month=" + month + "&clubId=alignment-1-1");
      expect(unknown.pending.map(row => row.id)).toEqual([matchId("unknown-window")]);
    }
    const edition = await read<EditionResponse>(api, cookie, career, "competitions/" + hash(annualEdition));
    expect(edition.pending.map(row => row.id).sort()).toEqual(fixtures.map(f => matchId(f.matchId)).sort());
    const native = await qa.pool.query("SELECT match_id FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND edition_id=$3 AND match_id=ANY($4)",
      [career.accountId, career.saveId, annualEdition, fixtures.map(f => f.matchId)]);
    expect(native.rows).toEqual([{ match_id: rainMatch.id }]);
    const path = "calendar?year=2027&month=9&pageSize=1&competitionId=" + hash("annual");
    const get = (tail = "") => read<CalendarResponse>(api, cookie, career, path + tail);
    const [first, second, past, home, away, wrongCompetition] = await Promise.all([
      get(), get("&pendingPage=2"), get("&pendingPage=3"), get("&state=postponed&venue=home"),
      get("&state=postponed&venue=away"),
      read<CalendarResponse>(api, cookie, career, "calendar?year=2027&month=9&competitionId=" + hash(mainCupId))
    ]);
    expect(first).toMatchObject({ total: 1, pendingTotal: 2, competitions: [{ name: "Liga Anual QA" }] });
    expect(first.items[0]?.date).toBe("2027-09-10");
    expect([...first.pending, ...second.pending].map(row => row.id).sort()).toEqual([matchId(rainMatch.id), matchId("starts-september")].sort());
    expect(second).toMatchObject({ pendingPage: 2, pendingTotal: 2 });
    expect(past).toMatchObject({ pending: [], pendingTotal: 2 });
    expect(home).toMatchObject({ total: 0, pendingTotal: 1, pending: [{ id: matchId(rainMatch.id) }] });
    expect(away).toMatchObject({ total: 0, pendingTotal: 1, pending: [{ id: matchId("starts-september") }] });
    expect(wrongCompetition).toMatchObject({ total: 0, pendingTotal: 0 });
    expect(await qa.reschedule(career, 1, rainMatch, "2027-09-01", "campo liberado")).toMatchObject({ status: "published", revision: 2 });
    const resolved = await read<CalendarResponse>(api, cookie, career, "calendar?year=2027&month=9");
    expect(resolved.items.filter(row => row.id === matchId(rainMatch.id))).toMatchObject([{ date: "2027-09-01" }]);
    expect(resolved.pending.map(row => row.id)).toEqual([matchId("starts-september")]);
    expect(await worldFingerprint(other)).toEqual(otherBefore);
  } finally { await api.close(); }
}, 30_000);

it("TASK-028 R04 conserva o índice técnico sem rotular um terceiro encontro ou uma fase desconhecida", async () => {
  const account = await qa.createAccount();
  const career = await qa.createCareer(account, "QA formato de três turnos", 1);
  await runWorker(career);
  await qa.inCareer(career, client => client.query(
    "UPDATE save_world_editions SET definition=jsonb_set(definition,'{edition,phases,0,roundRobin,legsPerPairing}','3') " +
    "WHERE account_id=$1 AND save_id=$2 AND edition_id=$3", [career.accountId, career.saveId, annualEdition]));
  const third: CalendarFixture = {
    editionId: annualEdition, matchId: "qa-terceiro-encontro", competitionId: "annual", phaseId: rainMatch.phaseId,
    groupId: rainMatch.groupId, round: 3, leg: 3, homeClubId: managerClub, awayClubId: opponents[0],
    venueId: "qa-stadium", window: { startDate: "2027-08-01", endDate: "2027-08-03" },
    plannedDate: "2027-08-01", status: "postponed"
  };
  const unknown: CalendarFixture = { ...third, editionId: "qa-edicao-sem-regra", competitionId: "qa-sem-alcance",
    matchId: "qa-jogo-sem-regra", phaseId: "sem-regra", leg: 1 };
  expect(await qa.composition.competitionCalendarScheduler.publish(career, { key: randomUUID(), expectedRevision: 0, input: {
    scope: career, catalogVersion: qa.catalogVersion, worldDate: "2027-01-01", fixtures: [third, unknown],
    venues: [{ id: "qa-stadium", physicalId: "qa-stadium" }],
    policy: { source: "qa-r3", version: "1", restDays: 0, allowPartial: true, searchBudget: 300 }
  } })).toMatchObject({ revision: 1 });
  const labels = await qa.composition.sportsReader.calendar(career, { year: 2027, month: 8 });
  expect(labels.pending).toHaveLength(2);
  for (const fixture of [third, unknown]) {
    const row = labels.pending.find(item => item.phaseId === fixture.phaseId)!;
    expect(row).toMatchObject({ leg: fixture.leg, legKind: null });
    const detail = await qa.composition.sportsReader.match(career, row.editionId, row.id);
    expect(detail.match).toMatchObject({ leg: fixture.leg, legKind: null });
    if (fixture === unknown) expect(detail.competition.scope).toBeNull();
  }
}, 15_000);

it("TASK-028 C03 conserva o jogo remarcado em PostgreSQL depois de reiniciar HTTP e worker, e preserva o save irmão", async () => {
  const a = await qa.createCareer(owner, "QA 028 reinício A", 1);
  const b = await qa.createCareer(owner, "QA 028 reinício B", 2);
  const period = "calendar?year=2027&month=8&clubId=" + managerClub;
  const firstWorker = await runWorker(a);
  await runWorker(b);
  const firstApi = await startApi();
  let oldSnapshot: string;
  let gameId: string;
  try {
    const cookie = await signIn(firstApi, owner);
    const before = await read<CalendarResponse>(firstApi, cookie, a, period);
    const match = before.items.find(item => item.date === "2027-08-10" && item.away?.id === rainMatch.away);
    expect(match).toMatchObject({ home: { id: rainMatch.home }, rescheduled: false });
    gameId = match!.id;
    oldSnapshot = before.context.snapshot;
    const publication = await qa.publishCalendar(a, before.context.worldDate);
    expect(publication).toMatchObject({ status: "published", revision: 1 });
    const moved = await qa.reschedule(a, 1, rainMatch, "2027-08-11", "chuva");
    expect(moved).toMatchObject({ status: "published", revision: 2 });
  } finally { await firstApi.close(); }

  const secondWorker = await runWorker(a);
  expect(secondWorker).not.toBe(firstWorker);
  const reopened = await startApi();
  try {
    expect(reopened.pid).not.toBe(firstApi.pid);
    const cookie = await signIn(reopened, owner);
    const [aData, bData] = await Promise.all([
      read<CalendarResponse>(reopened, cookie, a, period), read<CalendarResponse>(reopened, cookie, b, period)
    ]);
    expect(aData.context).toMatchObject({ saveId: a.saveId, calendarRevision: 2, worldDate: "2027-01-01" });
    expect(aData.context.snapshot).not.toBe(oldSnapshot);
    expect(aData.items.filter(item => item.id === gameId)).toMatchObject([{
      date: "2027-08-11", previousDate: "2027-08-10", reason: "chuva", home: { id: rainMatch.home }, away: { id: rainMatch.away }
    }]);
    expect(bData.context).toMatchObject({ saveId: b.saveId, calendarRevision: 0 });
    expect(bData.items.filter(item => item.id === gameId)).toMatchObject([{ date: "2027-08-10", rescheduled: false }]);
    const revision = await qa.pool.query<{ revision: number }>(
      "SELECT revision FROM save_calendar_publications WHERE account_id=$1 AND save_id=$2 ORDER BY revision DESC LIMIT 1",
      [a.accountId, a.saveId]);
    expect(revision.rows[0]?.revision).toBe(2);
    const stale = await fetch(new URL(`/saves/${a.saveId}/world/${period}&snapshot=${oldSnapshot}`, reopened.url),
      { headers: { origin, cookie } });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: "sports_snapshot_changed" });
    console.info("TASK028_QA_C03 " + JSON.stringify({ apiPids: [firstApi.pid, reopened.pid],
      workerPids: [firstWorker, secondWorker], calendarRevisions: [aData.context.calendarRevision, bData.context.calendarRevision],
      dates: [aData.items.find(item => item.id === gameId)?.date, bData.items.find(item => item.id === gameId)?.date],
      invalidatedSnapshotHttp: stale.status }));
  } finally { await reopened.close(); }
}, 45_000);

it("TASK-028 C13 C15 abre mundo legado e encerra preparação ou remoção sem divulgar projeções", async () => {
  const career = await qa.createCareer(owner, "QA 028 legado", 3);
  await qa.inCareer(career, client => client.query("UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2",
    [career.accountId, career.saveId]));
  const api = await startApi();
  try {
    const cookie = await signIn(api, owner);
    const path = `/saves/${career.saveId}/world/sports-summary`;
    const requestSummary = () => fetch(new URL(path, api.url), { headers: { origin, cookie } });
    const pending = await requestSummary();
    expect(pending.status).toBe(409);
    expect(await pending.json()).toMatchObject({ error: "career_world_not_ready" });
    await runWorker(career);
    const world = await qa.pool.query<{ storage_model: string }>(
      "SELECT storage_model FROM save_worlds WHERE account_id=$1 AND save_id=$2", [career.accountId, career.saveId]);
    expect(world.rows[0]?.storage_model).toBe("snapshot_v1");
    const before = await worldFingerprint(career);
    const sports = await read<SportsSummary>(api, cookie, career, "sports-summary");
    const fixtures = await read<CalendarResponse>(api, cookie, career, "calendar?year=2027");
    expect(sports.context).toMatchObject({ saveId: career.saveId, worldDate: "2027-01-01", calendarRevision: 0 });
    expect(sports.nextMatch?.date).toBe("2027-01-10");
    expect(fixtures.items.some(match => match.id === sports.nextMatch?.id)).toBe(true);
    expect(await worldFingerprint(career)).toEqual(before);
    await qa.composition.savesApplication.delete(career, randomUUID(), BigInt(sports.context.saveRevision), true);
    const removed = await requestSummary();
    expect(removed.status).toBe(404);
    expect(await removed.json()).toEqual({ error: "save_not_found" });
  } finally { await api.close(); }
}, 30_000);

it("TASK-028 C07 conserva os placares e a ordem de desempate entre grupos e fases", async () => {
  const career = await qa.createCareer(owner, "QA 028 fases com critérios", 4);
  await runWorker(career);
  await qa.advance(career, "2027-01-04");
  await runWorker(career);
  const publication = await qa.publishCalendar(career, "2027-01-04", true);
  expect(publication, JSON.stringify(publication.status === "rejected" ? publication : null)).toMatchObject({ status: "published", revision: 1 });
  const api = await startApi();
  try {
    const cookie = await signIn(api, owner);
    const { items: cups } = await read<CompetitionsResponse>(api, cookie, career, "competitions?scope=continental");
    const cup = cups.find(item => item.competitionId === createHash("sha256").update(mainCupId).digest("hex"));
    expect(cup?.editionId).toBeTruthy();
    const edition = "competitions/" + cup!.editionId;
    const [ida, volta] = await Promise.all([1, 2].map(page =>
      read<EditionResponse>(api, cookie, career, edition + "?phaseId=final&round=1&pageSize=1&page=" + page)));
    expect(ida!.items).toMatchObject([{ leg: 1, legKind: "first", home: { id: managerClub }, away: { id: opponents[0] } }]);
    expect(volta!.items).toMatchObject([{ leg: 2, legKind: "second", home: { id: opponents[0] }, away: { id: managerClub },
      result: { penalties: { homeGoals: 5, awayGoals: 4 } } }]);
    expect(ida!.ties[0]).toMatchObject({ aggregate: { firstGoals: 2, secondGoals: 2 }, winner: { id: opponents[0] } });
    const partial = await read<EditionResponse>(api, cookie, career, edition + "?phaseId=partial&groupId=incomplete");
    expect(partial.items.map(item => item.result)).toEqual([{ homeGoals: 1, awayGoals: 0 }, { homeGoals: 3, awayGoals: 0 }]);
    expect(partial.tables[0]?.rows.map(row => [row.club.id, row.position, row.points, row.goalDifference])).toEqual([
      [opponents[0], 1, 3, 2], [managerClub, 2, 3, 1], [opponents[1], 3, 0, -3]
    ]);
    const rules = await read<EditionResponse>(api, cookie, career, edition + "?phaseId=rules&groupId=interleaved");
    expect(rules.items.map(item => item.result)).toEqual([
      { homeGoals: 3, awayGoals: 0 }, { homeGoals: 1, awayGoals: 0 }, { homeGoals: 1, awayGoals: 0 }, { homeGoals: 6, awayGoals: 0 }
    ]);
    expect(rules.tables[0]?.rows.map(row => [row.club.id, row.position, row.points, row.goalDifference])).toEqual([
      [opponents[0], 1, 6, 4], [managerClub, 2, 6, 3], [opponents[1], 3, 0, -7]
    ]);
    expect(new Set([...partial.items, ...rules.items].map(match => match.id)).size).toBe(6);
    const reverse = await read<EditionResponse>(api, cookie, career, edition + "?phaseId=partial&groupId=incomplete");
    expect(reverse).toEqual(partial);
    const round = await read<EditionResponse>(api, cookie, career, edition + "?phaseId=partial&groupId=incomplete&round=1");
    expect(round.items).toEqual([partial.items[0]]);
    expect(round.tables).toEqual(partial.tables);
  } finally { await api.close(); }
}, 25_000);

async function worldFingerprint(career: SportsQaCareer) {
  const result = await qa.pool.query(`SELECT s.xmin::text AS save_xmin,w.xmin::text AS world_xmin,
    (SELECT array_agg(m.xmin::text ORDER BY m.match_id) FROM save_world_matches m
      WHERE m.account_id=s.account_id AND m.save_id=s.id AND m.edition_id=$3) AS match_xmins,
    (SELECT count(*)::int FROM save_calendar_publications p WHERE p.account_id=s.account_id AND p.save_id=s.id) AS publications,
    (SELECT count(*)::int FROM events e WHERE e.account_id=s.account_id AND e.save_id=s.id) AS events,
    (SELECT count(*)::int FROM event_outbox o WHERE o.account_id=s.account_id AND o.save_id=s.id) AS outbox
    FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
    WHERE s.account_id=$1 AND s.id=$2`, [career.accountId, career.saveId, annualEdition]);
  return result.rows[0];
}
