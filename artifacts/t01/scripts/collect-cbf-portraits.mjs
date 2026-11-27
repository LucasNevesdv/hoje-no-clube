import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '../../../apps/web/node_modules/@playwright/test/index.mjs';

const teamUrl = 'https://www.cbf.com.br/futebol-brasileiro/times/campeonato-brasileiro/serie-a/2026/20001';
const outputDir = new URL('../../../apps/web/public/assets/players/corinthians/', import.meta.url);
const manifestFile = new URL('../../../apps/web/src/data/corinthians-cbf-portraits.json', import.meta.url);
const slug = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.goto(teamUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
await page.locator('tbody tr').first().waitFor();
const rows = await page.locator('tbody tr').evaluateAll((items) => items.map((row) => ({
  name: row.querySelector('td')?.textContent?.trim() ?? '',
  nickname: row.querySelectorAll('td')[1]?.textContent?.trim() ?? '',
  club: row.querySelectorAll('td')[2]?.textContent?.trim() ?? '',
})));
const manifest = [];

for (let index = 0; index < rows.length; index += 1) {
  const row = rows[index];
  if (row.club !== 'Corinthians') continue;
  const entry = { ...row, profile: '', photo: '', status: 'portrait-not-confirmed' };
  try {
    await Promise.all([
      page.waitForURL(/\/futebol-brasileiro\/atletas\/.*\/2026\/\d+$/, { waitUntil: 'commit', timeout: 12_000 }),
      page.locator('tbody tr').nth(index).click(),
    ]);
    entry.profile = page.url();
    await page.locator('img[src^="data:image/jpeg;base64,"]').first().waitFor({ timeout: 8_000 });
    const source = await page.locator('img').evaluateAll((images) => images.map((image) => image.getAttribute('src') ?? '').find((src) => src.startsWith('data:image/jpeg;base64,') && src.length > 1000) ?? '');
    if (source) {
      const file = `${slug(row.nickname || row.name)}.jpg`;
      const bytes = Buffer.from(source.slice('data:image/jpeg;base64,'.length), 'base64');
      await writeFile(new URL(file, outputDir), bytes);
      entry.photo = `/assets/players/corinthians/${file}`;
      entry.status = 'verified-cbf-profile';
    }
  } catch (error) {
    entry.status = `profile-fetch-error: ${String(error).slice(0, 160)}`;
  }
  manifest.push(entry);
  process.stdout.write(`${index + 1}/${rows.length} ${row.nickname || row.name}: ${entry.status}\n`);
  if (!page.url().includes('/futebol-brasileiro/times/')) {
    await page.goBack({ waitUntil: 'commit', timeout: 15_000 });
  }
  await page.locator('tbody tr').nth(index).waitFor({ timeout: 15_000 });
  await writeFile(manifestFile, `${JSON.stringify({ source: teamUrl, retrievedAt: new Date().toISOString(), players: manifest }, null, 2)}\n`);
}

await writeFile(manifestFile, `${JSON.stringify({ source: teamUrl, retrievedAt: new Date().toISOString(), players: manifest }, null, 2)}\n`);
await browser.close();
console.log(`Saved ${manifest.length} Corinthians CBF records to ${manifestFile.pathname}`);
