# Futebas Manager · T01

Protótipo local da central **Hoje no clube**, com as 15 rotas de navegação e um cenário demonstrativo determinístico.

## Requisitos

- Node.js 20 ou superior
- pnpm 9

## Comandos na raiz

```powershell
pnpm install
pnpm dev
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm --filter @futebas/web test:e2e
```

O servidor local abre em `http://127.0.0.1:5173`. As capturas e o fluxo Playwright de aceite usam o build de produção no preview `http://127.0.0.1:4173`.

## Dados demonstrativos

O cenário esportivo, os tipos e as projeções de tela ficam em `apps/web/src/data/scenario.ts`; consultas ficam em `apps/web/src/domain/queries.ts`. Resultados, finanças, notícias, tabelas, negociações e efeitos de moral são exemplos sintéticos e não são gravados. Os escudos e o retrato estão incluídos em `apps/web/public/assets`, com créditos e procedência em [ASSET_SOURCES.md](apps/web/public/assets/ASSET_SOURCES.md). Fontes Inter e Barlow Condensed são empacotadas durante o build.

Na central, a seção recolhível “Prévia de estados da central” expõe os modos `?estado=sem-alertas` e `?estado=erro`; a falha pode ser recuperada pelo botão de nova leitura. O dia esportivo permanece fixo em 18/03/2026 neste protótipo.

## Estrutura

- `apps/web/src/data`: cenário local imutável
- `apps/web/src/domain`: consultas e destinos tipados
- `apps/web/src/components`: shell, escudos e retratos com fallback
- `apps/web/src/pages`: central e recortes por destino
- `apps/web/src/test`: testes de componente e estados da central
- `apps/web/e2e`: verificação de rotas, histórico, teclado, larguras e fluxos da T01
- `artifacts/t01`: capturas da central em 390 px e 1366 px
