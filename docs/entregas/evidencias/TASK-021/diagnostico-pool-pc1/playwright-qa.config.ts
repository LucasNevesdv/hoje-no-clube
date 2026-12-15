import {defineConfig} from '@playwright/test';
import original from '../../../../../playwright.config.js';
export default defineConfig({
  ...original,
  testDir: '.',
  testMatch: process.env.QA_TEST_MATCH ?? 'control.spec.ts',
  reporter: [['list']],
  outputDir: 'docs/entregas/evidencias/TASK-021/diagnostico-pool-pc1/playwright-output',
  webServer: (original.webServer as Array<Record<string,unknown>>).map(server=>({...server,cwd:process.cwd()}))
});
