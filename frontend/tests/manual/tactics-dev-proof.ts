// Read-only verification against the normal npm run dev and the official catalog.
import {randomBytes,createHash} from "node:crypto";
import {writeFile,mkdir} from "node:fs/promises";
import {chromium,expect} from "@playwright/test";
import {createPostgresPool} from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import {readMigratorDatabaseUrl} from "../../../backend/src/shared/config/database-config.js";
import {assertLoaded} from "./crest-scenario.js";

const pool=createPostgresPool(readMigratorDatabaseUrl("development"),1);
const browser=await chromium.launch();
const token=randomBytes(32).toString("base64url"),tokenHash=createHash("sha256").update(token).digest("hex");
const baseURL="http://127.0.0.1:5173",evidence="docs/entregas/evidencias/TASK-018/revisao";
try {
  expect((await pool.query("SELECT current_database() AS db")).rows[0].db).toBe("gestor_futebol_dev");
  const save=(await pool.query("SELECT s.id,s.account_id,s.club_id,s.manager_name,s.world_date::text,s.revision::text,s.catalog_version_sha256,slots.slot_number FROM saves s JOIN account_save_slots slots ON slots.save_id=s.id AND slots.account_id=s.account_id WHERE s.id='2b0feaad-341d-5d87-881d-fad9ed1046ad'")).rows[0];
  expect(save.club_id).toBe("c_958561530db5b3b2");expect(save.manager_name).toBe("teste");expect(save.slot_number).toBe(1);
  const fingerprint=async()=>{
    const result:Record<string,unknown>={};
    for(const table of ["saves","save_worlds","save_world_initializations","save_world_players","save_world_player_contracts","save_world_clubs","save_world_matches","save_world_standings","save_world_player_overrides","save_world_player_contract_overrides","save_world_club_overrides","save_tactics","events","command_receipts"])
      result[table]=(await pool.query(`SELECT count(*)::int AS count,md5(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text))) AS hash FROM ${table} t WHERE ${table==="saves"?"id":"save_id"}=$1`,[save.id])).rows[0];
    for(const table of ["catalog_import_versions","catalog_players","catalog_clubs","catalog_coaches","catalog_world_base_versions"])
      result[table]=(await pool.query(`SELECT count(*)::int AS count,md5(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text))) AS hash FROM ${table} t WHERE source_sha256=$1`,[save.catalog_version_sha256])).rows[0];
    return result;
  };
  const before=await fingerprint();
  const confirmed=(await pool.query("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2 AND club_id=$3",[save.account_id,save.id,save.club_id])).rows[0]?.confirmed??null;
  const preview=confirmed?.lineup.formation??"Formação não confirmada";
  const officialFormations=(await pool.query("SELECT DISTINCT preferred_formation FROM catalog_coaches WHERE source_sha256=$1 ORDER BY preferred_formation",[save.catalog_version_sha256])).rows.map(row=>row.preferred_formation);
  const officialStyles=(await pool.query("SELECT DISTINCT preferred_style FROM catalog_coaches WHERE source_sha256=$1 ORDER BY preferred_style",[save.catalog_version_sha256])).rows.map(row=>row.preferred_style);
  await pool.query("INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '30 minutes')",[tokenHash,save.account_id]);
  const context=await browser.newContext({baseURL,viewport:{width:1440,height:900},locale:"pt-BR"});
  await context.addCookies([{name:"futebas_session",value:token,domain:"127.0.0.1",path:"/",httpOnly:true,sameSite:"Lax"}]);
  const writes:string[]=[];
  await context.route("http://127.0.0.1:3000/**",async route=>{
    if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){writes.push(route.request().url());await route.abort();}else await route.continue();
  });
  const page=await context.newPage();await page.goto("/saves");await assertLoaded(page,save.club_id);
  const start=performance.now();
  await page.locator(".save-card").filter({has:page.locator(`[data-club-id="${save.club_id}"]`)}).getByRole("button",{name:"Continuar jogo"}).click();
  await expect(page.locator(".squad-preview")).toContainText(preview);await assertLoaded(page,save.club_id);
  const centralMs=Math.round(performance.now()-start);
  const assessment=await page.evaluate(async id=>{const start=performance.now();const r=await fetch(`http://127.0.0.1:3000/saves/${id}/tactics`,{credentials:"include"});return {status:r.status,ms:Math.round(performance.now()-start),body:await r.json()};},save.id);
  expect(assessment.status).toBe(200);expect(assessment.body.confirmed).toEqual(confirmed);expect(assessment.body.players).toHaveLength(22);
  expect(assessment.body.supported.formations.map((f:{id:string})=>f.id).sort()).toEqual(officialFormations);
  expect(officialStyles).toHaveLength(6);
  expect(assessment.body.compatibility.coach).toMatchObject({sourceStyle:"proposicao_ofensiva",preferredStyle:"offensive_proposition",alignment:!confirmed?"unknown":confirmed.lineup.tactic.style==="offensive_proposition"?"aligned":"different_choice"});
  expect(assessment.body.compatibility.suggestion).toEqual({style:"offensive_proposition",requiresConfirmation:true});
  await mkdir(evidence,{recursive:true});
  await page.locator('[data-panel-id="squad-tactics"]').scrollIntoViewIfNeeded();
  await page.screenshot({path:`${evidence}/dev-desktop.png`,fullPage:true});
  await page.locator('[data-panel-id="squad-tactics"]').focus();await page.keyboard.press("Enter");await expect(page.locator(".squad-row")).toHaveCount(22);
  await page.getByText("Central da carreira",{exact:false}).click();await expect(page.locator(".squad-preview")).toContainText(preview);
  const phoneContext=await browser.newContext({baseURL,viewport:{width:844,height:390},hasTouch:true,isMobile:true,storageState:await context.storageState()});
  await phoneContext.route("http://127.0.0.1:3000/**",async route=>{if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){writes.push(route.request().url());await route.abort();}else await route.continue();});
  const phone=await phoneContext.newPage();await phone.goto(`/career/${save.id}`);await expect(phone.locator(".squad-preview")).toContainText(preview);await assertLoaded(phone,save.club_id);
  await phone.locator('[data-panel-id="squad-tactics"]').scrollIntoViewIfNeeded();await phone.screenshot({path:`${evidence}/dev-landscape.png`});
  await phone.locator('[data-panel-id="squad-tactics"]').tap();await expect(phone.locator(".squad-row")).toHaveCount(22);
  await phone.getByText("Central da carreira",{exact:false}).tap();await expect(phone.locator(".squad-preview")).toContainText(preview);
  expect(await phone.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
  const after=await fingerprint();expect(after).toEqual(before);expect(writes).toEqual([]);
  await writeFile(`${evidence}/dev-readonly.json`,JSON.stringify({command:"npm run dev",database:"gestor_futebol_dev",save,centralMs,assessmentMs:assessment.ms,confirmed:assessment.body.confirmed,context:assessment.body.context,players:assessment.body.players.length,officialFormations,officialStyles,compatibility:assessment.body.compatibility,availabilityExample:assessment.body.players[0].availability,worldAndCatalogUnchanged:true,before,after,writeRequests:writes,temporaryAuthSessionRemoved:true},null,2)+"\n");
} finally {await browser.close();await pool.query("DELETE FROM auth_sessions WHERE token_hash=$1",[tokenHash]);await pool.end();}
