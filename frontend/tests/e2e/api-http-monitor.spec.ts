import { expect, test } from "@playwright/test";
import { ApiHttpMonitor } from "./api-http-monitor.js";
import { API_BASE_URL } from "./test-urls.js";

test("R4: o monitor recusa HTTP 500 de uma nova aba e de um contexto de telefone", async ({ context, browser }) => {
  const mobile = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const monitor = new ApiHttpMonitor();
  monitor.watch(context);
  monitor.watch(mobile);
  async function fail(page: import("@playwright/test").Page, suffix: string) {
    const url = API_BASE_URL + "/healthz?" + suffix;
    await page.route(url, route => route.fulfill({ status: 500, json: { error: "controlled_test" } }));
    expect((await page.goto(url))?.status()).toBe(500);
  }
  try {
    await fail(await context.newPage(), "second-tab");
    await fail(await mobile.newPage(), "phone");
    expect(() => monitor.assertNoUnexpectedFailures()).toThrow(/HTTP|Falhas inesperadas/);
    const result = JSON.parse(monitor.summary()) as { unexpectedServerErrors: Array<{ context: number; status: number }> };
    expect(result.unexpectedServerErrors.map(failure => [failure.context, failure.status])).toEqual([[1, 500], [2, 500]]);
  } finally {
    await mobile.close();
    monitor.dispose();
  }
});

test("R4: o monitor permite um HTTP 503 esperado sem ocultar falha no retry", async ({ page }) => {
  const monitor = new ApiHttpMonitor();
  monitor.watch(page.context());
  const url = API_BASE_URL + "/healthz";
  let nextStatus = 503;
  await page.route(url, route => route.fulfill({ status: nextStatus, json: {} }));
  try {
    await monitor.expectFailure({ page, method: "GET", pathname: "/healthz", status: 503, count: 1 }, async () => {
      expect((await page.goto(url))?.status()).toBe(503);
    });
    nextStatus = 200;
    expect((await page.reload())?.status()).toBe(200);
    expect(() => monitor.assertNoUnexpectedFailures()).not.toThrow();
    nextStatus = 503;
    expect((await page.reload())?.status()).toBe(503);
    expect(() => monitor.assertNoUnexpectedFailures()).toThrow(/"status":503/);
  } finally {
    monitor.dispose();
  }
});
