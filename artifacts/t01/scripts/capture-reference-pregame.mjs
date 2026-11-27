import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../../apps/web/node_modules/@playwright/test/index.mjs';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4174';
const output = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.goto(`${baseUrl}/partida`, { waitUntil: 'networkidle' });
await mkdir(output, { recursive: true });
for (const width of [390, 1366]) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 980 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);
  await page.screenshot({ path: join(output, `pregame-before-${width}.png`), fullPage: true });
}
await browser.close();
