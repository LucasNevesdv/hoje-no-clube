// npm run dev; personal career and official catalog are strictly read-only.
import { randomBytes, createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect, type BrowserContext } from "@playwright/test";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readMigratorDatabaseUrl } from "../../../backend/src/shared/config/database-config.js";
import { assertLoaded } from "./crest-scenario.js";
import { loadedPortrait } from "./portrait-scenario.js";
import type {TacticsView} from "../../src/api/tactics-api.js";

const pool = createPostgresPool(readMigratorDatabaseUrl("development"), 1);
const browser = await chromium.launch();
const token = randomBytes(32).toString("base64url"), tokenHash = createHash("sha256").update(token).digest("hex");
const baseURL = "http://127.0.0.1:5173", evidence = "docs/entregas/evidencias/TASK-019";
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
    if(label==="desktop") { await page.locator('[data-panel-id="squad-tactics"]').focus(); await page.keyboard.press("Enter"); }
    else await page.locator('[data-panel-id="squad-tactics"]').tap();
    const responsePromise=page.waitForResponse(r=>r.url().endsWith("/tactics?base=true")&&r.status()===200);
    const editorLink=page.getByRole("link",{name:"Escala\u00e7\u00e3o",exact:true});
    if(label==="desktop"){await editorLink.focus();await page.keyboard.press("Enter");}else await editorLink.tap();
    const tactics:TacticsView=await(await responsePromise).json();
    await expect(page.locator(".field-player")).toHaveCount(11);
    expect(tactics.confirmed).toBeNull();expect(tactics.players.length).toBeGreaterThan(0);
    await page.locator(".field-player").first().click();
    const portrait=await loadedPortrait(page.locator(".tactics-candidate .player-portrait").first());
    await assertLoaded(page,save.club_id);
    await page.locator(".tactics-field").scrollIntoViewIfNeeded();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
    await page.screenshot({path:`${evidence}/oficial-editor-${label}.png`,fullPage:true});
    expect(individualRequests).toEqual([]);
    proofs.push({viewport:[width,height],total:tactics.players.length,confirmed:tactics.confirmed,context:tactics.context,portrait,availability:tactics.players.map(p=>({id:p.occurrenceId,name:p.name,availability:p.availability})),individualProfileRequests:0});
    await page.close(); if(current!==context) await current.close();
  }
  const after = await fingerprint(); expect(after).toEqual(before); expect(writes).toEqual([]); expect(externalImages).toEqual([]);
  await writeFile(`${evidence}/dev-readonly.json`,JSON.stringify({command:"npm run dev",database:"gestor_futebol_dev",save,proofs,before,after,worldAndCatalogUnchanged:true,writeRequests:writes,externalImages,temporaryAuthSessionRemoved:true},null,2)+"\n");
  console.log(JSON.stringify({proofs,worldAndCatalogUnchanged:true}));
} finally { await browser.close(); await pool.query("DELETE FROM auth_sessions WHERE token_hash=$1",[tokenHash]); await pool.end(); }
