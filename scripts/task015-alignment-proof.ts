import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import { createAuthApplication } from "../backend/src/modules/auth/application/index.js";
import { PostgresAuthStore } from "../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../backend/src/modules/auth/infrastructure/node-auth-crypto.js";
import { createPostgresPool } from "../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readMigratorDatabaseUrl, readRuntimeDatabaseUrl } from "../backend/src/shared/config/database-config.js";
import { runMigrations, verifyDatabaseIdentity } from "../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js";
import type { Pool } from "pg";

const evidenceDirectory = resolve("docs/entregas/evidencias");
const apiOrigin = "http://127.0.0.1:3000";
const webOrigin = "http://127.0.0.1:5173";
const catalogVersion = "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987";
const bundesligaDivisionId = "d_4f446a568f4f0b80";
const brazilDivisionId = "d_c283d95199dd85d7";
const novorizontinoId = "c_958561530db5b3b2";
const personalNovorizontinoSaveId = "2b0feaad-341d-5d87-881d-fad9ed1046ad";

interface ProofCareer {
  accountId: string;
  saveId: string;
  slotNumber: number;
  managerName: string;
  clubId: string;
  clubName: string;
  expectedWorldDate: string;
  worldBaseVersion: number;
  rulesVersion: number;
  startMs: number;
  initialQueries: Record<string, { elapsedMs: number; status: number; available?: boolean; rows?: number; players?: number }>;
  calendar: Array<{ editionId: string; divisionId: string; season: string; matches: number; confirmed: number; scheduled: number; invalidStates: number }>;
};

interface ApiBody {
  players?: unknown[];
  tables?: Array<{ rows?: unknown[] }>;
  available?: boolean;
}

let pool: Pool | null = null;
let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
let disposableAccountId: string | null = null;
let loginAttemptHash: string | null = null;

async function prepareDatabase(): Promise<void> {
  pool = createPostgresPool(readMigratorDatabaseUrl("development"), 2);
  await verifyDatabaseIdentity(pool, "development", "futebas_migrator");
  await runMigrations(pool, "development", resolve("backend/migrations"));
  const active = await pool.query<{ source_sha256: string }>(
    "SELECT source_sha256 FROM catalog_import_versions WHERE is_active AND status='complete'"
  );
  if (active.rows[0]?.source_sha256 !== catalogVersion) throw new Error("OFFICIAL_CATALOG_VERSION_DIVERGED");
}

async function createDisposableAccount(): Promise<{ login: string; password: string }> {
  if (!pool) throw new Error("DATABASE_NOT_READY");
  const runtimeUrl = readRuntimeDatabaseUrl("development");
  const crypto = createNodeAuthCrypto(runtimeUrl);
  const login = `task015_proof_${randomUUID().replaceAll("-", "")}`;
  const password = `${randomBytes(24).toString("base64url")}P8!`;
  await createAuthApplication(
    new PostgresAuthStore(pool),
    nodePasswordHasher,
    crypto,
    { sessionTtlSeconds: 12 * 60 * 60, loginWindowSeconds: 15 * 60, loginMaxFailures: 8 }
  ).createInitialAccount(login, password);
  const result = await pool.query<{ account_id: string }>(
    "SELECT account_id FROM account_credentials WHERE login_normalized=$1",
    [login.toLowerCase()]
  );
  disposableAccountId = result.rows[0]?.account_id ?? null;
  if (!disposableAccountId) throw new Error("DISPOSABLE_ACCOUNT_NOT_FOUND");
  loginAttemptHash = crypto.hashAttemptKey(login.toLowerCase(), "127.0.0.1");
  return { login, password };
}

async function login(page: Page, credentials: { login: string; password: string }): Promise<void> {
  await page.goto(`${webOrigin}/login`);
  await page.getByLabel("Login").fill(credentials.login);
  await page.getByLabel("Senha").fill(credentials.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible({ timeout: 15_000 });
}

async function chooseCatalogOption(page: Page, label: string, searchValue: string): Promise<void> {
  const input = page.getByRole("combobox", { name: label, exact: true });
  await input.fill(searchValue);
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible({ timeout: 8_000 });
  const labels = await options.allTextContents();
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR").replaceAll("_", " ");
  const target = normalize(searchValue);
  const index = labels.findIndex((candidate) => normalize(candidate).includes(target));
  if (index < 0) throw new Error(`CATALOG_OPTION_NOT_FOUND:${label}:${searchValue}:${JSON.stringify(labels)}`);
  await options.nth(index).click();
}

async function startCareer(page: Page, accountId: string, options: {
  slotNumber: number;
  managerName: string;
  country: string;
  division: string;
  clubSearch: string;
  clubId: string;
  clubName: string;
  expectedWorldDate: string;
  screenshotName: string;
}): Promise<ProofCareer> {
  if (!pool) throw new Error("DATABASE_NOT_READY");
  await page.goto(`${webOrigin}/saves/new?slot=${options.slotNumber}`);
  await expect(page.getByRole("heading", { name: "Novo jogo" })).toBeVisible();
  await page.getByLabel("Nome do gestor").fill(options.managerName);
  await chooseCatalogOption(page, "País", options.country);
  await chooseCatalogOption(page, "Divisão", options.division);
  await page.getByLabel("Buscar clube").fill(options.clubSearch);
  await page.getByRole("button", { name: new RegExp(options.clubSearch, "i") }).first().click();
  await expect(page.locator(".preview-date strong")).toHaveText(
    options.expectedWorldDate === "2027-01-01" ? /1 de janeiro de 2027/i : /1 de julho de 2027/i,
    { timeout: 15_000 }
  );
  await page.screenshot({ path: resolve(evidenceDirectory, options.screenshotName), fullPage: true, scale: "css" });

  const startButton = page.getByRole("button", { name: "Iniciar jogo" });
  await expect(startButton).toBeEnabled();
  const startedAt = performance.now();
  await startButton.click();
  await page.waitForURL(/\/career\/[0-9a-f-]+$/i, { timeout: 120_000 });
  await expect(page.getByRole("heading", { name: options.clubName, exact: true })).toBeVisible({ timeout: 15_000 });
  const startMs = Math.round((performance.now() - startedAt) * 100) / 100;
  const saveId = page.url().match(/\/career\/([0-9a-f-]+)$/i)?.[1];
  if (!saveId) throw new Error("CAREER_ROUTE_HAS_NO_SAVE_ID");

  const persisted = await pool.query<{ world_date: string; status: string; slot_number: number; model: string; world_base_version: number; rules_version: number; random_seed: Buffer }>(
    `SELECT s.world_date::text,s.lifecycle_state AS status,slots.slot_number,w.storage_model AS model,
       s.world_base_version,s.rules_version,s.random_seed
     FROM saves s JOIN account_save_slots slots ON slots.account_id=s.account_id AND slots.save_id=s.id
     JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
     WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId]
  );
  const save = persisted.rows[0];
  if (!save || save.world_date !== options.expectedWorldDate || save.status !== "ready" || save.slot_number !== options.slotNumber || save.model !== "catalog_base_v2") {
    throw new Error(`CAREER_METADATA_INVALID:${JSON.stringify({ worldDate: save?.world_date, status: save?.status, slot: save?.slot_number, model: save?.model })}`);
  }

  const roster = await browserQuery(page, `/saves/${saveId}/world/roster?clubId=${encodeURIComponent(options.clubId)}`);
  const countryTableIds = options.country === "Brasil" ? [brazilDivisionId, bundesligaDivisionId] : [bundesligaDivisionId, brazilDivisionId];
  const standingsResults = [];
  for (const divisionId of countryTableIds) standingsResults.push(await browserQuery(page, `/saves/${saveId}/world/standings?divisionId=${divisionId}`));
  const tables = standingsResults.flatMap((result) => ((result.body?.tables ?? []) as Array<{ rows: unknown[] }>));
  const initialQueries = {
    roster: { elapsedMs: roster.elapsedMs, status: roster.status, players: roster.body?.players?.length ?? 0 },
    standingsFirst: { elapsedMs: standingsResults[0]!.elapsedMs, status: standingsResults[0]!.status, available: standingsResults[0]!.body?.available, rows: tables[0]?.rows?.length ?? 0 },
    standingsSecond: { elapsedMs: standingsResults[1]!.elapsedMs, status: standingsResults[1]!.status, available: standingsResults[1]!.body?.available, rows: tables[1]?.rows?.length ?? 0 }
  };
  if (roster.status !== 200 || !roster.body?.players?.length || standingsResults.some((result) => result.status !== 200 || result.body?.available !== true)) {
    throw new Error(`FIRST_WORLD_QUERY_FAILED:${JSON.stringify(initialQueries)}`);
  }

  const calendarResult = await pool.query<{ edition_id: string; division_id: string; season: string; matches: number; confirmed: number; scheduled: number; invalid_states: number }>(
    `SELECT e.edition_id,e.division_id,e.definition->'edition'->>'seasonLabel' AS season,
       count(m.match_id)::int AS matches,
       count(*) FILTER (WHERE m.state='confirmed')::int AS confirmed,
       count(*) FILTER (WHERE m.state='scheduled')::int AS scheduled,
       count(*) FILTER (WHERE (m.match_date < w.world_date AND m.state<>'confirmed') OR (m.match_date >= w.world_date AND m.state<>'scheduled'))::int AS invalid_states
     FROM save_world_editions e JOIN saves s ON s.account_id=e.account_id AND s.id=e.save_id
     JOIN save_worlds w ON w.account_id=e.account_id AND w.save_id=e.save_id
     JOIN save_world_matches m ON m.account_id=e.account_id AND m.save_id=e.save_id AND m.edition_id=e.edition_id
     WHERE e.account_id=$1 AND e.save_id=$2 AND e.division_id=ANY($3::text[])
     GROUP BY e.edition_id,e.division_id,e.definition->'edition'->>'seasonLabel'
     ORDER BY e.division_id,e.definition->'edition'->>'seasonLabel'`, [accountId, saveId, [brazilDivisionId, bundesligaDivisionId]]
  );
  const calendar = calendarResult.rows;
  if (calendar.length !== 2 || calendar.some((edition) => edition.invalid_states !== 0 || edition.matches !== (edition.division_id === brazilDivisionId ? 380 : 306))) {
    throw new Error(`CAREER_CALENDAR_INVALID:${JSON.stringify(calendar)}`);
  }
  await page.screenshot({ path: resolve(evidenceDirectory, options.screenshotName.replace("novo-jogo", "central")), fullPage: true, scale: "css" });
  return {
    accountId, saveId, slotNumber: options.slotNumber, managerName: options.managerName,
    clubId: options.clubId, clubName: options.clubName, expectedWorldDate: options.expectedWorldDate,
    worldBaseVersion: save.world_base_version, rulesVersion: save.rules_version,
    startMs, initialQueries, calendar
  };
}

async function browserQuery(page: Page, pathname: string): Promise<{ elapsedMs: number; status: number; body: ApiBody }> {
  return page.evaluate(async ({ apiOrigin, pathname }) => {
    const startedAt = performance.now();
    const response = await fetch(`${apiOrigin}${pathname}`, { credentials: "include", cache: "no-store" });
    const body = await response.json() as ApiBody;
    return { elapsedMs: Math.round((performance.now() - startedAt) * 100) / 100, status: response.status, body };
  }, { apiOrigin, pathname });
}

async function careerSnapshot(accountId: string, saveId: string): Promise<string> {
  if (!pool) throw new Error("DATABASE_NOT_READY");
  const result = await pool.query<{ evidence: unknown }>(
    `SELECT jsonb_build_object(
       'worldDate',w.world_date::text,
       'matches',(SELECT COALESCE(jsonb_agg(jsonb_build_array(m.match_id,m.state,m.home_goals,m.away_goals,m.home_red_cards,m.away_red_cards,m.home_yellow_cards,m.away_yellow_cards) ORDER BY m.match_id),'[]'::jsonb)
         FROM save_world_matches m WHERE m.account_id=w.account_id AND m.save_id=w.save_id
           AND m.edition_id IN (SELECT edition_id FROM save_world_editions WHERE account_id=w.account_id AND save_id=w.save_id AND division_id=ANY($3::text[]))),
       'standings',(SELECT COALESCE(jsonb_agg(jsonb_build_array(t.edition_id,t.phase_id,t.group_id,t.table_rows) ORDER BY t.edition_id,t.phase_id,t.group_id),'[]'::jsonb)
         FROM save_world_standings t WHERE t.account_id=w.account_id AND t.save_id=w.save_id
           AND t.edition_id IN (SELECT edition_id FROM save_world_editions WHERE account_id=w.account_id AND save_id=w.save_id AND division_id=ANY($3::text[])))
     ) AS evidence FROM save_worlds w WHERE w.account_id=$1 AND w.save_id=$2`,
    [accountId, saveId, [brazilDivisionId, bundesligaDivisionId]]
  );
  return JSON.stringify(result.rows[0]?.evidence ?? null);
}

async function personalCareerSnapshot(): Promise<Record<string, string | number | null>> {
  if (!pool) throw new Error("DATABASE_NOT_READY");
  const result = await pool.query<{
    id: string;
    manager_name: string;
    club_id: string;
    slot_number: number;
    lifecycle_state: string;
    world_date: string;
    catalog_version_sha256: string;
    world_base_version: number;
    random_seed: Buffer;
    matches: number;
  }>(
    `SELECT s.id,COALESCE(s.manager_name,s.name) AS manager_name,s.club_id,slot.slot_number,
       s.lifecycle_state,s.world_date::text,s.catalog_version_sha256,s.world_base_version,
       s.random_seed,
       (SELECT count(*)::int FROM save_world_matches m WHERE m.account_id=s.account_id AND m.save_id=s.id) AS matches
     FROM saves s JOIN account_save_slots slot ON slot.account_id=s.account_id AND slot.save_id=s.id
     WHERE s.id=$1`, [personalNovorizontinoSaveId]
  );
  const row = result.rows[0];
  if (!row) throw new Error("PERSONAL_NOVORIZONTINO_SAVE_MISSING");
  return {
    id: row.id, managerName: row.manager_name, clubId: row.club_id, slotNumber: row.slot_number,
    status: row.lifecycle_state, worldDate: row.world_date, catalogVersion: row.catalog_version_sha256,
    worldBaseVersion: row.world_base_version,
    seedSha256: createHash("sha256").update(row.random_seed).digest("hex"), matchCount: row.matches
  };
}

async function continueCareer(page: Page, career: ProofCareer): Promise<number> {
  await page.goto(`${webOrigin}/saves`);
  await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
  const card = page.locator(".save-card").filter({ hasText: `Gestor: ${career.managerName}` });
  const continueButton = card.getByRole("button", { name: "Continuar jogo" });
  await expect(continueButton).toBeVisible({ timeout: 15_000 });
  const startedAt = performance.now();
  await continueButton.click();
  await page.waitForURL(`**/career/${career.saveId}`);
  await expect(page.getByRole("heading", { name: career.clubName, exact: true })).toBeVisible();
  return Math.round((performance.now() - startedAt) * 100) / 100;
}

async function verifyStandingsPoints(career: ProofCareer, apiPath: string, clubId: string): Promise<Record<string, number>> {
  if (!pool) throw new Error("DATABASE_NOT_READY");
  const tableResult = await pool.query<{ table_rows: Array<Record<string, number | string>> }>(
    `SELECT t.table_rows FROM save_world_standings t JOIN save_world_editions e
       ON e.account_id=t.account_id AND e.save_id=t.save_id AND e.edition_id=t.edition_id
     WHERE t.account_id=$1 AND t.save_id=$2 AND e.division_id=$3`, [career.accountId, career.saveId, brazilDivisionId]
  );
  const table = tableResult.rows[0]?.table_rows ?? [];
  const row = table.find((candidate) => candidate.clubId === clubId);
  if (!row) throw new Error("BRAZILIAN_STANDING_ROW_MISSING");
  const matchStats = await pool.query<{ played: string; wins: string; draws: string; losses: string; goals_for: string; goals_against: string; points: string }>(
    `SELECT count(*)::text AS played,
       count(*) FILTER (WHERE scored>conceded)::text AS wins,
       count(*) FILTER (WHERE scored=conceded)::text AS draws,
       count(*) FILTER (WHERE scored<conceded)::text AS losses,
       sum(scored)::text AS goals_for,sum(conceded)::text AS goals_against,
       sum(CASE WHEN scored>conceded THEN 3 WHEN scored=conceded THEN 1 ELSE 0 END)::text AS points
     FROM (SELECT CASE WHEN m.home_club_id=$3 THEN m.home_goals ELSE m.away_goals END AS scored,
                  CASE WHEN m.home_club_id=$3 THEN m.away_goals ELSE m.home_goals END AS conceded
           FROM save_world_matches m JOIN save_world_editions e USING(account_id,save_id,edition_id)
           WHERE m.account_id=$1 AND m.save_id=$2 AND e.division_id=$4 AND m.state='confirmed'
             AND (m.home_club_id=$3 OR m.away_club_id=$3)) played_matches`,
    [career.accountId, career.saveId, clubId, brazilDivisionId]
  );
  const aggregate = matchStats.rows[0]!;
  const observed = { played: Number(aggregate.played), wins: Number(aggregate.wins), draws: Number(aggregate.draws), losses: Number(aggregate.losses), goalsFor: Number(aggregate.goals_for), goalsAgainst: Number(aggregate.goals_against), points: Number(aggregate.points) };
  const fromTable = { played: Number(row.played), wins: Number(row.wins), draws: Number(row.draws), losses: Number(row.losses), goalsFor: Number(row.goalsFor), goalsAgainst: Number(row.goalsAgainst), points: Number(row.points) };
  if (JSON.stringify(observed) !== JSON.stringify(fromTable)) throw new Error(`BRAZILIAN_POINTS_DIVERGE:${JSON.stringify({ observed, fromTable, apiPath })}`);
  return observed;
}

async function main(): Promise<void> {
  await mkdir(evidenceDirectory, { recursive: true });
  await prepareDatabase();
  if (!pool) throw new Error("DATABASE_NOT_READY");
  const personalCareerBefore = await personalCareerSnapshot();
  const credentials = await createDisposableAccount();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  await login(page, credentials);

  const careers: ProofCareer[] = [];
  careers.push(await startCareer(page, disposableAccountId!, {
    slotNumber: 1, managerName: "Prova Brasil janeiro", country: "Brasil", division: "série",
    clubSearch: "Novorizontino", clubId: novorizontinoId, clubName: "Novorizontino", expectedWorldDate: "2027-01-01",
    screenshotName: "TASK-015-alinhamento-brasil-novo-jogo-1440x900.png"
  }));
  careers.push(await startCareer(page, disposableAccountId!, {
    slotNumber: 2, managerName: "Prova Alemanha julho", country: "Alemanha", division: "bundesliga",
    clubSearch: "FC Bayern München", clubId: "c_0fd83f65af3938e6", clubName: "FC Bayern München", expectedWorldDate: "2027-07-01",
    screenshotName: "TASK-015-alinhamento-alemanha-novo-jogo-1440x900.png"
  }));
  careers.push(await startCareer(page, disposableAccountId!, {
    slotNumber: 3, managerName: "Prova Brasil independente", country: "Brasil", division: "série",
    clubSearch: "Novorizontino", clubId: novorizontinoId, clubName: "Novorizontino", expectedWorldDate: "2027-01-01",
    screenshotName: "TASK-015-alinhamento-segundo-novorizontino-1440x900.png"
  }));

  const pointChecks = {
    brazilAtJulyEntry: await verifyStandingsPoints(careers[1]!, `/saves/${careers[1]!.saveId}/world/standings?divisionId=${brazilDivisionId}`, novorizontinoId),
    germanyAtJanuaryEntry: await (async () => {
      const stats = await pool!.query<{ played: string; wins: string; draws: string; losses: string; goals_for: string; goals_against: string; points: string }>(
        `SELECT count(*)::text AS played,count(*) FILTER(WHERE scored>conceded)::text AS wins,
          count(*) FILTER(WHERE scored=conceded)::text AS draws,count(*) FILTER(WHERE scored<conceded)::text AS losses,
          sum(scored)::text AS goals_for,sum(conceded)::text AS goals_against,
          sum(CASE WHEN scored>conceded THEN 3 WHEN scored=conceded THEN 1 ELSE 0 END)::text AS points
         FROM (SELECT CASE WHEN m.home_club_id=$3 THEN m.home_goals ELSE m.away_goals END AS scored,
                      CASE WHEN m.home_club_id=$3 THEN m.away_goals ELSE m.home_goals END AS conceded
               FROM save_world_matches m JOIN save_world_editions e USING(account_id,save_id,edition_id)
               WHERE m.account_id=$1 AND m.save_id=$2 AND e.division_id=$4 AND m.state='confirmed'
                 AND (m.home_club_id=$3 OR m.away_club_id=$3)) played_matches`,
        [careers[0]!.accountId,careers[0]!.saveId,"c_0fd83f65af3938e6",bundesligaDivisionId]
      );
      const stored = await pool!.query<{ table_rows: Array<Record<string,number>> }>(
        `SELECT t.table_rows FROM save_world_standings t JOIN save_world_editions e USING(account_id,save_id,edition_id)
         WHERE t.account_id=$1 AND t.save_id=$2 AND e.division_id=$3`, [careers[0]!.accountId,careers[0]!.saveId,bundesligaDivisionId]
      );
      const row = stored.rows[0]?.table_rows.find((candidate) => candidate.clubId === "c_0fd83f65af3938e6");
      const result = stats.rows[0]!;
      const actual = { played:Number(result.played),wins:Number(result.wins),draws:Number(result.draws),losses:Number(result.losses),goalsFor:Number(result.goals_for),goalsAgainst:Number(result.goals_against),points:Number(result.points) };
      const saved = row && { played:Number(row.played),wins:Number(row.wins),draws:Number(row.draws),losses:Number(row.losses),goalsFor:Number(row.goalsFor),goalsAgainst:Number(row.goalsAgainst),points:Number(row.points) };
      if (JSON.stringify(actual) !== JSON.stringify(saved)) throw new Error("GERMAN_POINTS_DIVERGE");
      return actual;
    })()
  };

  const allSnapshots = new Map(careers.map((career) => [career.saveId, ""]));
  const snapshotsBefore = new Map<string, string>();
  for (const career of careers) snapshotsBefore.set(career.saveId, await careerSnapshot(career.accountId, career.saveId));
  const continueTimes: Array<{ saveId: string; managerName: string; elapsedMs: number }> = [];
  for (const career of careers) {
    const elapsedMs = await continueCareer(page, career);
    continueTimes.push({ saveId: career.saveId, managerName: career.managerName, elapsedMs });
    const after = await careerSnapshot(career.accountId, career.saveId);
    if (after !== snapshotsBefore.get(career.saveId)) throw new Error(`CAREER_HISTORY_CHANGED_AFTER_REOPEN:${career.saveId}`);
    allSnapshots.set(career.saveId, createHash("sha256").update(after).digest("hex"));
    await page.screenshot({ path: resolve(evidenceDirectory, `TASK-015-alinhamento-central-${career.slotNumber}-1440x900.png`), fullPage: true, scale: "css" });
  }

  const crossCareer = await pool.query<{ random_seed: Buffer; edition_id: string; confirmed_matches: number; match_digest: string }>(
    `SELECT s.random_seed,e.edition_id,count(*) FILTER(WHERE m.state='confirmed')::int AS confirmed_matches,
       md5(string_agg(m.match_id||':'||m.home_goals||':'||m.away_goals,',' ORDER BY m.match_id)) AS match_digest
     FROM saves s JOIN save_world_editions e ON e.account_id=s.account_id AND e.save_id=s.id
     JOIN save_world_matches m ON m.account_id=e.account_id AND m.save_id=e.save_id AND m.edition_id=e.edition_id
     WHERE s.account_id=$1 AND s.id=ANY($2::uuid[]) AND e.division_id=$3
     GROUP BY s.id,s.random_seed,e.edition_id ORDER BY s.id,e.edition_id`,
    [disposableAccountId, [careers[0]!.saveId,careers[2]!.saveId], bundesligaDivisionId]
  );
  if (crossCareer.rows.length !== 2 || crossCareer.rows[0]!.random_seed.equals(crossCareer.rows[1]!.random_seed) || crossCareer.rows[0]!.match_digest === crossCareer.rows[1]!.match_digest) {
    throw new Error("SAME_CLUB_SAVES_NOT_INDEPENDENT");
  }
  if (browserErrors.length) throw new Error(`BROWSER_ERRORS:${browserErrors.join(" | ")}`);

  const personalCareerAfter = await personalCareerSnapshot();
  if (JSON.stringify(personalCareerBefore) !== JSON.stringify(personalCareerAfter)) {
    throw new Error(`PERSONAL_CAREER_CHANGED:${JSON.stringify({ before: personalCareerBefore, after: personalCareerAfter })}`);
  }

  const report = {
    measuredAt: "2026-12-11",
    database: "gestor_futebol_dev",
    browser: "Chromium through npm run dev (first career after services started)",
    catalogVersion,
    disposableCareers: careers.map((career) => ({
      saveId: career.saveId,
      slotNumber: career.slotNumber,
      managerName: career.managerName,
      clubId: career.clubId,
      clubName: career.clubName,
      expectedWorldDate: career.expectedWorldDate,
      worldBaseVersion: career.worldBaseVersion,
      rulesVersion: career.rulesVersion,
      startMs: career.startMs,
      initialQueries: career.initialQueries,
      calendar: career.calendar
    })),
    continueTimes,
    pointChecks,
    personalCareerPreserved: { before: personalCareerBefore, after: personalCareerAfter, unchanged: true },
    sameClubIndependence: {
      distinctSeeds: !crossCareer.rows[0]!.random_seed.equals(crossCareer.rows[1]!.random_seed),
      seedSha256: crossCareer.rows.map((row) => createHash("sha256").update(row.random_seed).digest("hex")),
      distinctCompletedBundesligaScoreHistory: crossCareer.rows[0]!.match_digest !== crossCareer.rows[1]!.match_digest,
      completedScoreHistoryMd5: crossCareer.rows.map((row) => row.match_digest)
    },
    historyPreservedAfterContinue: true,
    snapshotsSha256: Object.fromEntries(allSnapshots),
    browserErrors
  };
  await writeFile(resolve(evidenceDirectory, "TASK-015-alinhamento-brasil-alemanha-prova.json"), JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report, null, 2));
}

try {
  await main();
} finally {
  await browser?.close();
  if (pool) {
    if (disposableAccountId) {
      if (loginAttemptHash) await pool.query("DELETE FROM auth_login_attempts WHERE key_hash=$1", [loginAttemptHash]);
      await pool.query("DELETE FROM accounts WHERE id=$1", [disposableAccountId]);
    }
    await pool.end();
  }
}
