// npm run dev; personal career and official catalog are strictly read-only.
import { randomBytes, createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect, type BrowserContext } from "@playwright/test";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readMigratorDatabaseUrl } from "../../../backend/src/shared/config/database-config.js";
import { assertLoaded } from "./crest-scenario.js";
import { loadedPortrait } from "./portrait-scenario.js";
import type { SquadPlayer } from "../../src/features/squad/squad-api.js";

const pool = createPostgresPool(readMigratorDatabaseUrl("development"), 1);
const browser = await chromium.launch();
const token = randomBytes(32).toString("base64url"), tokenHash = createHash("sha256").update(token).digest("hex");
const baseURL = "http://127.0.0.1:5173", evidence = "docs/entregas/evidencias/TASK-018.1";
try {
  expect((await pool.query("SELECT current_database() AS db")).rows[0].db).toBe("gestor_futebol_dev");
  const save = (await pool.query("SELECT s.id,s.account_id,s.club_id,s.manager_name,s.world_date::text,s.revision::text,s.catalog_version_sha256,slots.slot_number FROM saves s JOIN account_save_slots slots ON slots.save_id=s.id AND slots.account_id=s.account_id WHERE s.id='2b0feaad-341d-5d87-881d-fad9ed1046ad'")).rows[0];
  expect(save.club_id).toBe("c_958561530db5b3b2"); expect(save.manager_name).toBe("teste"); expect(save.slot_number).toBe(1);
  const fingerprint = async () => {
    const result: Record<string, unknown> = {};
    for (const table of ["saves","save_worlds","save_world_initializations","save_world_players","save_world_player_contracts","save_world_clubs","save_world_matches","save_world_standings","save_world_player_overrides","save_world_player_contract_overrides","save_world_club_overrides","save_tactics","events","command_receipts"])
      result[table] = (await pool.query(`SELECT count(*)::int AS count,md5(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text))) AS hash FROM ${table} t WHERE ${table==="saves"?"id":"save_id"}=$1`,[save.id])).rows[0];
    for (const table of ["catalog_import_versions","catalog_players","catalog_clubs","catalog_coaches","catalog_world_base_versions"])
      result[table] = (await pool.query(`SELECT count(*)::int AS count,md5(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text))) AS hash FROM ${table} t WHERE source_sha256=$1`,[save.catalog_version_sha256])).rows[0];
    return result;
  };
  const before = await fingerprint();
  await pool.query("INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '30 minutes')",[tokenHash,save.account_id]);
  const writes: string[] = [], externalImages: string[] = [];
  const protect = async (context: BrowserContext) => {
    await context.route("http://127.0.0.1:3000/**", async route => {
      if (!["GET","HEAD","OPTIONS"].includes(route.request().method())) { writes.push(route.request().url()); await route.abort(); }
      else await route.continue();
    });
    context.on("request", request => { if(request.resourceType()==="image" && !request.url().startsWith(baseURL)) externalImages.push(request.url()); });
  };
  const context = await browser.newContext({baseURL,viewport:{width:1440,height:900},locale:"pt-BR"});
  await context.addCookies([{name:"futebas_session",value:token,domain:"127.0.0.1",path:"/",httpOnly:true,sameSite:"Lax"}]);
  await protect(context);
  await mkdir(evidence,{recursive:true});
  const proofs = [];
  for (const [width,height,label] of [[1440,900,"desktop"],[844,390,"844"],[667,375,"667"]] as const) {
    const current = label==="desktop" ? context : await browser.newContext({baseURL,viewport:{width,height},hasTouch:true,isMobile:true,locale:"pt-BR",storageState:await context.storageState()});
    if(current!==context) await protect(current);
    const page = await current.newPage();
    await page.goto(`/career/${save.id}`); await assertLoaded(page,save.club_id);
    const individualRequests: string[] = [];
    page.on("request",r => { if(/\/world\/players\/[^/?]+/.test(r.url())) individualRequests.push(r.url()); });
    const responsePromise = page.waitForResponse(r => r.url().includes("/world/roster?") && r.status()===200);
    if(label==="desktop") { await page.locator('[data-panel-id="squad-tactics"]').focus(); await page.keyboard.press("Enter"); }
    else await page.locator('[data-panel-id="squad-tactics"]').tap();
    const roster: {players:SquadPlayer[]} = await (await responsePromise).json();
    await expect(page.locator(".squad-row")).toHaveCount(roster.players.length);
    await assertLoaded(page,save.club_id);
    const player = roster.players.find(p => p.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()==="fabricio daniel");
    if(!player) throw new Error("Fabrício Daniel not found in official career");
    const row = page.locator(`[id="player-${player.occurrenceId}"]`);
    const beforeFilter = await loadedPortrait(row.locator(".player-portrait"));
    await page.getByLabel("Buscar jogador").fill(player.name);
    await page.getByLabel("Ordenar por").selectOption("overall");
    await page.getByLabel("Posição",{exact:true}).selectOption(player.primaryPosition);
    await expect(row.locator(".squad-overall strong")).toHaveText(String(player.overall));
    expect(await loadedPortrait(row.locator(".player-portrait"))).toEqual(beforeFilter);
    expect(individualRequests).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth-innerWidth)).toBe(0);
    await page.screenshot({path:`${evidence}/oficial-elenco-${label}.png`});
    if(label==="desktop") { await row.focus(); await page.keyboard.press("Enter"); } else await row.tap();
    await expect(page.locator(".player-hero h1")).toHaveText(player.name);
    await expect(page.locator(".player-quality strong")).toHaveText(String(player.overall));
    expect(await loadedPortrait(page.locator(".player-hero .player-portrait"))).toEqual(beforeFilter);
    expect(await page.evaluate(() => document.documentElement.scrollWidth-innerWidth)).toBe(0);
    await page.screenshot({path:`${evidence}/oficial-ficha-${label}.png`});
    await page.getByText("Voltar ao elenco",{exact:false}).click();
    await expect(row).toBeFocused();
    await page.reload();
    await expect(page.getByLabel("Buscar jogador")).toHaveValue(player.name);
    await expect(page.getByLabel("Ordenar por")).toHaveValue("overall");
    await expect(page.getByLabel("Posição",{exact:true})).toHaveValue(player.primaryPosition);
    expect(await loadedPortrait(row.locator(".player-portrait"))).toEqual(beforeFilter);
    await expect(row.locator(".squad-overall strong")).toHaveText(String(player.overall));
    proofs.push({viewport:[width,height],total:roster.players.length,player:{id:player.occurrenceId,name:player.name,overall:player.overall,portrait:beforeFilter},individualProfileRequestsBeforeOpening:0,identityAfterSortFilterProfileReturnReload:true});
    await page.close(); if(current!==context) await current.close();
  }
  const after = await fingerprint(); expect(after).toEqual(before); expect(writes).toEqual([]); expect(externalImages).toEqual([]);
  await writeFile(`${evidence}/dev-readonly.json`,JSON.stringify({command:"npm run dev",database:"gestor_futebol_dev",save,proofs,before,after,worldAndCatalogUnchanged:true,writeRequests:writes,externalImages,temporaryAuthSessionRemoved:true},null,2)+"\n");
  console.log(JSON.stringify({proofs,worldAndCatalogUnchanged:true}));
} finally { await browser.close(); await pool.query("DELETE FROM auth_sessions WHERE token_hash=$1",[tokenHash]); await pool.end(); }
