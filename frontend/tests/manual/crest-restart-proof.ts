// Run after the E2E suite with TASK0171_RESTART_PROOF=keep and after npm run build.
// Playwright's first API/frontend/worker processes must have exited before this starts.
import { readFile, writeFile, unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import { chromium, expect } from "@playwright/test";
import { createBackendComposition } from "../../../backend/src/shared/composition.js";
import { buildServer } from "../../../backend/src/presentation/http/server.js";
import { parseApiConfig } from "../../../backend/src/presentation/http/api-config.js";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readTestDatabaseSettings } from "../../../backend/src/shared/config/database-config.js";
import { assertLoaded } from "./crest-scenario.js";

const input = JSON.parse(await readFile("test-results/crest-restart-private.json","utf8"));
const composition = createBackendComposition("test");
const server = buildServer(parseApiConfig({...process.env,API_LOG_LEVEL:"silent",AUTH_ALLOWED_ORIGIN:"http://127.0.0.1:4173"}),composition.application,composition.authApplication,composition.savesApplication,composition.catalogApplication,composition.worldStateReader,composition.tacticsApplication);
const preview = spawn(process.execPath,["node_modules/vite/bin/vite.js","preview","--config","frontend/vite.config.ts","--outDir","frontend/dist","--host","127.0.0.1","--port","4173","--strictPort"],{windowsHide:true,stdio:"pipe"});
const browser = await chromium.launch();
const pool = createPostgresPool(readTestDatabaseSettings().migratorUrl,1);
try {
  await composition.verifyRuntimeDatabase(); await server.listen({host:"127.0.0.1",port:3000});
  await expect.poll(async ()=>fetch("http://127.0.0.1:4173").then(r=>r.status).catch(()=>0)).toBe(200);
  const context = await browser.newContext({storageState:input.storageState}); const page = await context.newPage();
  const observations = [];
  for(const model of input.models) {
    const response = await context.request.get(`http://127.0.0.1:3000/saves/${model.id}`);
    expect(response.ok()).toBe(true);
    const {save} = await response.json();
    expect(save.catalogVersion).toBe(model.catalog_version_sha256);
    const club = save.club.id;
    const started = performance.now();
    await page.goto(`http://127.0.0.1:4173/career/${model.id}/squad`);
    const src = await assertLoaded(page,club);
    await expect(page.locator(".squad-row").first()).toBeVisible();
    await page.reload(); await assertLoaded(page,club);await expect(page.locator(".squad-row").first()).toBeVisible();
    observations.push({saveId:model.id,clubId:club,worldModel:model.world_model,src,elapsedMs:Math.round(performance.now()-started)});
  }
  expect(observations.some(o=>o.worldModel===1)).toBe(true);expect(observations.some(o=>o.worldModel===2)).toBe(true);
  await page.screenshot({path:"docs/entregas/evidencias/TASK-017.1/build-rota-profunda.png"});
  await writeFile("docs/entregas/evidencias/TASK-017.1/restart-build.json",JSON.stringify({restartedApi:true,restartedFrontend:true,build:true,observations},null,2)+"\n");
} finally {
  await browser.close(); await server.close(); await composition.close(); preview.kill();
  await pool.query("DELETE FROM accounts WHERE id=$1",[input.accountId]); await pool.end();
  await unlink("test-results/crest-restart-private.json");
}
