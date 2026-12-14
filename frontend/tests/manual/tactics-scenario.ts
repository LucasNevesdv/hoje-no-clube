import {expect,type Page,type Browser} from "@playwright/test";
import type {Pool} from "pg";
import {mkdir,writeFile} from "node:fs/promises";
import {prepareTacticsFixture,tacticsClub,validLineup} from "../../../backend/tests/fixtures/catalog/tactics-fixture.js";
import { API_BASE_URL, WEB_BASE_URL, redirectLegacyApiRequests } from "../e2e/test-urls.js";

export async function tacticsScenario(page:Page,browser:Browser,pool:Pool,accountId:string) {
  const hash=await prepareTacticsFixture(pool);const observations=[];
  const directory="docs/entregas/evidencias/TASK-018";await mkdir(directory,{recursive:true});
  try {
    await pool.query(`CREATE OR REPLACE FUNCTION task018_legacy() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.manager_name='TASK018 snapshot' THEN NEW.world_model=1; END IF; RETURN NEW; END $$`);
    await pool.query("CREATE TRIGGER task018_legacy BEFORE INSERT ON saves FOR EACH ROW EXECUTE FUNCTION task018_legacy()");
    for(const model of [1,2]) {
      const id=await page.evaluate(async input=>{
        const r=await fetch("http://127.0.0.1:3000/saves",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(input)});
        if(!r.ok)throw new Error(await r.text());return (await r.json()).save.id;
      },{managerName:model===1?"TASK018 snapshot":"TASK018 prepared",catalogVersion:hash,clubId:tacticsClub,slotNumber:model});
      await expect.poll(async()=>(await pool.query("SELECT lifecycle_state FROM saves WHERE id=$1 AND account_id=$2",[id,accountId])).rows[0]?.lifecycle_state,{timeout:30000}).toBe("ready");
      await page.goto(`/career/${id}`);
      await expect(page.locator(".squad-preview")).toHaveText("50 profissionais · 4-3-3 · Sugestão do técnico");
      await page.locator('[data-panel-id="squad-tactics"]').focus();await page.keyboard.press("Enter");
      await expect(page.locator(".squad-row")).toHaveCount(50);
      const result=await page.evaluate(async({id,lineup})=>{
        const url=`http://127.0.0.1:3000/saves/${id}/tactics`;
        const current=await (await fetch(`${url}?base=true`,{credentials:"include"})).json();
        const key=crypto.randomUUID();const body=JSON.stringify({expectedRevision:current.revision,lineup,matchId:null});
        const request=()=>fetch(url,{method:"PUT",credentials:"include",headers:{"Content-Type":"application/json","Idempotency-Key":key},body});
        const response=await request();if(!response.ok)throw new Error(await response.text());
        const saved=await response.json();const replay=await request();
        return {saved,replayed:replay.headers.get("idempotency-replayed")};
      },{id,lineup:validLineup(15)});
      expect(result.replayed).toBe("true");
      await page.getByText("Central da carreira",{exact:false}).click();
      await expect(page.locator(".squad-preview")).toHaveText("50 profissionais · 4-3-3 · Escalação confirmada");
      await page.reload();await expect(page.locator(".squad-preview")).toHaveText("50 profissionais · 4-3-3 · Escalação confirmada");
      await page.screenshot({path:`${directory}/central-modelo-${model}-desktop.png`,fullPage:true});
      const status=await page.evaluate(async({id,lineup,revision})=>{
        lineup.starters[5].y=0.9;
        return (await fetch(`http://127.0.0.1:3000/saves/${id}/tactics`,{method:"PUT",credentials:"include",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify({lineup,expectedRevision:revision,matchId:null})})).status;
      },{id,lineup:validLineup(),revision:result.saved.revision});expect(status).toBe(422);
      await page.reload();await expect(page.locator(".squad-preview")).toHaveText("50 profissionais · 4-3-3 · Escalação confirmada");
      const context=await browser.newContext({baseURL:WEB_BASE_URL,viewport:{width:844,height:390},hasTouch:true,isMobile:true,storageState:await page.context().storageState()});
      await redirectLegacyApiRequests(context);
      const phone=await context.newPage();await phone.goto(`/career/${id}`);await expect(phone.locator(".squad-preview")).toHaveText("50 profissionais · 4-3-3 · Escalação confirmada");
      await phone.locator('[data-panel-id="squad-tactics"]').scrollIntoViewIfNeeded();
      await phone.screenshot({path:`${directory}/central-modelo-${model}-telefone.png`});
      await phone.locator('[data-panel-id="squad-tactics"]').tap();await expect(phone.locator(".squad-row")).toHaveCount(50);
      await phone.getByText("Central da carreira",{exact:false}).tap();await expect(phone.locator(".squad-preview")).toHaveText("50 profissionais · 4-3-3 · Escalação confirmada");
      expect(await phone.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);await context.close();
      const summaryUrl=`${API_BASE_URL}/saves/${id}/tactics/summary`;
      let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
      await page.route(summaryUrl,async route=>{await gate;await route.continue();});
      try {await page.reload();await expect(page.locator(".squad-preview")).toHaveText("Consultando elenco…");}finally{release();}
      await expect(page.locator(".squad-preview")).toHaveText("50 profissionais · 4-3-3 · Escalação confirmada");await page.unroute(summaryUrl);
      await page.route(summaryUrl,route=>route.abort());await page.reload();
      await expect(page.locator(".squad-preview")).toHaveText("Prévia indisponível · abrir elenco");
      await page.locator('[data-panel-id="squad-tactics"]').click();await expect(page.locator(".squad-row")).toHaveCount(50);
      await page.unroute(summaryUrl);await page.getByText("Central da carreira",{exact:false}).click();
      await expect(page.locator(".squad-preview")).toHaveText("50 profissionais · 4-3-3 · Escalação confirmada");
      observations.push({saveId:id,model,confirmed:result.saved.confirmed,replayed:true,invalidStatus:status});
    }
    await writeFile(`${directory}/browser.json`,JSON.stringify({source:"synthetic 50-player fixture",observations},null,2)+"\n");
  }finally {
    await pool.query("DROP TRIGGER IF EXISTS task018_legacy ON saves");await pool.query("DROP FUNCTION IF EXISTS task018_legacy()");
  }
}
