import type { BrowserContext, Page } from "@playwright/test";

const apiPort = process.env.E2E_API_PORT ?? "3000";
const webPort = process.env.E2E_WEB_PORT ?? "5173";

export const API_BASE_URL = process.env.E2E_API_BASE_URL ?? `http://127.0.0.1:${apiPort}`;
export const WEB_BASE_URL = process.env.E2E_WEB_BASE_URL ?? `http://127.0.0.1:${webPort}`;
const LEGACY_API_BASE_URL = "http://127.0.0.1:3000";

export async function redirectLegacyApiRequests(context: BrowserContext): Promise<void> {
  await context.addInitScript(({ apiBaseUrl, legacyBaseUrl }: { apiBaseUrl: string; legacyBaseUrl: string }) => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const requestUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!requestUrl.startsWith(`${legacyBaseUrl}/`)) return originalFetch(input, init);
      const targetUrl = `${apiBaseUrl}${requestUrl.slice(legacyBaseUrl.length)}`;
      return input instanceof Request
        ? originalFetch(new Request(targetUrl, input), init)
        : originalFetch(targetUrl, init);
    };
  }, { apiBaseUrl: API_BASE_URL, legacyBaseUrl: LEGACY_API_BASE_URL });
}

export async function redirectLegacyApiRequestsForPage(page: Page): Promise<void> {
  await redirectLegacyApiRequests(page.context());
}
