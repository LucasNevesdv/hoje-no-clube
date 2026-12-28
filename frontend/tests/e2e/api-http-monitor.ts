import { appendFileSync } from "node:fs";
import { test as playwright, type BrowserContext, type Page, type Request, type Response } from "@playwright/test";
import { API_BASE_URL } from "./test-urls.js";

const apiOrigin = new URL(API_BASE_URL).origin;
type FailureRule = { page: Page; method: string; pathname: string; status: number; count: number };
type Failure = { context: number; method: string; route: string; status: number; requestId?: string };

function pathnameOf(request: Request): string | null {
  const url = new URL(request.url());
  return url.origin === apiOrigin ? url.pathname : null;
}

function sanitizedRoute(pathname: string): string {
  return pathname.replace(/(\/saves\/)[^/]+/g, "$1:saveId")
    .replace(/(\/clubs\/)[^/]+/g, "$1:clubId")
    .replace(/(\/players\/)[^/]+/g, "$1:playerId")
    .replace(/\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?=\/|$)/gi, "/:id");
}

export class ApiHttpMonitor {
  private readonly contexts = new Map<BrowserContext, number>();
  private readonly pending = new Map<Request, { context: number; route: string }>();
  private readonly failures: Failure[] = [];
  private readonly browserErrors: number[] = [];
  private readonly clientErrors: Failure[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly expected = new Map<FailureRule, number>();
  private readonly cleanup: Array<() => void> = [];

  watch(context: BrowserContext): void {
    if (this.contexts.has(context)) return;
    const number = this.contexts.size + 1;
    this.contexts.set(context, number);
    const listenForPageErrors = (page: Page) => {
      // Browser errors may carry application data. Record their context, without the raw message.
      const onError = () => this.browserErrors.push(number);
      page.on("pageerror", onError);
      this.cleanup.push(() => { page.off("pageerror", onError); });
    };
    for (const page of context.pages()) listenForPageErrors(page);
    const onRequest = (request: Request) => {
      const path = pathnameOf(request);
      if (path?.endsWith("/overview") && path.includes("/finance/clubs/")) {
        this.pending.set(request, { context: number, route: sanitizedRoute(path) });
      }
    };
    const finished = (request: Request) => {
      if (this.pending.delete(request)) for (const listener of this.listeners) listener();
    };
    const closed = () => {
      for (const [request, owner] of this.pending) {
        if (owner.context === number) finished(request);
      }
    };
    const onResponse = (response: Response) => {
      if (response.status() < 400) return;
      const request = response.request();
      const path = pathnameOf(request);
      if (!path) return;
      const header = response.headers()["x-futebas-e2e-request-id"];
      const requestId = header && /^req-[a-z0-9]+$/i.test(header) ? header : undefined;
      const observation: Failure = {
        context: number, method: request.method(), route: sanitizedRoute(path), status: response.status(), requestId
      };
      if (observation.status < 500) {
        this.clientErrors.push(observation);
        return;
      }
      // Real and intercepted responses are accepted only inside the currently active local expectation.
      const expected = [...this.expected].find(([rule, count]) => {
        let page: Page | undefined;
        try { page = request.frame().page(); } catch { /* service worker requests have no page */ }
        return count < rule.count && rule.page === page && rule.method === observation.method &&
          rule.pathname === path && rule.status === observation.status;
      });
      if (expected) {
        this.expected.set(expected[0], expected[1] + 1);
        const log = process.env.FUTEBAS_E2E_HTTP_LOG;
        if (requestId && log) appendFileSync(log + ".expected", requestId + "\n", "utf8");
        return;
      }
      this.failures.push(observation);
    };
    context.on("page", listenForPageErrors);
    context.on("request", onRequest);
    context.on("response", onResponse);
    context.on("requestfinished", finished);
    context.on("requestfailed", finished);
    context.on("close", closed);
    this.cleanup.push(() => {
      context.off("page", listenForPageErrors);
      context.off("request", onRequest);
      context.off("response", onResponse);
      context.off("requestfinished", finished);
      context.off("requestfailed", finished);
      context.off("close", closed);
    });
  }

  async expectFailure<T>(rule: FailureRule, run: () => Promise<T>): Promise<T> {
    this.expected.set(rule, 0);
    try {
      const result = await run();
      const found = this.expected.get(rule);
      if (found !== rule.count) {
        throw new Error(`QA esperava ${rule.count} resposta(s) HTTP ${rule.status} em ${rule.method} ${sanitizedRoute(rule.pathname)} e recebeu ${found}.`);
      }
      return result;
    } finally {
      this.expected.delete(rule);
    }
  }

  async waitForCriticalResponses(timeoutMs: number): Promise<void> {
    if (!this.pending.size) return;
    await new Promise<void>((resolve, reject) => {
      const done = () => {
        if (this.pending.size) return;
        clearTimeout(deadline);
        this.listeners.delete(done);
        resolve();
      };
      const deadline = setTimeout(() => {
        this.listeners.delete(done);
        reject(new Error("QA encerrou com consultas financeiras sem terminar: " + JSON.stringify([...this.pending.values()])));
      }, timeoutMs);
      this.listeners.add(done);
    });
  }

  assertNoUnexpectedFailures(): void {
    if (this.failures.length || this.browserErrors.length) {
      throw new Error("Falhas inesperadas no navegador: " + JSON.stringify({
        http: this.failures, pageErrorContexts: this.browserErrors
      }));
    }
  }

  summary(): string {
    return JSON.stringify({ clientErrors: this.clientErrors, unexpectedServerErrors: this.failures });
  }

  dispose(): void {
    for (const undo of this.cleanup.reverse()) undo();
  }
}

export const test = playwright.extend<{ apiMonitor: ApiHttpMonitor }>({
  apiMonitor: [async ({ context, browser }, use, info) => {
    const monitor = new ApiHttpMonitor();
    monitor.watch(context);
    const original = browser.newContext;
    browser.newContext = async (options) => {
      const opened = await original.call(browser, options);
      monitor.watch(opened);
      return opened;
    };
    try {
      await use(monitor);
      if (info.status === info.expectedStatus) {
        await monitor.waitForCriticalResponses(Math.min(info.timeout, 10_000));
        monitor.assertNoUnexpectedFailures();
      }
    } finally {
      browser.newContext = original;
      monitor.dispose();
      await info.attach("http-sanitizado", { body: monitor.summary(), contentType: "application/json" });
    }
  }, { auto: true }]
});
