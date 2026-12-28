import { expect, test, type Browser, type Page } from "@playwright/test";
import type { Pool } from "pg";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { prepareCrestTestCatalog, officialVersion } from "./crest-test-catalog.js";
import { resolveCrest, type CrestIndex } from "../../src/features/club-crest/crest-index.js";
import registry from "../../src/features/club-crest/registry.json" with { type: "json" };
import { WEB_BASE_URL, redirectLegacyApiRequests } from "../e2e/test-urls.js";

const novori = "c_958561530db5b3b2";
const bayern = "c_0fd83f65af3938e6";
const pending = "c_0d3e36219f68c165";
async function measured<T>(step:string,operation:()=>Promise<T>):Promise<T>{
  const started=performance.now();
  console.info(`FUTEBAS_E2E_PROGRESS ${JSON.stringify({at:new Date().toISOString(),step:`crest-scenario:${step}`,phase:"start"})}`);
  try{
    return await operation();
  }finally{
    console.info(`FUTEBAS_E2E_PROGRESS ${JSON.stringify({at:new Date().toISOString(),step:`crest-scenario:${step}`,phase:"end",durationMs:Math.round(performance.now()-started)})}`);
  }
}

export async function assertLoaded(page: Page, id: string, selector = ".club-crest") {
  const crest = page.locator(`${selector}[data-club-id="${id}"]`).first();
  await expect(crest).toHaveAttribute("data-crest-status","available");
  await expect.poll(() => crest.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0)).toBe(true);
  const src = await crest.locator("img").getAttribute("src");
  expect(src).toContain(`${id}.webp`);
  expect(src).toMatch(/^\/club-crests\/[a-f0-9]{64}\//);
  return src!;
}
async function openSavesAndWait(page:Page,count:number) {
  const started=performance.now();
  const responsePromise=page.waitForResponse(response=>new URL(response.url()).pathname==="/saves"&&response.request().method()==="GET",{timeout:30000});
  await page.goto("/saves");
  const response=await responsePromise;
  if(!response.ok())throw new Error(`GET /saves respondeu HTTP ${response.status()}: ${await response.text()}`);
  await expect(page.locator(".save-card")).toHaveCount(count,{timeout:30000});
  return Math.round(performance.now()-started);
}
export async function crestScenario(page: Page, browser: Browser, pool: Pool, accountId: string) {
  const evidence = test.info().outputPath("crest-evidence");
  await measured("prepare-official-catalog",()=>prepareCrestTestCatalog(pool));
  const previous = (await pool.query("SELECT source_sha256 FROM catalog_import_versions WHERE is_active")).rows[0]?.source_sha256;
  const requests: string[] = [];
  page.on("request",request => { if(request.url().includes("/club-crests/")) requests.push(request.url()); });
  await mkdir(evidence,{recursive:true});
  try {
    await measured("activate-official-catalog",async()=>{
      await pool.query("UPDATE catalog_import_versions SET is_active=false WHERE is_active");
      await pool.query("UPDATE catalog_import_versions SET is_active=true WHERE source_sha256=$1",[officialVersion]);
    });
    await measured("install-legacy-model-fixture",async()=>{
      await pool.query(`CREATE OR REPLACE FUNCTION task0171_legacy() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.manager_name='Escudos legado' THEN NEW.world_model=1; END IF; RETURN NEW; END $$`);
      await pool.query("CREATE TRIGGER task0171_legacy BEFORE INSERT ON saves FOR EACH ROW EXECUTE FUNCTION task0171_legacy()");
    });
    const create = (slot: number, name: string, clubId = novori) => page.evaluate(async body => {
      const response = await fetch("http://127.0.0.1:3000/saves",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(body)});
      if (!response.ok) throw new Error(`Create: ${response.status} ${await response.text()}`);
      return (await response.json()).save.id as string;
    },{managerName:name,catalogVersion:officialVersion,clubId,slotNumber:slot});
    const ready = async (id:string) => expect.poll(async ()=>(await pool.query("SELECT lifecycle_state FROM saves WHERE id=$1 AND account_id=$2",[id,accountId])).rows[0]?.lifecycle_state,{timeout:180000}).toBe("ready");
    const legacy = await measured("create-and-prepare-snapshot-v1-career",async()=>{const id=await create(1,"Escudos legado");await ready(id);return id;});
    await measured("remove-legacy-model-fixture",async()=>{
      await pool.query("DROP TRIGGER task0171_legacy ON saves");
      await pool.query("DROP FUNCTION task0171_legacy()");
    });
    await measured("open-first-saves-list",async()=>{await openSavesAndWait(page,1);await assertLoaded(page,novori);});
    await page.screenshot({path:`${evidence}/vagas-desktop.png`});
    const choose = async (label:string,value:string) => {
      await page.getByRole("combobox",{name:label,exact:true}).fill(value);
      await page.getByRole("option",{name:value,exact:true}).click();
    };
    await page.locator(".slot-empty").filter({hasText:"Vaga 2"}).getByRole("button",{name:"Novo jogo"}).click();
    await page.getByLabel("Nome do gestor").fill("Escudos Bayern");
    await choose("País","Alemanha"); await choose("Divisão","Bundesliga");
    await page.getByLabel("Buscar clube").fill("Bayern");
    await assertLoaded(page,bayern);
    await page.getByRole("button",{name:/Bayern/}).click();
    await assertLoaded(page,bayern,".creation-preview .club-crest");
    await expect(page.locator('select option[value="1"]')).toHaveText("Vaga 1 · Novorizontino - ANO 2027");
    await expect(page.locator('select option[value="1"]')).toBeDisabled();
    await expect(page.getByLabel("Nome do gestor")).toHaveValue("Escudos Bayern");
    await page.screenshot({path:`${evidence}/novo-jogo-desktop.png`,fullPage:true});
    const start = performance.now();
    await measured("create-bayern-career-from-browser",async()=>{
      await page.getByRole("button",{name:"Iniciar jogo"}).click();
      await expect(page).toHaveURL(/\/career\/[a-f0-9-]+$/,{timeout:30000});
    });
    const creationMs = Math.round(performance.now()-start);
    const german = page.url().split("/").at(-1)!;
    await assertLoaded(page,bayern);
    const modern = await measured("create-and-prepare-catalog-base-v2-career",async()=>{const id=await create(3,"Escudos base preparada");await ready(id);return id;});
    const models = (await pool.query("SELECT s.id,s.world_model,s.world_date::text,s.catalog_version_sha256 FROM saves s JOIN account_save_slots slots ON slots.save_id=s.id AND slots.account_id=s.account_id WHERE s.account_id=$1 ORDER BY slots.slot_number",[accountId])).rows;
    expect(models.find(r=>r.id===legacy).world_model).toBe(1);
    expect(models.find(r=>r.id===modern).world_model).toBe(2);
    const centralTimes: number[] = [],saveListTimes: number[] = [];
    for (const [index,[id,club]] of [[legacy,novori],[modern,novori],[german,bayern]].entries()) {
      await measured(`browse-career-${index+1}-of-3`,async()=>{
        saveListTimes.push(await openSavesAndWait(page,3)); await assertLoaded(page,club);
        const card = page.locator(".save-card").filter({hasText:id===legacy?"Escudos legado":id===modern?"Escudos base preparada":"Escudos Bayern"});
        const before = performance.now(); await card.getByRole("button",{name:"Continuar jogo"}).click();
        await assertLoaded(page,club); centralTimes.push(Math.round(performance.now()-before));
        await page.locator('[data-panel-id="squad-tactics"]').click();
        await assertLoaded(page,club); await page.reload(); await assertLoaded(page,club);
        await page.getByText("Central da carreira",{exact:false}).click(); await assertLoaded(page,club);
      });
    }
    await page.goto(`/career/${modern}`); await assertLoaded(page,novori);
    await page.screenshot({path:`${evidence}/central-desktop.png`});
    await page.locator('[data-panel-id="squad-tactics"]').focus(); await page.keyboard.press("Enter");
    await assertLoaded(page,novori); await expect(page.locator(".squad-row").first()).toBeVisible();
    await page.screenshot({path:`${evidence}/elenco-desktop.png`});
    // The actual standings API supplies points; no invented competition or scores.
    const division = (await pool.query("SELECT division_id FROM catalog_clubs WHERE source_sha256=$1 AND id=$2",[officialVersion,bayern])).rows[0].division_id;
    const table = await page.evaluate(async ({legacy,division}) => (await (await fetch(`http://127.0.0.1:3000/saves/${legacy}/world/standings?divisionId=${division}`,{credentials:"include"})).json()),{legacy,division});
    expect(table.available).toBe(true);
    const index = JSON.parse(await readFile(`frontend/public/club-crests/${registry[officialVersion]}/index.json`,"utf8")) as CrestIndex;
    const rows = table.tables[0].rows as Array<{clubId:string;points:number}>;
    expect(rows.some(row=>row.points>0)).toBe(true);
    const associate = (rows: Array<{clubId:string;points:number}>) => Object.fromEntries(rows.map(row=>[row.clubId,{points:row.points,crest:resolveCrest(index,officialVersion,row.clubId)}]));
    expect(associate([...rows].sort((a,b)=>a.points-b.points))).toEqual(associate(rows));
    const twins = (await pool.query("SELECT id,name,division_id FROM catalog_clubs WHERE source_sha256=$1 AND id=ANY($2::text[])",[officialVersion,["c_ed25557bae05a919","c_3da22baad980da21"]])).rows;
    expect(twins).toHaveLength(2);
    const transaction = await pool.connect();
    let divisionChange;
    try {
      await transaction.query("BEGIN");
      await transaction.query("UPDATE catalog_clubs SET division_id=$3 WHERE source_sha256=$1 AND id=$2",[officialVersion,twins[0].id,twins[1].division_id]);
      const changed = (await transaction.query("SELECT id,division_id FROM catalog_clubs WHERE source_sha256=$1 AND id=$2",[officialVersion,twins[0].id])).rows[0];
      expect(changed.division_id).not.toBe(twins[0].division_id);
      expect(resolveCrest(index,officialVersion,changed.id)).toEqual(resolveCrest(index,officialVersion,twins[0].id));
      divisionChange = {clubId:changed.id,before:twins[0].division_id,after:changed.division_id,rolledBack:true};
    } finally { await transaction.query("ROLLBACK"); transaction.release(); }
    const phoneContext = await browser.newContext({baseURL:WEB_BASE_URL,viewport:{width:844,height:390},isMobile:true,hasTouch:true,storageState:await page.context().storageState()});
    await redirectLegacyApiRequests(phoneContext);
    const phone = await phoneContext.newPage();
    await phone.goto(`/career/${modern}`); await assertLoaded(phone,novori);
    await phone.screenshot({path:`${evidence}/central-telefone.png`});
    await phone.locator('[data-panel-id="squad-tactics"]').tap(); await assertLoaded(phone,novori);
    await expect(phone.locator(".squad-row").first()).toBeVisible();
    await phone.screenshot({path:`${evidence}/elenco-telefone.png`});
    expect(await phone.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
    await openSavesAndWait(phone,3); await assertLoaded(phone,novori); await assertLoaded(phone,bayern);
    await phone.screenshot({path:`${evidence}/vagas-telefone.png`,fullPage:true});
    await phone.goto(`/career/${modern}`);await assertLoaded(phone,novori);
    await phone.setViewportSize({width:390,height:844});
    await expect(phone.getByRole("heading",{name:"Gire o celular para jogar"})).toBeVisible();
    await phone.setViewportSize({width:844,height:390});await assertLoaded(phone,novori);
    await phoneContext.close();
    await page.goto("/saves/new?slot=4"); await choose("País","Angola");
    const countries = await page.evaluate(async ()=>(await (await fetch("http://127.0.0.1:3000/catalog/selection/countries",{credentials:"include"})).json()).countries);
    const angola = countries.find((c:{name:string})=>c.name==="Angola");
    await choose("Divisão",angola.divisions.find((d:{name:string})=>/segundona/i.test(d.name)).name);
    await page.getByLabel("Buscar clube").fill("Kimbacom");
    const neutral = page.locator(`.club-crest[data-club-id="${pending}"]`);
    await expect(neutral).toHaveAttribute("data-crest-status","pending"); await expect(neutral.locator("img")).toHaveCount(0);
    await page.screenshot({path:`${evidence}/pendente.png`});
    const reference = resolveCrest(index, officialVersion, novori);
    if (reference.status !== "available" || !reference.url) throw new Error("O escudo oficial do Novorizontino está indisponível no índice local.");
    const localCrestPath = reference.url;
    const failures: { path: string; atMs: number }[] = [];
    const hero = page.locator(`.career-identity .club-crest[data-club-id="${novori}"]`);
    const sportsPanel = '[data-panel-id="competitions"]';
    const sportsCrest = page.locator(`${sportsPanel} .club-crest[data-club-id="${novori}"]`);
    const imageRoute = (url: URL) => url.origin === new URL(WEB_BASE_URL).origin && url.pathname === localCrestPath;
    const summaryRoute = (url: URL) => url.pathname === `/saves/${modern}/world/sports-summary`;
    let allowSports!: () => void;
    const sportsGate = new Promise<void>(resolve => { allowSports = resolve; });
    const startedFailure = performance.now();
    await page.route(summaryRoute, async route => {
      await sportsGate;
      await route.continue();
    });
    await page.route(imageRoute, async route => {
      failures.push({ path: new URL(route.request().url()).pathname, atMs: Math.round(performance.now() - startedFailure) });
      await route.abort();
    });
    try {
      await page.goto(`/career/${modern}`);
      await expect(hero).toHaveAttribute("data-crest-status", "error");
      await expect(hero.locator("img")).toHaveCount(0);
      await expect(hero.locator(".club-crest-neutral")).toBeVisible();
      await expect(sportsCrest).toHaveCount(0);
      expect(failures.map(item => item.path)).toEqual([localCrestPath]);

      allowSports();
      await expect(sportsCrest).toHaveAttribute("data-crest-status", "error");
      await expect(sportsCrest.locator("img")).toHaveCount(0);
      await expect(sportsCrest.locator(".club-crest-neutral")).toBeVisible();
      expect(failures.map(item => item.path)).toEqual([localCrestPath, localCrestPath]);
      await page.clock.install();
      await page.clock.runFor(1000);
      await expect(hero).toHaveAttribute("data-crest-status", "error");
      await expect(sportsCrest).toHaveAttribute("data-crest-status", "error");
      expect(failures).toHaveLength(2);
      await page.screenshot({path:`${evidence}/falha-rede.png`});
    } finally {
      allowSports();
      await page.unroute(summaryRoute);
      await page.unroute(imageRoute);
    }
    await page.reload();
    expect(await assertLoaded(page, novori, ".career-identity .club-crest")).toBe(localCrestPath);
    expect(await assertLoaded(page, novori, `${sportsPanel} .club-crest`)).toBe(localCrestPath);
    const images = [...new Set(requests.filter(url=>url.endsWith(".webp")))];
    expect(images.length).toBeLessThan(80);
    expect(images.every(url=>url.startsWith(`${WEB_BASE_URL}/`))).toBe(true);
    expect(images.some(url=>url.includes(pending))).toBe(false);
    await writeFile(`${evidence}/browser.json`,JSON.stringify({models,creationMs,centralTimes,saveListTimes,images,requests:requests.length,table:associate(rows),twins,divisionChange,pending:{clubId:pending,url:null,status:"pending"},knownFailureRequests:failures.length,crestFailureRequests:failures},null,2)+"\n");
    if (process.env.TASK0171_RESTART_PROOF === "keep") {
      await mkdir("test-results",{recursive:true});
      await writeFile("test-results/crest-restart-private.json",JSON.stringify({accountId,models,storageState:await page.context().storageState()}));
    }
  } finally {
    await measured("restore-catalog-activation",async()=>{
      await pool.query("DROP TRIGGER IF EXISTS task0171_legacy ON saves"); await pool.query("DROP FUNCTION IF EXISTS task0171_legacy()");
      await pool.query("UPDATE catalog_import_versions SET is_active=false WHERE is_active");
      if(previous) await pool.query("UPDATE catalog_import_versions SET is_active=true WHERE source_sha256=$1",[previous]);
    });
  }
}
