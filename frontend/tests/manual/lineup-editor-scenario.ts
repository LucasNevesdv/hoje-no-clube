import {expect,type Page,type Browser,type Locator,type Request} from "@playwright/test";
import type {Pool} from "pg";
import {mkdir,writeFile} from "node:fs/promises";
import {prepareTacticsFixture,tacticsClub,tacticPlayer,validLineup} from "../../../backend/tests/fixtures/catalog/tactics-fixture.js";
import type {TacticsView,Lineup} from "../../src/api/tactics-api.js";

const evidence="docs/entregas/evidencias/TASK-019";
const fieldSlot=(page:Page,id:string)=>page.locator(`[data-slot-id="${id}"]`);
async function read(page:Page,id:string):Promise<TacticsView>{return page.evaluate(async id=>(await fetch(`http://127.0.0.1:3000/saves/${id}/tactics?base=true`,{credentials:"include"})).json(),id);}
async function activate(page:Page,control:Locator){if(await page.evaluate(()=>navigator.maxTouchPoints>0))await control.tap();else await control.click();}
async function open(page:Page,id:string){await page.goto(`/career/${id}`);await activate(page,page.locator('[data-panel-id="squad-tactics"]'));await activate(page,page.getByRole("link",{name:"Escala\u00e7\u00e3o",exact:true}));await expect(page.getByRole("heading",{name:"Escala\u00e7\u00e3o",exact:true})).toBeVisible();await expect(page.locator(".field-player")).toHaveCount(11);}
async function pick(page:Page,slot:string,n:number){await fieldSlot(page,slot).click();await page.locator(`[data-candidate-id="${tacticPlayer(n)}"]`).getByRole("button",{name:/Escalar nesta vaga|Trocar com esta vaga/}).click();}
async function persist(page:Page){await activate(page,page.getByRole("button",{name:"Salvar escala\u00e7\u00e3o",exact:true}));await expect(page.getByRole("status")).toContainText("Escala\u00e7\u00e3o salva");}
async function snapshot(page:Page):Promise<Lineup>{return page.evaluate(()=>({formation:(document.querySelector('select') as HTMLSelectElement).value,starters:Array.from(document.querySelectorAll<HTMLButtonElement>('.field-player')).filter(e=>e.dataset.playerId).map(e=>({occurrenceId:e.dataset.playerId!,position:e.dataset.position!,x:Number(e.dataset.x),y:Number(e.dataset.y)})),reserves:Array.from(document.querySelectorAll<HTMLElement>('[data-reserve-id]')).map(e=>e.dataset.reserveId!),tactic:Object.fromEntries(["Estilo","Postura","Ritmo"].map((name,index)=>[["style","posture","tempo"][index],(Array.from(document.querySelectorAll("label")).find(l=>l.textContent?.startsWith(name))!.querySelector("select") as HTMLSelectElement).value]))})) as unknown as Promise<Lineup>;}
const byOccurrence=(lineup:Lineup)=>[...lineup.starters].sort((a,b)=>a.occurrenceId.localeCompare(b.occurrenceId));
const canonicalLineup=(lineup:Lineup)=>({...lineup,starters:byOccurrence(lineup)});
async function probeMarker(page:Page,occurrenceId:string,touch=false){
  const marker=page.locator(`.field-player[data-player-id="${occurrenceId}"]`);await marker.scrollIntoViewIfNeeded();
  const box=await marker.boundingBox();if(!box)throw Error(`Marker ${occurrenceId} missing`);
  const center={x:box.x+box.width/2,y:box.y+box.height/2};
  expect(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest(".field-player")?.getAttribute("data-player-id"),center)).toBe(occurrenceId);
  const slotId=await marker.getAttribute("data-slot-id");if(!slotId)throw Error(`Marker ${occurrenceId} has no slot`);
  if(touch)await page.touchscreen.tap(center.x,center.y);else await page.mouse.click(center.x,center.y);
  await expect(marker).toHaveAttribute("aria-pressed","true");
  const selector=page.getByLabel("Selecionar vaga no campo",{exact:true});await expect(selector).toHaveValue(slotId);
  await expect(selector.locator(`option[value="${slotId}"]`)).toContainText(occurrenceId);
  return {occurrenceId,slotId,x:Number(await marker.getAttribute("data-x")),y:Number(await marker.getAttribute("data-y")),input:touch?"touchscreen-tap" as const:"mouse-click" as const};
}
async function reopenFromCentral(page:Page,id:string){
  await activate(page,page.getByRole("link",{name:"Central da carreira",exact:true}));
  await expect(page.locator(".lineup-preview-player")).toHaveCount(11);
  await activate(page,page.locator('[data-panel-id="squad-tactics"]'));
  await activate(page,page.getByRole("link",{name:"Escalação",exact:true}));
  await expect(page.getByRole("heading",{name:"Escalação",exact:true})).toBeVisible();
  await expect(page.locator(".field-player")).toHaveCount(11);
  expect((await read(page,id)).confirmed).not.toBeNull();
}
async function proveFormationSwitch(page:Page,browser:Browser,id:string){
  const ids=[tacticPlayer(7),tacticPlayer(10),tacticPlayer(9)];
  const before=await snapshot(page),locate=(playerId:string)=>before.starters.find(p=>p.occurrenceId===playerId)!;
  expect(locate(tacticPlayer(10))).toMatchObject({position:"ST",x:.5,y:.85});
  expect(locate(tacticPlayer(7))).toMatchObject({position:"LW",x:.25,y:.85});
  expect(locate(tacticPlayer(9))).toMatchObject({position:"RW",x:.75,y:.85});
  const desktop=[];for(const playerId of ids)desktop.push(await probeMarker(page,playerId));
  await page.locator(".tactics-field").scrollIntoViewIfNeeded();
  await page.screenshot({path:`${evidence}/formation-switch-desktop.png`,fullPage:true});
  await persist(page);
  const desktopSaved=(await read(page,id)).confirmed!.lineup;
  expect(byOccurrence(await snapshot(page))).toEqual(byOccurrence(desktopSaved));
  await reopenFromCentral(page,id);expect(byOccurrence(await snapshot(page))).toEqual(byOccurrence(desktopSaved));

  const context=await browser.newContext({baseURL:"http://127.0.0.1:5173",viewport:{width:844,height:390},hasTouch:true,isMobile:true,storageState:await page.context().storageState()});
  try{
    const phone=await context.newPage();await open(phone,id);
    const restored=await snapshot(phone);expect(byOccurrence(restored)).toEqual(byOccurrence(desktopSaved));
    const mobile=[];for(const playerId of ids)mobile.push(await probeMarker(phone,playerId,true));
    await persist(phone);const mobileSaved=(await read(phone,id)).confirmed!.lineup;
    expect(byOccurrence(await snapshot(phone))).toEqual(byOccurrence(mobileSaved));
    expect(byOccurrence(mobileSaved)).toEqual(byOccurrence(desktopSaved));
    await reopenFromCentral(phone,id);expect(byOccurrence(await snapshot(phone))).toEqual(byOccurrence(desktopSaved));
    await phone.locator(".tactics-field").scrollIntoViewIfNeeded();
    await phone.screenshot({path:`${evidence}/formation-switch-844x390.png`,fullPage:true});
    await phone.screenshot({path:`${evidence}/formation-switch-844x390-viewport.png`});
    expect(await phone.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
    await page.reload();await open(page,id);
    return {saveId:id,formation:"4-2-3-1 → 4-3-3",desktop,mobile,desktopSaved,mobileSaved,reopenedOnDesktop:true,reopenedOnMobile:true,manualAdjustmentBeforeProbes:false};
  }finally{await context.close();}
}
async function point(page:Page,x:number,y:number){const box=await page.locator(".tactics-field").boundingBox();if(!box)throw Error("Field missing");return {x:box.x+box.width*(.06+.88*x),y:box.y+box.height*(.08+.84*(1-y))};}
async function drag(page:Page,id:string,x:number,y:number,touch=false){
  const slot=fieldSlot(page,id);await slot.scrollIntoViewIfNeeded();const box=await slot.boundingBox();if(!box)throw Error("Slot missing");const start={x:box.x+box.width/2,y:box.y+box.height/2},end=await point(page,x,y);
  expect(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest("[data-slot-id]")?.getAttribute("data-slot-id"),start)).toBe(id);
  if(touch){const cdp=await page.context().newCDPSession(page);await cdp.send("Input.synthesizeScrollGesture",{x:start.x,y:start.y,xDistance:end.x-start.x,yDistance:end.y-start.y,gestureSourceType:"touch",speed:250,preventFling:true});await cdp.detach();}
  else{await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:8});await page.mouse.up();}
}

export async function lineupEditorScenario(page:Page,browser:Browser,pool:Pool,accountId:string){
  page.setDefaultTimeout(15000);
  expect((await pool.query("SELECT current_database() AS db")).rows[0].db).toBe("gestor_futebol_test");
  const hash=await prepareTacticsFixture(pool),observations:unknown[]=[],ids:string[]=[];
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));await mkdir(evidence,{recursive:true});
  await pool.query(`CREATE OR REPLACE FUNCTION task019_legacy() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.manager_name IN ('TASK019 snapshot','TASK019 legacy') THEN NEW.world_model=1; END IF; RETURN NEW; END $$`);
  await pool.query("CREATE TRIGGER task019_legacy BEFORE INSERT ON saves FOR EACH ROW EXECUTE FUNCTION task019_legacy()");
  try {
    for(const model of [1,2]){
      const id=await page.evaluate(async body=>{const r=await fetch("http://127.0.0.1:3000/saves",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(body)});if(!r.ok)throw Error(await r.text());return (await r.json()).save.id;},{managerName:model===1?"TASK019 snapshot":"TASK019 prepared",catalogVersion:hash,clubId:tacticsClub,slotNumber:model});ids.push(id);
      await expect.poll(async()=>(await pool.query("SELECT lifecycle_state FROM saves WHERE id=$1",[id])).rows[0].lifecycle_state,{timeout:30000}).toBe("ready");
      expect((await pool.query("SELECT world_model FROM saves WHERE id=$1",[id])).rows[0].world_model).toBe(model);
      await open(page,id);const initial=await read(page,id);expect(initial.confirmed).toBeNull();expect(initial.context.status).toBe("competition_pending");expect(initial.players).toHaveLength(50);
      expect((await pool.query("SELECT count(*)::int n FROM save_world_matches WHERE save_id=$1 AND match_date>='2027-01-01'",[id])).rows[0].n).toBe(0);
      if(model===1){
        await page.getByLabel("Formação",{exact:true}).selectOption("4-2-3-1");
        for(const [slot,n] of [["goalkeeper-0-0",0],["defence-0-0",3],["defence-0-1",1],["defence-0-2",2],["defence-0-3",4],["midfield-0-0",5],["midfield-0-1",6],["midfield-1-0",7],["midfield-1-1",8],["midfield-1-2",9],["attack-0-0",10]] as const)await pick(page,slot,n);
        await page.getByLabel("Formação",{exact:true}).selectOption("4-3-3");
        observations.push(await proveFormationSwitch(page,browser,id));
      }else{
        await page.getByLabel("Formação",{exact:true}).selectOption("4-3-3");
        for(const [slot,n] of [["goalkeeper-0-0",0],["defence-0-0",3],["defence-0-1",1],["defence-0-2",2],["defence-0-3",4],["midfield-0-0",5],["midfield-0-1",6],["midfield-0-2",7],["attack-0-0",8],["attack-0-1",49],["attack-0-2",9]] as const)await pick(page,slot,n);
      }
      await page.locator(`[data-candidate-id="${tacticPlayer(model===1?49:10)}"]`).getByRole("button",{name:"Adicionar ao banco"}).click();
      await page.getByLabel("Postura",{exact:true}).selectOption("attacking");await page.getByLabel("Ritmo",{exact:true}).selectOption("fast");
      const beforeSuggestion=await snapshot(page);await page.getByRole("button",{name:"Aplicar estilo sugerido"}).click();
      expect((await snapshot(page)).tactic).toEqual({...beforeSuggestion.tactic,style:"counter_attack"});
      expect((await snapshot(page)).starters).toEqual(beforeSuggestion.starters);
      await page.getByLabel("Estilo",{exact:true}).selectOption("vertical");
      await drag(page,"midfield-0-1",.53,.58);await expect(fieldSlot(page,"midfield-0-1")).toHaveAttribute("data-y","0.58");
      const beforeInvalid=await snapshot(page);await drag(page,"attack-0-0",.25,.5);
      await expect(page.getByRole("status")).toContainText("Posição anterior restaurada");expect(await snapshot(page)).toEqual(beforeInvalid);
      // Switching browser tabs does not refresh/erase the unsaved draft.
      const transient=await page.context().newPage();await transient.goto("about:blank");await page.bringToFront();await transient.close();expect(await snapshot(page)).toEqual(beforeInvalid);
      await persist(page);const first=await read(page,id);expect(first.confirmed!.lineup).toEqual(beforeInvalid);
      await page.locator(".tactics-heading").scrollIntoViewIfNeeded();await page.screenshot({path:`${evidence}/editor-modelo-${model}-desktop.png`,fullPage:true});
      const previewRequests:string[]=[];const collect=(request:Request)=>{if(/\/tactics|\/world\/players\//.test(request.url()))previewRequests.push(request.url());};page.on("request",collect);
      await page.getByRole("link",{name:"Central da carreira",exact:true}).click();await expect(page.locator(".lineup-preview-player")).toHaveCount(11);page.off("request",collect);
      expect([...new Set(previewRequests)]).toEqual([`http://127.0.0.1:3000/saves/${id}/tactics/summary`]);expect(previewRequests.length).toBeLessThanOrEqual(2); // StrictMode cancels its first mount in development.
      for(const p of first.confirmed!.lineup.starters)await expect(page.locator(`.lineup-preview-player[data-player-id="${p.occurrenceId}"]`)).toHaveAttribute("data-y",String(p.y));
      await page.locator('[data-panel-id="squad-tactics"]').scrollIntoViewIfNeeded();await page.screenshot({path:`${evidence}/previa-modelo-${model}-desktop.png`,fullPage:true});
      await page.reload();await page.locator('[data-panel-id="squad-tactics"]').click();await page.getByRole("link",{name:"Escalação",exact:true}).click();await expect(fieldSlot(page,"goalkeeper-0-0")).toHaveAttribute("data-player-id",tacticPlayer(0));
      expect(await snapshot(page)).toEqual(first.confirmed!.lineup);
      const sql=(await pool.query("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2",[accountId,id])).rows[0].confirmed;
      expect(sql).toEqual(first.confirmed);observations.push({model,saveId:id,first:sql,restored:await snapshot(page),withoutScheduledMatch:true,previewRequests});
    }
    const legacyId=await page.evaluate(async body=>{const response=await fetch("http://127.0.0.1:3000/saves",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(body)});if(!response.ok)throw Error(await response.text());return (await response.json()).save.id;},{managerName:"TASK019 legacy",catalogVersion:hash,clubId:tacticsClub,slotNumber:3});
    await expect.poll(async()=>(await pool.query("SELECT lifecycle_state FROM saves WHERE id=$1 AND account_id=$2",[legacyId,accountId])).rows[0]?.lifecycle_state,{timeout:30000}).toBe("ready");
    const legacyLineup=validLineup();legacyLineup.starters[8].x=.5;legacyLineup.starters[8].y=.85;legacyLineup.starters[9].x=.5;legacyLineup.starters[9].y=.85;
    const seeded=await page.evaluate(async({id,lineup})=>{const url=`http://127.0.0.1:3000/saves/${id}/tactics`,current=await(await fetch(`${url}?base=true`,{credentials:"include"})).json();const response=await fetch(url,{method:"PUT",credentials:"include",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify({expectedRevision:current.revision,lineup,matchId:null})});return {status:response.status,body:await response.json()};},{id:legacyId,lineup:legacyLineup});
    expect(seeded.status).toBe(200);expect(seeded.body.confirmed.lineup).toEqual(legacyLineup);
    const legacyDbBefore=(await pool.query("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2",[accountId,legacyId])).rows[0].confirmed;
    await open(page,legacyId);expect(canonicalLineup(await snapshot(page))).toEqual(canonicalLineup(legacyLineup));
    expect(await fieldSlot(page,"attack-0-0").getAttribute("data-player-id")).toBe(tacticPlayer(8));
    expect(await fieldSlot(page,"attack-0-1").getAttribute("data-player-id")).toBe(tacticPlayer(9));
    await expect(fieldSlot(page,"attack-0-0")).toHaveAttribute("data-x","0.5");await expect(fieldSlot(page,"attack-0-1")).toHaveAttribute("data-x","0.5");
    expect((await pool.query("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2",[accountId,legacyId])).rows[0].confirmed).toEqual(legacyDbBefore);
    await page.getByLabel("Selecionar vaga no campo",{exact:true}).selectOption("attack-0-0");
    await expect(fieldSlot(page,"attack-0-0")).toHaveAttribute("aria-pressed","true");await expect(page.locator(".selected-player")).toHaveText("Tactics Athlete 08");
    await page.screenshot({path:`${evidence}/legacy-overlap-before-manual.png`,fullPage:true});
    for(let step=0;step<4;step++)await page.getByRole("button",{name:"Esquerda",exact:true}).click();
    await expect(fieldSlot(page,"attack-0-0")).toHaveAttribute("data-x","0.4");
    await persist(page);const legacySaved=(await read(page,legacyId)).confirmed!.lineup;
    expect(byOccurrence(legacySaved).find(player=>player.occurrenceId===tacticPlayer(8))).toMatchObject({position:"LW",x:.4,y:.85});
    expect(byOccurrence(legacySaved).find(player=>player.occurrenceId===tacticPlayer(9))).toMatchObject({position:"RW",x:.5,y:.85});
    await reopenFromCentral(page,legacyId);expect(canonicalLineup(await snapshot(page))).toEqual(canonicalLineup(legacySaved));
    await page.locator(".tactics-field").scrollIntoViewIfNeeded();await page.screenshot({path:`${evidence}/legacy-overlap-after-manual.png`,fullPage:true});
    observations.push({legacy:{saveId:legacyId,worldModel:1,duplicateCoordinatesPreservedOnOpen:true,accessibleSelectionBySlot:true,manualCorrectionPersisted:true,before:legacyLineup,after:legacySaved}});
    await open(page,ids[1]);
    const [a,b]=ids,stableA=(await read(page,a)).confirmed;
    // Every formation is chosen AND saved through the controls, then verified through GET.
    for(const formation of ["4-4-2","3-5-2","5-3-2","4-2-3-1","4-3-3"]){
      await fieldSlot(page,"goalkeeper-0-0").click();await page.getByRole("button",{name:"Posicionar por toque"}).click();
      await expect(page.getByRole("button",{name:"Posicionar por toque"})).toHaveAttribute("aria-pressed","true");
      await page.getByLabel("Forma\u00e7\u00e3o",{exact:true}).selectOption(formation);
      await expect(page.getByRole("button",{name:"Posicionar por toque"})).toHaveAttribute("aria-pressed","false");
      if(formation==="4-2-3-1"){
        const before=await snapshot(page);await page.screenshot({path:`${evidence}/formation-bands.png`,fullPage:true});await drag(page,"midfield-0-0",.3,.62);await expect(page.getByRole("status")).toContainText("dois meias recuados");expect(await snapshot(page)).toEqual(before);
      }
      await persist(page);expect((await read(page,b)).confirmed!.lineup).toEqual(await snapshot(page));
    }
    // General OVR stays 70; goalkeeper and striker homonyms remain distinct occurrences.
    await page.getByLabel("Buscar atleta").fill("Alex Homonym");await expect(page.locator(".tactics-candidate")).toHaveCount(2);
    await pick(page,"goalkeeper-0-0",49);await expect(page.locator(".adaptation")).toContainText("Na posição 8");await expect(page.locator(".adaptation")).toContainText("Perda 62");
    await persist(page);await pick(page,"goalkeeper-0-0",0);await page.getByLabel("Buscar atleta").fill("");
    await pick(page,"goalkeeper-0-0",10);await expect(page.locator(`[data-reserve-id="${tacticPlayer(0)}"]`)).toBeVisible();
    await pick(page,"goalkeeper-0-0",0);
    for(let n=11;n<=24;n++)await page.locator(`[data-candidate-id="${tacticPlayer(n)}"]`).getByRole("button",{name:"Adicionar ao banco"}).click();
    await expect(page.locator("[data-reserve-id]")).toHaveCount(15);
    await page.locator(`[data-candidate-id="${tacticPlayer(25)}"]`).getByRole("button",{name:"Adicionar ao banco"}).click();await expect(page.getByRole("status")).toContainText("Limite de 26 relacionados");
    await page.getByRole("button",{name:"Subir reserva 2",exact:true}).click();await persist(page);
    expect((await read(page,b)).confirmed!.lineup.reserves).toHaveLength(15);
    // Known unavailability appears on reopening the saved team and the real PUT returns 422.
    await pool.query("INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4) ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=EXCLUDED.state_overrides",[accountId,b,tacticPlayer(0),JSON.stringify({initialState:{lesionado:true}})]);
    await page.reload();await fieldSlot(page,"goalkeeper-0-0").click();await expect(page.locator(".availability")).toContainText("Lesionado");
    const injuredBefore=await snapshot(page);await page.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(page.getByRole("alert")).toContainText("Lesionado");expect(await snapshot(page)).toEqual(injuredBefore);
    await pick(page,"goalkeeper-0-0",25);await persist(page); // Allowed improvisation; injured player is now outside the relation.
    // Response lost AFTER commit; retry keeps its key/body even when another tab has advanced revision.
    await page.getByLabel("Estilo",{exact:true}).selectOption("possession");
    const commands:{key:string;body:string}[]=[];let drop=true;
    await page.route(`**/saves/${b}/tactics`,async route=>{if(route.request().method()!=="PUT")return route.continue();commands.push({key:route.request().headers()["idempotency-key"],body:route.request().postData()!});if(drop){drop=false;await route.fetch();await route.abort();}else await route.continue();});
    await page.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(page.getByRole("button",{name:"Tentar novamente o salvamento"})).toBeEnabled();
    const second=await page.context().newPage();second.setDefaultTimeout(15000);await open(second,b);await second.getByLabel("Ritmo",{exact:true}).selectOption("controlled");await persist(second);const newer=(await read(second,b)).confirmed;
    await page.getByRole("button",{name:"Tentar novamente o salvamento"}).click();await expect(page.getByRole("status")).toContainText("mais recente");expect(commands[0]).toEqual(commands[1]);expect((await read(page,b)).confirmed).toEqual(newer);await page.unroute(`**/saves/${b}/tactics`);
    // Separate concurrent edits must be compared explicitly; local choices survive the 409.
    await second.reload();await expect(second.getByLabel("Estilo",{exact:true})).toHaveValue("possession");
    await page.getByLabel("Estilo",{exact:true}).selectOption("balanced");await persist(page);
    await second.getByLabel("Postura",{exact:true}).selectOption("defensive");const local=await snapshot(second);
    await second.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(second.getByRole("alert")).toContainText("outra aba");expect(await snapshot(second)).toEqual(local);
    await second.getByRole("button",{name:"Carregar versão atual para comparar"}).click();await expect(second.getByRole("heading",{name:"Versão do servidor"})).toBeVisible();
    await second.getByRole("button",{name:"Manter meu rascunho para revisão"}).click();expect(await snapshot(second)).toEqual(local);await persist(second);await second.close();
    await page.reload();await expect(page.getByLabel("Postura",{exact:true})).toHaveValue("defensive");
    // Before-commit failure and pending double submission: no loss, no duplicate command.
    let reject=true,puts=0;await page.route(`**/saves/${b}/tactics`,route=>{if(route.request().method()!=="PUT")return route.continue();puts++;if(reject){reject=false;return route.abort();}return route.continue();});
    await page.getByLabel("Estilo",{exact:true}).selectOption("reactive");const networkDraft=await snapshot(page);
    await page.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(page.getByRole("alert")).toContainText("rascunho está preservado");expect(await snapshot(page)).toEqual(networkDraft);
    await page.getByRole("button",{name:"Tentar novamente o salvamento"}).click();await expect(page.getByRole("status")).toContainText("Escalação salva");expect(puts).toBe(2);await page.unroute(`**/saves/${b}/tactics`);
    let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);puts=0;
    await page.route(`**/saves/${b}/tactics`,async route=>{puts++;await gate;await route.continue();});
    await page.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(page.getByRole("button",{name:"Salvando…"})).toBeDisabled();expect(puts).toBe(1);release();await expect(page.getByRole("status")).toContainText("Escalação salva");await page.unroute(`**/saves/${b}/tactics`);
    // Real touchscreen drag plus destination tap and keyboard adjustment, all saved through UI.
    const context=await browser.newContext({baseURL:"http://127.0.0.1:5173",viewport:{width:844,height:390},hasTouch:true,isMobile:true,storageState:await page.context().storageState()});
    context.setDefaultTimeout(15000);const phone=await context.newPage();await open(phone,b);
    await activate(phone,fieldSlot(phone,"midfield-0-1"));
    await phone.getByLabel("Buscar atleta").fill("Tactics Athlete 10");
    await activate(phone,phone.locator(`[data-candidate-id="${tacticPlayer(10)}"]`).getByRole("button",{name:"Trocar com esta vaga"}));
    await expect(fieldSlot(phone,"midfield-0-1")).toHaveAttribute("data-player-id",tacticPlayer(10));
    await phone.getByLabel("Buscar atleta").fill("Alex Homonym");
    await activate(phone,phone.locator(`[data-candidate-id="${tacticPlayer(49)}"]`).getByRole("button",{name:"Trocar com esta vaga"}));
    await expect(fieldSlot(phone,"midfield-0-1")).toHaveAttribute("data-player-id",tacticPlayer(49));await phone.getByLabel("Buscar atleta").fill("");
    await drag(phone,"midfield-0-1",.48,.65,true);const draggedY=Number(await fieldSlot(phone,"midfield-0-1").getAttribute("data-y"));expect(draggedY).toBeGreaterThan(.6);expect(draggedY).toBeLessThan(.7);
    const placeButton=phone.getByRole("button",{name:"Posicionar por toque"});await activate(phone,placeButton);await expect(placeButton).toHaveAttribute("aria-pressed","true");
    await fieldSlot(phone,"midfield-0-1").scrollIntoViewIfNeeded();const destination=await point(phone,.52,.59);
    expect(destination.y).toBeGreaterThan(0);expect(destination.y).toBeLessThan(390);
    await phone.touchscreen.tap(destination.x,destination.y);await expect.poll(async()=>Number(await fieldSlot(phone,"midfield-0-1").getAttribute("data-y"))).toBeCloseTo(.59,2);const tappedY=Number(await fieldSlot(phone,"midfield-0-1").getAttribute("data-y"));
    await activate(phone,phone.getByRole("button",{name:"Avançar",exact:true}));await expect.poll(async()=>Number(await fieldSlot(phone,"midfield-0-1").getAttribute("data-y"))).toBeCloseTo(tappedY+.025,4);
    await persist(phone);expect((await read(phone,b)).confirmed!.lineup).toEqual(await snapshot(phone));
    await phone.locator(".tactics-field").scrollIntoViewIfNeeded();await phone.screenshot({path:`${evidence}/editor-844.png`,fullPage:true});await phone.screenshot({path:`${evidence}/editor-844-viewport.png`});expect(await phone.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
    await activate(phone,phone.getByRole("link",{name:"Central da carreira",exact:true}));await expect(phone.locator(".lineup-preview-player")).toHaveCount(11);await phone.locator('[data-panel-id="squad-tactics"]').scrollIntoViewIfNeeded();await phone.screenshot({path:`${evidence}/previa-844.png`});
    await open(phone,b);await phone.setViewportSize({width:667,height:375});await activate(phone,fieldSlot(phone,"midfield-0-1"));await activate(phone,phone.getByRole("button",{name:"Recuar",exact:true}));await persist(phone);await phone.locator(".tactics-field").scrollIntoViewIfNeeded();await phone.screenshot({path:`${evidence}/editor-667.png`,fullPage:true});await phone.screenshot({path:`${evidence}/editor-667-viewport.png`});expect(await phone.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);await context.close();
    await page.reload();await fieldSlot(page,"midfield-0-1").focus();await page.keyboard.press("ArrowLeft");await page.getByRole("button",{name:"Salvar escalação",exact:true}).focus();await page.keyboard.press("Enter");await expect(page.getByRole("status")).toContainText("Escalação salva");
    expect((await read(page,a)).confirmed).toEqual(stableA);expect(errors).toEqual([]);
    expect((await pool.query("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2",[accountId,b])).rows[0].confirmed).toEqual((await read(page,b)).confirmed);
    await writeFile(`${evidence}/browser.json`,JSON.stringify({observations,finalPrepared:(await read(page,b)).confirmed,isolatedSnapshotUnchanged:true,allFiveFormationsSaved:true,invalidDragsReverted:true,relatedLimit26:true,homonyms:true,improvisation:true,injury422:true,lostResponseSameCommand:commands[0].key===commands[1].key,concurrentRevisionCompared:true,touchDragAndDestination:true,previewOnlySummaryRequest:true,finalSqlMatchesHttp:true,keyboard:true,viewports:[[1440,900],[844,390],[667,375]]},null,2)+"\n");
  }catch(error){console.error(JSON.stringify({errors,url:page.url(),body:(await page.locator("body").innerText()).slice(0,2000)}));await page.screenshot({path:"test-results/lineup-failure.png",fullPage:true});throw error;}finally{await pool.query("DROP TRIGGER IF EXISTS task019_legacy ON saves");await pool.query("DROP FUNCTION IF EXISTS task019_legacy()");}
}
