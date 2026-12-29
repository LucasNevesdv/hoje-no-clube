import { fork } from "node:child_process";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { test } from "../e2e/api-http-monitor.js";
import { API_BASE_URL } from "../e2e/test-urls.js";

const dateSelector = ".career-essentials .career-essential-date dd";
const dayText = (date: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "long" })
  .format(new Date(date + "T00:00:00Z"));
const scenarios = [
  { kind: "ordinary", date: "2027-07-30", maxMs: 1500 },
  { kind: "finance", date: "2027-07-31", maxMs: 5000 },
  { kind: "rollover", date: "2027-08-01", maxMs: 1500 }
];

interface Marks {
  click: number;
  ready: number;
  full: number | null;
  accepted: number | null;
  worldReady: number | null;
}

type ProjectionResult = { type: "done"; games: number; clubs: number; pending: number; events: number; bytes: number;
  digest: string; preparationMs: number; durableMs: number; readyMs: number; rereadMs: number; revalidationMs: number;
  validationMs?: number };

function startProjection(manifest: string, trial: number) {
  const start = performance.now();
  const child = fork(resolve("backend/tests/qa/match-simulation-r3-qa-publication.ts"),
    ["55450", "futebas_t029r3qa55450", "official-clock", manifest, String(trial)],
    { execArgv: ["--import", "tsx"], stdio: ["ignore", "ignore", "inherit", "ipc"] });
  const exited = once(child, "exit");
  function receive<T>(type: string): Promise<T> {
    return new Promise((accept, reject) => {
      function clear() { child.off("message", onMessage); child.off("exit", premature); }
      function premature() { clear(); reject(new Error(`A projeção QA encerrou antes de ${type}`)); }
      function onMessage(message: unknown) {
        if (typeof message === "object" && message && "type" in message && message.type === type) {
          clear(); accept(message as T);
        }
      }
      child.on("message", onMessage);
      child.once("exit", premature);
    });
  }
  const ready = receive<unknown>("ready").then(() => performance.now() - start);
  void ready.catch(() => undefined);
  return {
    ready,
    async run() {
      await ready;
      const result = receive<ProjectionResult>("done");
      child.send({ type: "execute" });
      return result;
    },
    async close() {
      if (child.connected) child.send({ type: "finish" });
      const [code] = await exited;
      expect(code).toBe(0);
    },
    stop() { if (child.connected) child.kill(); }
  };
}

async function arm(page: Page, date: string, technicalLoad: boolean) {
  await page.evaluate(({ date, dateSelector, label, technicalLoad }) => {
    const state = window as typeof window & { task029Clock?: Promise<Marks>; task029WorldProbe?: () => Promise<void> };
    const control = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(button => button.innerText === "Avançar um dia");
    if (!control) throw new Error("Controle do avanço ausente");
    state.task029Clock = new Promise((resolve, reject) => {
      control.addEventListener("click", event => {
        if (!event.isTrusted) { reject(new Error("Clique de teste sem evento de navegador")); return; }
        const click = performance.now();
        let ready: number | null = null;
        let full: number | null = null;
        let worldReady: number | null = null;
        if (technicalLoad) {
          if (!state.task029WorldProbe) { reject(new Error("Projeção QA indisponível")); return; }
          void state.task029WorldProbe().then(() => { worldReady = performance.now(); }, reject);
        }
        const capture = () => {
          const now = performance.now();
          const finance = document.querySelector(".finance-preview");
          const button = Array.from(document.querySelectorAll<HTMLButtonElement>(".career-world-time button"))
            .find(item => item.innerText === "Avançar um dia");
          if (ready === null && document.querySelector(dateSelector)?.textContent === label &&
              finance?.getAttribute("data-game-date") === date && /^-?\d+$/.test(finance.getAttribute("data-cash-cents") ?? "") &&
              button && !button.disabled) ready = now;
          const sports = document.querySelector('[data-panel-id="calendar"] .sports-home-preview time[datetime="' + date + '"]');
          if (ready !== null && full === null && sports && document.querySelector('[data-panel-id="competitions"] [data-own="true"]')) full = now;
          if (ready !== null && (full !== null || now - ready >= 5000) && (!technicalLoad || worldReady !== null)) {
            const response = performance.getEntriesByType("resource").find(entry =>
              entry.startTime >= click && new URL(entry.name).pathname.endsWith("/world-time/continue"));
            resolve({ click, ready, full, worldReady, accepted: response ? response.startTime + response.duration : null });
          } else if (now - click > 30_000) reject(new Error("Estado útil não confirmado após o clique"));
          else requestAnimationFrame(capture);
        };
        requestAnimationFrame(capture);
      }, { capture: true, once: true });
    });
  }, { date, dateSelector, label: dayText(date), technicalLoad });
}

test("TASK-029 · referência real do avanço normal", async ({ page, context }) => {
  test.setTimeout(240_000);
  const manifestPath = process.env.FUTEBAS_TASK029_CLOCK_MANIFEST;
  const outputPath = process.env.FUTEBAS_TASK029_CLOCK_OUTPUT;
  if (!manifestPath?.endsWith(".private.json") || !outputPath) throw new Error("Configure a fixture descartável do relógio");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    start: string; catalogVersion: string; cases: { trial: number; login: string; password: string; saveId: string }[];
  };
  const projectionManifest = process.env.FUTEBAS_TASK029_PROBE_MANIFEST;
  const financialLoad = process.env.FUTEBAS_TASK029_FINANCIAL_LOAD === "1";
  if (financialLoad && !projectionManifest) throw new Error("A carga financeira de QA exige a fonte esportiva");
  let runProjection: (() => Promise<void>) | undefined;
  if (projectionManifest) {
    await page.exposeBinding("task029WorldProbe", () => {
      if (!runProjection) throw new Error("Projeção QA não armada");
      return runProjection();
    });
  }
  const report = [];
  for (const { trial, login, password, saveId } of manifest.cases) {
    await context.clearCookies();
    await page.goto("/");
    await page.getByLabel("Login").fill(login);
    await page.getByLabel("Senha").fill(password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: "Meus jogos" })).toBeVisible();
    await page.getByRole("button", { name: "Continuar jogo", exact: true }).click();
    await expect(page).toHaveURL("/career/" + saveId);
    await expect(page.locator(dateSelector)).toHaveText(dayText(manifest.start));
    await expect(page.locator(".finance-preview")).toHaveAttribute("data-game-date", manifest.start);
    const advance = page.getByRole("button", { name: "Avançar um dia", exact: true });
    await expect(advance).toBeEnabled();
    for (const scenario of scenarios.filter(item => item.date > manifest.start)) {
      const load = scenario.kind === "rollover" ? "native-rollover" :
        scenario.kind === "finance" && financialLoad ? "qa-finance-overlap" : null;
      const useProjection = Boolean(projectionManifest && load);
      const projectionTrial = load === "qa-finance-overlap" ? trial + manifest.cases.length : trial;
      let probe: ReturnType<typeof startProjection> | undefined;
      let initializationMs: number | null = null;
      let projection: ProjectionResult | undefined;
      if (useProjection) {
        if (trial > 1) {
          probe = startProjection(projectionManifest!, projectionTrial);
          initializationMs = await probe.ready;
        }
        runProjection = async () => {
          probe ??= startProjection(projectionManifest!, projectionTrial);
          initializationMs ??= await probe.ready;
          projection = await probe.run();
        };
      }
      try {
        const accepted = page.waitForResponse(response => response.url() === `${API_BASE_URL}/saves/${saveId}/world-time/continue` &&
          response.request().method() === "POST");
        await arm(page, scenario.date, useProjection);
        await advance.click();
        const acceptance = await accepted;
        expect(acceptance.ok()).toBeTruthy();
        const response = await acceptance.json();
        const marks = await page.evaluate(() => (window as typeof window & { task029Clock: Promise<Marks> }).task029Clock);
        const display = await page.locator(".finance-preview").evaluate(finance => ({
          date: finance.getAttribute("data-game-date"), revision: finance.getAttribute("data-revision"),
          cashCents: finance.getAttribute("data-cash-cents")
        }));
        expect(display.date).toBe(scenario.date);
        expect(display.cashCents).toMatch(/^-?\d+$/);
        expect(display.revision).toMatch(/^\d+$/);
        const usefulMs = marks.ready - marks.click;
        const fullMs = marks.full === null ? null : marks.full - marks.click;
        const worldReadyMs = marks.worldReady === null ? null : marks.worldReady - marks.click;
        const combinedMs = fullMs === null || worldReadyMs === null ? null : Math.max(fullMs, worldReadyMs);
        const advanceMs = fullMs ?? usefulMs;
        if (useProjection) {
          expect(projection?.games).toBe(10);
          expect(projection?.clubs).toBe(20);
          expect(combinedMs).not.toBeNull();
        }
        report.push({ trial, ...scenario, load: useProjection ? load : null,
          status: acceptance.status(), jobId: response.job?.id ?? response.result?.job?.id ?? null,
          acceptedMs: marks.accepted === null ? null : marks.accepted - marks.click, usefulMs, fullMs, combinedMs, worldReadyMs,
          projection, initializationMs, startedProbeOnClick: useProjection && trial === 1,
          marginTo1500Ms: 1500 - (combinedMs ?? advanceMs), exceeded: (combinedMs ?? advanceMs) > (useProjection ? 1500 : scenario.maxMs),
          exceededFinancialReference: scenario.kind === "finance" && advanceMs > scenario.maxMs, display });
        await probe?.close();
      } finally {
        runProjection = undefined;
        probe?.stop();
      }
    }
  }
  writeFileSync(outputPath, JSON.stringify({ catalogVersion: manifest.catalogVersion, samples: report }, null, 2), { flag: "wx" });
});
