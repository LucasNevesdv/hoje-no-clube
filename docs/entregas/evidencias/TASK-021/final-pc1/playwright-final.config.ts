import { defineConfig } from '@playwright/test';
import original from '../../../../../playwright.config.js';

export default defineConfig({
  ...original,
  testDir: '.',
  testMatch: 'final.spec.ts',
  reporter: [['list']],
  outputDir: 'test-results/task021-final-pc1',
  webServer: (original.webServer as Array<Record<string, unknown>>).map(server => ({...server, cwd: process.cwd()}))
});
