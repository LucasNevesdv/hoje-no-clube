import {defineConfig} from '@playwright/test';

// Start `npm run dev` separately through qa-run.ps1; this config never resets a database.
export default defineConfig({
  testDir: '.', testMatch: 'browser.spec.ts', workers: 1, fullyParallel: false,
  reporter: [['list']], outputDir: 'test-results/task022-independent-qa',
  use: {baseURL: 'http://127.0.0.1:5173', headless: true, locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo', trace: 'retain-on-failure', screenshot: 'only-on-failure'}
});
