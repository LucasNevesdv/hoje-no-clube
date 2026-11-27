import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const artifactDirectory = fileURLToPath(new URL('../../../artifacts/t01/', import.meta.url));
const routes = [
  ['Calendário', '/calendario'], ['Base', '/base'], ['Transferências', '/transferencias'],
  ['Financeiro', '/financeiro'], ['Estádio', '/estadio'], ['Bilheteria', '/bilheteria'],
  ['Troféus', '/trofeus'], ['Estatísticas', '/estatisticas'], ['Redes sociais', '/redes-sociais'],
  ['Elenco', '/elenco'], ['Próxima partida', '/partida'], ['Funcionários', '/funcionarios'],
  ['Contratos', '/contratos'], ['Patrocinadores', '/patrocinadores'], ['Outras competições', '/outras-competicoes'],
] as const;

async function capture(page: Page, name: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);
  await mkdir(artifactDirectory, { recursive: true });
  await page.screenshot({ path: `${artifactDirectory}${name}`, fullPage: true });
}

test('interações funcionais das quinze telas e operação financeira compartilhada', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 980 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoje no clube.' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await capture(page, 'central-after-1366.png', 1366, 980);
  await capture(page, 'central-after-390.png', 390, 844);
  await page.goto('/partida');
  await capture(page, 'pregame-after-1366.png', 1366, 980);
  await capture(page, 'pregame-after-390.png', 390, 844);
  await page.setViewportSize({ width: 1366, height: 980 });

  // 1. Calendário: muda o mês, mostra o estado vazio e abre apenas jogo confirmado.
  await page.goto('/calendario');
  await expect(page.getByText('março de 2026', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Próximo mês' }).click();
  await expect(page.getByText('abril de 2026', { exact: true })).toBeVisible();
  await expect(page.getByText(/Nenhum evento local cadastrado/)).toBeVisible();
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await page.getByRole('link', { name: /Abrir pré-jogo Palmeiras contra Corinthians/ }).click();
  await expect(page).toHaveURL(/\/partida$/);

  // 2. Base: alterna para juniores e abre relatório individual.
  await page.goto('/base');
  await page.getByRole('group', { name: 'Área da base' }).getByRole('button', { name: 'Juniores' }).click();
  await page.getByRole('button', { name: /Abrir Pedro Leme/ }).click();
  await expect(page.getByRole('status')).toContainText('atleta demonstrativo da categoria Sub-20');

  // 3. Transferências: pesquisa o catálogo real e abre detalhes sem negociar.
  await page.goto('/transferencias');
  await page.getByPlaceholder('Ex.: Lucas Evangelista').fill('Lucas Evangelista');
  await page.getByRole('button', { name: /Lucas Evangelista/ }).click();
  await expect(page.getByText(/detalhes do registro/)).toBeVisible();
  await expect(page.getByText(/Nenhuma negociação é gravada/)).toBeVisible();

  // 4. Financeiro: simular/cancelar não altera o caixa; contratar registra principal uma vez.
  await page.goto('/financeiro');
  await expect(page.getByText(/100\.000/).first()).toBeVisible();
  await page.getByRole('group', { name: 'Categoria do extrato' }).getByRole('button', { name: 'Crédito bancário' }).click();
  await expect(page.getByText('Nenhum lançamento nesta categoria.')).toBeVisible();
  await page.getByRole('button', { name: 'Simular proposta' }).click();
  await expect(page.getByText('R$ 12.000,00', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('12 pagamentos')).toBeVisible();
  await expect(page.getByText(/^Parcela \d{2} ·/)).toHaveCount(12);
  await page.getByRole('button', { name: 'Cancelar simulação' }).click();
  await expect(page.getByRole('status')).toContainText('Caixa e dívidas não foram alterados');
  await expect(page.getByText(/100\.000/).first()).toBeVisible();
  await page.getByLabel('Valor solicitado em reais').fill('0');
  await page.getByRole('button', { name: 'Simular proposta' }).click();
  await expect(page.getByRole('alert')).toContainText('valores entre');
  await page.getByLabel('Valor solicitado em reais').fill('12000');
  await page.getByRole('button', { name: 'Simular proposta' }).click();
  await page.getByRole('button', { name: 'Confirmar contratação' }).dblclick();
  await expect(page.getByRole('status')).toContainText('Caixa, dívida, extrato e projeção foram atualizados');
  await expect(page.getByText(/112\.000/).first()).toBeVisible();
  await expect(page.getByText('Empréstimos bancários em andamento').locator('..')).toContainText('1');
  await expect(page.getByRole('button', { name: 'Proposta já contratada' })).toBeDisabled();
  await expect(page.getByText(/Crédito bancário · Banco Verde/)).toHaveCount(1);
  await capture(page, 'loan-flow-1366.png', 1366, 980);
  await capture(page, 'loan-flow-390.png', 390, 844);

  // A central oferece o mesmo atalho e conserva a sessão ao trocar de rota.
  await page.getByRole('link', { name: /FUTEBAS, voltar para Hoje no clube/i }).click();
  await expect(page.getByText(/112\.000/).first()).toBeVisible();
  await page.getByRole('link', { name: 'Empréstimos bancários' }).click();
  await expect(page).toHaveURL(/\/financeiro\?panel=emprestimos$/);
  await expect(page.getByText(/112\.000/).first()).toBeVisible();
  await expect(page.getByText(/Crédito bancário · Banco Verde/)).toHaveCount(1);

  // 5. Estádio: expõe custo/prazo e aplica um único efeito de capacidade na sessão.
  await page.goto('/estadio');
  await page.getByRole('button', { name: 'Ver proposta de obra' }).click();
  await expect(page.getByRole('region', { name: 'Proposta de ampliação' })).toContainText('R$ 9,8 mi · 11 meses');
  await page.getByRole('button', { name: 'Aplicar efeito demonstrativo' }).click();
  await expect(page.getByRole('button', { name: 'Capacidade demonstrativa atualizada' })).toBeDisabled();

  // 6. Bilheteria: grava preço da competição e deixa visível a revisão.
  await page.goto('/bilheteria');
  await page.getByLabel('Novo preço do ingresso').fill('200');
  await page.getByRole('button', { name: 'Confirmar preço' }).click();
  await expect(page.getByRole('status')).toContainText('R$ 200,00');
  await page.getByLabel('Final de mando').selectOption('finalLibertadores');
  await page.getByLabel('Preço da final').fill('250');
  await page.getByRole('button', { name: 'Salvar preço da final' }).click();
  await expect(page.getByRole('status')).toContainText('R$ 250,00');

  // 7. Troféus: alterna entre o acervo e a carreira pessoal sem títulos.
  await page.goto('/trofeus');
  await expect(page.getByText('acervo histórico demonstrativo')).toBeVisible();
  await page.getByRole('group', { name: 'Galeria' }).getByRole('button', { name: 'Dirigente' }).click();
  await expect(page.getByRole('status')).toContainText('ainda não tem títulos');

  // 8. Estatísticas: alterna visão e competição, com recorte vazio explícito.
  await page.goto('/estatisticas');
  await page.getByRole('group', { name: 'Visão de estatísticas' }).getByRole('button', { name: 'Atletas' }).click();
  await expect(page.getByText('Destaque: Marlon Freitas')).toBeVisible();
  await page.getByLabel('Filtrar competição').selectOption('Copa do Brasil');
  await expect(page.getByText('0', { exact: true }).first()).toBeVisible();
  await expect(page.getByLabel('Filtrar competição')).toHaveValue('Copa do Brasil');

  // 9. Redes sociais: abre e fecha nota sem aplicar novamente a repercussão.
  await page.goto('/redes-sociais');
  await page.getByRole('button', { name: 'Abrir matéria' }).first().click();
  await expect(page.getByRole('region', { name: 'Detalhes da notícia' }).first()).toContainText('Moral do grupo +2');
  await page.getByRole('button', { name: 'Fechar matéria' }).first().click();
  await page.getByRole('button', { name: 'Abrir matéria' }).first().click();
  await expect(page.getByRole('region', { name: 'Detalhes da notícia' }).first()).toContainText('Moral do grupo +2');

  // 10. Elenco: inspeciona os dois clubes, status, fotos locais e empréstimos cedidos.
  await page.goto('/elenco?view=escalacao&player=palmeiras-marlon-freitas');
  await expect(page.getByText('Marlon Freitas', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/evento demonstrativo do save/)).toBeVisible();
  await page.getByRole('button', { name: /Marlon Freitas/ }).click();
  await expect(page.getByText('Retrato individual verificado e empacotado no projeto.')).toBeVisible();
  const palmeirasPhotos = await page.locator('button img[src^="/assets/players/palmeiras/"]').evaluateAll((nodes) => nodes.map((node) => (node as HTMLImageElement).naturalWidth > 0));
  expect(palmeirasPhotos.length).toBe(25);
  expect(palmeirasPhotos.every(Boolean)).toBeTruthy();
  await capture(page, 'roster-palmeiras-1366.png', 1366, 980);
  await capture(page, 'roster-palmeiras-390.png', 390, 844);
  await page.getByRole('group', { name: 'Clube' }).getByRole('button', { name: 'Corinthians' }).click();
  await expect(page.getByRole('group', { name: 'Clube' }).getByRole('button', { name: 'Corinthians' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Situação no clube' }).getByRole('button', { name: 'Registros CBF (39)' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('24 relacionados')).toBeVisible();
  await expect(page.getByText('8 registros CBF pendentes')).toBeVisible();
  const corinthiansPhotos = await page.locator('button img[src^="/assets/players/corinthians/"]').evaluateAll((nodes) => nodes.map((node) => (node as HTMLImageElement).naturalWidth > 0));
  expect(corinthiansPhotos.length).toBe(7);
  expect(corinthiansPhotos.every(Boolean)).toBeTruthy();
  await page.getByRole('button', { name: /Kauê Camargo/ }).click();
  await expect(page.getByText(/corte técnico não passou na revisão/)).toBeVisible();
  await page.getByRole('button', { name: /João Vitor/ }).click();
  await expect(page.getByText(/não revisado no pacote atual/)).toBeVisible();
  await capture(page, 'roster-corinthians-1366.png', 1366, 980);
  await capture(page, 'roster-corinthians-390.png', 390, 844);
  await page.getByRole('group', { name: 'Situação no clube' }).getByRole('button', { name: 'Cedido (5)' }).click();
  await expect(page.getByRole('button', { name: /Matheus Donelli/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Félix Torres/ })).toBeVisible();

  // 11. Próxima partida: produz resultado rápido e linha do tempo determinísticos.
  await page.goto('/partida');
  await page.getByRole('button', { name: /Simulação rápida/ }).click();
  await expect(page.getByText(/vitória ilustrativa/)).toBeVisible();
  await page.getByRole('button', { name: 'Fechar' }).click();
  await page.getByRole('button', { name: /Acompanhar minuto a minuto/ }).click();
  await expect(page.getByText('Gol · Palmeiras').first()).toBeVisible();

  // 12. Funcionários: abre vínculo e mostra apenas os termos divulgados.
  await page.goto('/funcionarios');
  await page.getByRole('button', { name: 'Ver vínculo' }).first().click();
  await expect(page.getByRole('region', { name: 'Vínculo de Abel Ferreira' })).toContainText('dezembro de 2027');
  await expect(page.getByRole('region', { name: 'Vínculo de Abel Ferreira' })).toContainText('remuneração não divulgada');

  // 13. Contratos: pesquisa e mostra valores explicitamente demonstrativos.
  await page.goto('/contratos');
  await page.getByLabel('Buscar contrato por jogador').fill('Lucas Evangelista');
  await page.getByRole('button', { name: /Lucas Evangelista/ }).click();
  await expect(page.getByText('SALÁRIO MENSAL · DEMO')).toBeVisible();
  await expect(page.getByText(/não são dados contratuais divulgados/)).toBeVisible();

  // 14. Patrocinadores: abre uma oferta com seus termos e sem assinar.
  await page.goto('/patrocinadores');
  await page.getByRole('button', { name: /Nova oferta demonstrativa/ }).click();
  await expect(page.getByRole('region', { name: 'Termos Nova oferta demonstrativa' })).toContainText('R$ 3,1 mi');
  await expect(page.getByRole('region', { name: 'Termos Nova oferta demonstrativa' })).toContainText('nenhuma assinatura é efetivada');

  // 15. Outras competições: troca associação e atualiza liga/tabela locais.
  await page.goto('/outras-competicoes');
  await expect(page.getByRole('heading', { name: 'Primeira Liga' })).toBeVisible();
  await page.getByLabel('Selecionar associação').selectOption('Espanha');
  await expect(page.getByRole('heading', { name: 'LaLiga' })).toBeVisible();
  await expect(page.getByText('Atlético de Madrid')).toBeVisible();
});

test('build publicado atende 390 e 1366 px em todas as rotas, mantém teclado e escudos', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  for (const [title, route] of routes) {
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(title);
    const widths = await page.evaluate(() => ({ viewport: innerWidth, content: document.documentElement.scrollWidth }));
    expect(widths.content, `${route} horizontal overflow at ${widths.viewport}px`).toBeLessThanOrEqual(widths.viewport);
  }

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoje no clube.' })).toBeVisible();
  await page.getByRole('link', { name: /FUTEBAS, voltar para Hoje no clube/i }).focus();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus-visible')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/calendario$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Calendário');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Hoje no clube.' })).toBeVisible();
  await expect(page.getByText('18 MAR · 2026')).toBeVisible();
  const crests = await page.locator('section[aria-labelledby="next-match-title"] img').evaluateAll((nodes) => nodes.map((node) => ({ src: (node as HTMLImageElement).getAttribute('src'), loaded: (node as HTMLImageElement).naturalWidth > 0 })));
  expect(crests).toHaveLength(2);
  expect(crests.every((crest) => crest.src?.startsWith('/assets/') && crest.loaded)).toBeTruthy();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoje no clube.' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await capture(page, 'central-after-390.png', 390, 844);
  for (const [title, route] of routes) {
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(title);
    const widths = await page.evaluate(() => ({ viewport: innerWidth, content: document.documentElement.scrollWidth }));
    expect(widths.content, `${route} horizontal overflow at ${widths.viewport}px`).toBeLessThanOrEqual(widths.viewport);
  }
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  const mobileMenu = page.locator('#mobile-destinations');
  await expect(mobileMenu.getByRole('link')).toHaveCount(15);
  for (const [, route] of routes) await expect(mobileMenu.locator(`a[href="${route}"]`)).toBeVisible();
});
