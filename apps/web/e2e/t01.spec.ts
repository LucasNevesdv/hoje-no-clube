import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const screenshotDirectory = fileURLToPath(new URL('../../../artifacts/t01/', import.meta.url));
const destinations = [
  ['Calendário', '/calendario'], ['Base', '/base'], ['Transferências', '/transferencias'],
  ['Financeiro', '/financeiro'], ['Estádio', '/estadio'], ['Bilheteria', '/bilheteria'],
  ['Troféus', '/trofeus'], ['Estatísticas', '/estatisticas'], ['Redes sociais', '/redes-sociais'],
  ['Elenco', '/elenco'], ['Próxima partida', '/partida'], ['Funcionários', '/funcionarios'],
  ['Contratos', '/contratos'], ['Patrocinadores', '/patrocinadores'], ['Outras competições', '/outras-competicoes'],
] as const;

test('central, 15 rotas, cenários do calendário e pré-jogo', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 980 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Hoje no clube/ })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await mkdir(screenshotDirectory, { recursive: true });
  await page.screenshot({ path: `${screenshotDirectory}central-1366.png`, fullPage: true });

  for (const [label, path] of destinations) {
    const link = page.locator(`aside a[href="${path}"]`);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('heading', { level: 1 })).toContainText(label);
    await expect(page.getByRole('link', { name: /Hoje no clube/ }).first()).toBeVisible();
    if (path === '/transferencias') {
      const portrait = page.locator('img[src="/assets/players/raphinha.jpg"]');
      await expect(portrait).toHaveCount(1);
      expect(await portrait.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    if (path !== '/partida') {
      await page.getByRole('link', { name: /FUTEBAS, voltar para Hoje no clube/i }).click();
    } else {
      await page.getByRole('link', { name: /FUTEBAS, voltar para Hoje no clube/i }).click();
    }
    await expect(page.getByText('18 MAR 2026', { exact: false }).first()).toBeVisible();
  }

  await page.locator('aside a[href="/elenco"]').click();
  await expect(page.getByText('Caio Nascimento')).toBeVisible();
  await expect(page.getByText(/3º AMARELO · SUSPENSO/)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: /Hoje no clube/ })).toBeVisible();
  await expect(page.getByText('18 MAR 2026', { exact: false }).first()).toBeVisible();

  await page.getByRole('link', { name: /Próxima partida · Corinthians/ }).click();
  await expect(page.getByRole('heading', { name: /Próxima partida/ })).toBeVisible();
  await expect(page.getByText('Simulação rápida')).toBeVisible();
  await expect(page.getByText('Acompanhar minuto a minuto')).toBeVisible();
  await page.getByRole('button', { name: /Acompanhar minuto a minuto/ }).click();
  await expect(page.getByText('PRÉVIA DETERMINÍSTICA · NÃO GRAVA RESULTADO')).toBeVisible();
  await expect(page.getByText('Gol · Palmeiras').first()).toBeVisible();
  await page.getByRole('link', { name: /FUTEBAS, voltar para Hoje no clube/i }).click();
  await expect(page.getByRole('heading', { name: /Hoje no clube/ })).toBeVisible();

  await page.locator('aside a[href="/calendario"]').click();
  await expect(page.getByText('ADVERSÁRIO A DEFINIR', { exact: true }).last()).toBeVisible();
  await expect(page.getByText('CLUBE ELIMINADO', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Marco informativo, sem partida').last()).toBeVisible();

  await page.locator('aside a[href="/redes-sociais"]').click();
  await expect(page.getByRole('heading', { name: 'Jornal da semana' })).toBeVisible();
  await expect(page.getByText('Moral do grupo +2')).toBeVisible();
  await expect(page.getByText('Coletiva pré-jogo')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Hoje no clube/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Próxima partida · Corinthians/ })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const mobileWidth = await page.evaluate(() => ({ viewport: window.innerWidth, content: document.documentElement.scrollWidth }));
  expect(mobileWidth.content).toBeLessThanOrEqual(mobileWidth.viewport);
  await page.screenshot({ path: `${screenshotDirectory}central-390.png`, fullPage: true });

  await page.getByRole('button', { name: /Menu/ }).click();
  for (const [label, path] of destinations) {
    const link = page.locator(`#mobile-destinations a[href="${path}"]`);
    await expect(link, `${label} is in the mobile menu`).toBeVisible();
  }
  let menuOpen = true;
  for (const [label, path] of destinations) {
    if (!menuOpen) await page.getByRole('button', { name: /Menu/ }).click();
    await page.locator(`#mobile-destinations a[href="${path}"]`).click();
    menuOpen = false;
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('heading', { level: 1 })).toContainText(label);
    const routeWidth = await page.evaluate(() => ({ viewport: window.innerWidth, content: document.documentElement.scrollWidth }));
    expect(routeWidth.content, `${label} should not scroll horizontally at 390px`).toBeLessThanOrEqual(routeWidth.viewport);
    await page.getByRole('link', { name: /FUTEBAS, voltar para Hoje no clube/i }).click();
  }
});

test('keyboard focus and real crest assets stay usable', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await page.getByRole('link', { name: /FUTEBAS, voltar para Hoje no clube/i }).focus();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus-visible')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/calendario$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Calendário');
  await page.goto('/');
  await expect(page.locator('section[aria-labelledby="next-match-title"] img')).toHaveCount(2);
  const images = await page.locator('section[aria-labelledby="next-match-title"] img').evaluateAll((nodes) => nodes.map((node) => ({ src: (node as HTMLImageElement).getAttribute('src'), loaded: (node as HTMLImageElement).naturalWidth > 0 })));
  expect(images).toHaveLength(2);
  expect(images.every((image) => image.src?.startsWith('/assets/') && image.loaded)).toBeTruthy();
});
