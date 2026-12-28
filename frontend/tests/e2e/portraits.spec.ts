import { expect } from "@playwright/test";
import { test } from "./api-http-monitor.js";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { portraitIdentity, portraitIds } from "../../src/features/player-portrait/portrait-identity.js";

test("TASK-018.1: 25 retratos distintos, locais e decodificáveis", async ({ page }) => {
  const directory = "frontend/public/player-portraits/v1";
  expect((await readdir(directory)).sort()).toEqual(portraitIds.map(id => `${id}.webp`));
  const hashes = await Promise.all(portraitIds.map(async id => {
    const bytes = await readFile(`${directory}/${id}.webp`);
    expect(bytes.length).toBeLessThan(20_000);
    return createHash("sha256").update(bytes).digest("hex");
  }));
  expect(new Set(hashes).size).toBe(25);
  await page.goto("/tests/fixtures/portraits.html");
  const sizes = await page.evaluate(async ids => Promise.all(ids.map(async id => {
    const image = new Image(); image.src = `/player-portraits/v1/${id}.webp`; await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  })), [...portraitIds]);
  expect(sizes).toEqual(portraitIds.map(() => [320, 320]));
});

test("TASK-018.1: foto individual tem prioridade e falha retorna ao avatar sem loop", async ({ page }) => {
  let missingRequests = 0;
  await page.route("**/fixtures/unavailable-player-photo.webp", route => { missingRequests++; return route.fulfill({ status:404,body:"not found" }); });
  await page.goto("/tests/fixtures/portraits.html");
  const present = page.locator('[data-player-id="photo-present"]');
  const missing = page.locator('[data-player-id="photo-missing"]');
  expect(portraitIdentity("photo-present").avatar).not.toBe("/player-portraits/v1/24.webp");
  await expect(present).toHaveAttribute("src", "/player-portraits/v1/24.webp");
  await expect(missing).toHaveAttribute("src", portraitIdentity("photo-missing").avatar);
  await expect.poll(() => missing.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 320)).toBe(true);
  await expect.poll(() => present.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 320)).toBe(true);
  for (let n=0;n<3;n++) {
    await page.getByRole("button").click(); await expect(missing).toHaveCount(0);
    await page.getByRole("button").click(); await expect(missing).toHaveAttribute("src", portraitIdentity("photo-missing").avatar);
  }
  expect(missingRequests).toBe(1);
});
