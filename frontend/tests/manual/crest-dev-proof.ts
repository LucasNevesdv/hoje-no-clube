// Run while the normal `npm run dev` supervisor is serving the development catalog.
// Only a temporary authentication session is inserted/deleted. All save/world requests are GET.
import { randomBytes, createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readMigratorDatabaseUrl } from "../../../backend/src/shared/config/database-config.js";
import { assertLoaded } from "./crest-scenario.js";

const pool = createPostgresPool(readMigratorDatabaseUrl("development"),1);
const browser = await chromium.launch();
const token = randomBytes(32).toString("base64url");
const tokenHash = createHash("sha256").update(token).digest("hex");
const baseURL = "http://127.0.0.1:5173";
const evidence = "docs/entregas/evidencias/TASK-017.1";
try {
  expect((await pool.query("SELECT current_database() AS db")).rows[0].db).toBe("gestor_futebol_dev");
  const save = (await pool.query("SELECT s.id,s.account_id,s.club_id,slots.slot_number,s.manager_name FROM saves s JOIN account_save_slots slots ON slots.save_id=s.id AND slots.account_id=s.account_id WHERE s.id='2b0feaad-341d-5d87-881d-fad9ed1046ad'")).rows[0];
  expect(save.club_id).toBe("c_958561530db5b3b2");expect(save.manager_name).toBe("teste");expect(save.slot_number).toBe(1);
  const fingerprint = async () => {
    const tables = ["saves","save_worlds","save_world_initializations","save_world_players","save_world_player_contracts","save_world_clubs","save_world_matches","save_world_standings","save_world_player_overrides","save_world_player_contract_overrides","save_world_club_overrides"];
    const results: Record<string,unknown> = {};
    for (const table of tables) results[table] = (await pool.query(`SELECT count(*)::int AS count,md5(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text))) AS hash FROM ${table} t WHERE ${table==="saves"?"id":"save_id"}=$1`,[save.id])).rows[0];
    return results;
  };
  const before = await fingerprint();
  await pool.query("INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '30 minutes')",[tokenHash,save.account_id]);
  const context = await browser.newContext({baseURL,viewport:{width:1440,height:900},locale:"pt-BR"});
  await context.addCookies([{name:"futebas_session",value:token,domain:"127.0.0.1",path:"/",httpOnly:true,sameSite:"Lax"}]);
  const writes: string[] = [];
  await context.route("http://127.0.0.1:3000/**",async route=>{
    if(!["GET","HEAD","OPTIONS"].includes(route.request().method())) {writes.push(route.request().url());await route.abort();}
    else await route.continue();
  });
  const page = await context.newPage();const requests:string[]=[];
  page.on("request",request=>{if(request.url().includes("/club-crests/"))requests.push(request.url());});
  await page.goto("/saves");await assertLoaded(page,save.club_id);
  await page.screenshot({path:`${evidence}/dev-vagas.png`});
  const start = performance.now();
  await page.locator(".save-card").filter({has:page.locator(`[data-club-id="${save.club_id}"]`)}).getByRole("button",{name:"Continuar jogo"}).click();
  await expect(page).toHaveURL(`${baseURL}/career/${save.id}`);await assertLoaded(page,save.club_id);
  await expect(page.locator(".squad-preview")).toContainText("profissionais");
  const centralMs = Math.round(performance.now()-start);
  await page.screenshot({path:`${evidence}/dev-central.png`});
  const centralImages = requests.filter(url=>url.endsWith(".webp"));
  const centralIndexRequests = requests.filter(url=>url.endsWith("index.json")).length;
  await page.locator('[data-panel-id="squad-tactics"]').focus();await page.keyboard.press("Enter");
  await assertLoaded(page,save.club_id);await expect(page.locator(".squad-row").first()).toBeVisible();
  await page.screenshot({path:`${evidence}/dev-elenco.png`});
  await page.getByText("Central da carreira",{exact:false}).click();await assertLoaded(page,save.club_id);
  await page.goto("/saves/new?slot=4");
  await page.getByLabel("Nome do gestor").fill("Conferência de leitura");
  for(const [label,value] of [["País","Alemanha"],["Divisão","Bundesliga"]]) {
    await page.getByRole("combobox",{name:label,exact:true}).fill(value);
    await page.getByRole("option",{name:value,exact:true}).click();
  }
  await page.getByLabel("Buscar clube").fill("Bayern");await assertLoaded(page,"c_0fd83f65af3938e6");
  await page.getByRole("button",{name:/Bayern/}).click();
  await assertLoaded(page,"c_0fd83f65af3938e6",".creation-preview .club-crest");
  await expect(page.locator('select option[value="1"]')).toHaveText("Vaga 1 · Novorizontino - ANO 2027");
  await expect(page.locator('select option[value="1"]')).toBeDisabled();
  await expect(page.getByLabel("Nome do gestor")).toHaveValue("Conferência de leitura");
  await page.screenshot({path:`${evidence}/dev-bayern-novorizontino.png`,fullPage:true});
  const phoneContext = await browser.newContext({baseURL,viewport:{width:844,height:390},hasTouch:true,isMobile:true,storageState:await context.storageState()});
  await phoneContext.route("http://127.0.0.1:3000/**",route=>["GET","HEAD","OPTIONS"].includes(route.request().method())?route.continue():route.abort());
  const phone=await phoneContext.newPage();await phone.goto(`/career/${save.id}`);await assertLoaded(phone,save.club_id);
  await phone.screenshot({path:`${evidence}/dev-central-telefone.png`});
  await phone.locator('[data-panel-id="squad-tactics"]').tap();await assertLoaded(phone,save.club_id);
  await expect(phone.locator(".squad-row").first()).toBeVisible();
  expect(await phone.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
  await phone.screenshot({path:`${evidence}/dev-elenco-telefone.png`});
  await phone.getByText("Central da carreira",{exact:false}).tap();await assertLoaded(phone,save.club_id);
  const after = await fingerprint();expect(after).toEqual(before);expect(writes).toEqual([]);
  expect(requests.every(url=>url.startsWith(baseURL))).toBe(true);
  expect(centralIndexRequests).toBe(1);
  await writeFile(`${evidence}/dev-readonly.json`,JSON.stringify({command:"npm run dev",database:"gestor_futebol_dev",saveId:save.id,worldUnchanged:true,before,after,centralMs,centralImages:[...new Set(centralImages)],centralIndexRequests,images:[...new Set(requests.filter(url=>url.endsWith(".webp")))],writeRequests:writes,temporaryAuthSessionRemoved:true},null,2)+"\n");
} finally {
  await browser.close();await pool.query("DELETE FROM auth_sessions WHERE token_hash=$1",[tokenHash]);await pool.end();
}
