import {expect,type Page,type Browser,type Locator} from "@playwright/test";
import type {Pool} from "pg";
import {mkdir,writeFile} from "node:fs/promises";
import {alignmentDefinition} from "../../../backend/tests/fixtures/catalog/alignment-definition.js";
import {releaseFixturePlayers} from "../../../backend/tests/fixtures/roster-release.js";
import {verifyFixtureRosterFinance} from "./roster-finance-proof.js";
import {prepareOfficialTwentyTwoTacticsFixture,prepareTacticsFixture,tacticsClub,tacticPlayer} from "../../../backend/tests/fixtures/catalog/tactics-fixture.js";
import { WEB_BASE_URL, redirectLegacyApiRequests } from "../e2e/test-urls.js";

const evidence="docs/entregas/evidencias/TASK-019.1";
async function activate(page:Page,button:Locator){if(await page.evaluate(()=>navigator.maxTouchPoints>0))await button.tap();else await button.click();}
async function openDetails(details:Locator){if(!await details.evaluate(item=>(item as HTMLDetailsElement).open))await details.locator("summary").click();}
function progress(stage:string,phase:"start"|"end",details:Record<string,unknown>={}){
  console.info(`FUTEBAS_E2E_PROGRESS ${JSON.stringify({at:new Date().toISOString(),test:"TASK-019",stage,phase,...details})}`);
}
async function createSave(page:Page,hash:string,slotNumber:number,managerName:string){
  return page.evaluate(async input=>{
    const response=await fetch("http://127.0.0.1:3000/saves",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(input)});
    if(!response.ok)throw new Error(await response.text());return (await response.json() as {save:{id:string}}).save.id;
  },{managerName,catalogVersion:hash,clubId:tacticsClub,slotNumber});
}
async function waitReady(pool:Pool,id:string,accountId:string){
  await expect.poll(async()=>(await pool.query("SELECT lifecycle_state FROM saves WHERE id=$1 AND account_id=$2",[id,accountId])).rows[0]?.lifecycle_state,{timeout:45000,intervals:[100,250,500,1000]}).toBe("ready");
}
async function openEditor(page:Page,id:string){
  await page.goto(`/career/${id}`);
  await activate(page,page.locator('[data-panel-id="squad-tactics"]'));
  await expect(page.locator(".squad-tabs")).toBeVisible();
  await activate(page,page.getByRole("link",{name:"Escalação",exact:true}));
  await expect(page.getByRole("heading",{name:"Escalação",exact:true})).toBeVisible();
  await expect(page.locator(".field-player")).toHaveCount(11);
}
async function snapshot(page:Page){
  return page.evaluate(()=>({
    formation:(document.querySelector('[aria-label="Formação"]') as HTMLSelectElement).value,
    starters:Array.from(document.querySelectorAll<HTMLButtonElement>(".field-player")).map(item=>({role:item.querySelector(".field-role")?.textContent,slot:item.dataset.slotId,occurrenceId:item.dataset.playerId,position:item.dataset.position,x:item.dataset.x,y:item.dataset.y,overall:item.dataset.overall,projectedOverall:item.dataset.projectedOverall})),
    availableOrder:Array.from(document.querySelectorAll<HTMLElement>(".roster-available .roster-player")).map(item=>item.dataset.playerId),
    reserves:Array.from(document.querySelectorAll<HTMLElement>(".roster-available .roster-player")).filter(item=>item.querySelector(".roster-status")?.textContent?.startsWith("Reserva")).map(item=>item.dataset.playerId),
    style:(document.querySelector('[aria-label="Estilo"]') as HTMLSelectElement).value,
    posture:(document.querySelector('[aria-label="Postura"]') as HTMLSelectElement).value,
    tempo:(document.querySelector('[aria-label="Ritmo"]') as HTMLSelectElement).value
  }));
}
async function readTactics(page:Page,id:string,matchId?:string){
  return page.evaluate(async({id,matchId})=>{
    const query=matchId?`?matchId=${encodeURIComponent(matchId)}`:"?base=true";
    const response=await fetch(`http://127.0.0.1:3000/saves/${id}/tactics${query}`,{credentials:"include",cache:"no-store"});
    if(!response.ok)throw new Error(await response.text());return response.json();
  },{id,matchId});
}
async function saveChoice(page:Page,slot:number,name:string,formation:string,posture:string){
  await page.getByLabel("Formação",{exact:true}).selectOption(formation);
  await page.getByLabel("Postura",{exact:true}).selectOption(posture);
  const editor=page.locator(".saved-choice-editor");
  await openDetails(editor);
  await page.getByLabel("Vaga de escolha técnica").selectOption(String(slot));
  await page.locator("#save-choice-name").fill(name);
  await page.getByRole("button",{name:"Salvar escolha técnica",exact:true}).click();
  const confirmation=page.getByRole("status");await expect(confirmation).toContainText("guardada",{timeout:15000});
  await expect(confirmation).not.toContainText(/fixture-club|c_[0-9a-f]{8,}/i);
}
async function prepareMatches(pool:Pool,accountId:string,saveId:string){
  for(const kind of ["league","cup"] as const){
    const definition=alignmentDefinition("annual",2027);definition.edition.id=`${kind}-2027`;definition.edition.competitionId=kind;
    (definition.edition as unknown as Record<string,unknown>).name=kind==="league"?"Brasileirão":"Copa do Brasil";
    await pool.query("INSERT INTO save_world_editions(account_id,save_id,edition_id,division_id,definition) VALUES($1,$2,$3,'fixture-division-annual',$4)",[accountId,saveId,`${kind}-2027`,JSON.stringify(definition)]);
    await pool.query(`INSERT INTO save_world_matches(account_id,save_id,match_id,edition_id,phase_id,group_id,round_number,match_date,home_club_id,away_club_id)
      VALUES($1,$2,$3,$4,'league','all',1,'2027-01-15',$5,'fixture-club-eastfield')`,[accountId,saveId,`${kind}-match`,`${kind}-2027`,tacticsClub]);
  }
}
async function prepareTwentyTwo(pool:Pool,accountId:string,saveId:string,hash:string){
  const keepIds=Array.from({length:22},(_,index)=>tacticPlayer(index));
  expect(await releaseFixturePlayers(pool, {
    accountId, saveId, catalogVersion: hash, clubId: tacticsClub, effectiveOn: "2027-01-01",
    remaining: 22, selection: { keepIds }
  })).toBe(28);
  await prepareMatches(pool,accountId,saveId);
}

export async function lineupEditorScenario(page:Page,browser:Browser,pool:Pool,accountId:string){
  const scenarioStarted=Date.now();progress("scenario","start");
  page.setDefaultTimeout(15000);expect((await pool.query("SELECT current_database() AS db")).rows[0].db).toBe("gestor_futebol_test");
  const hash=await prepareTacticsFixture(pool),errors:string[]=[];let retryProof:Record<string,unknown>,conflictProof:Record<string,unknown>,mobileChoiceReplacement:boolean;page.on("pageerror",error=>errors.push(error.message));await mkdir(evidence,{recursive:true});
  await pool.query(`CREATE OR REPLACE FUNCTION task0191_snapshot_world() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.manager_name='TASK019.1 snapshot' THEN NEW.world_model=1; END IF; RETURN NEW; END $$`);
  await pool.query("CREATE TRIGGER task0191_snapshot_world BEFORE INSERT ON saves FOR EACH ROW EXECUTE FUNCTION task0191_snapshot_world()");
  try{
    const full=await createSave(page,hash,1,"TASK019.1 snapshot"),restricted=await createSave(page,hash,2,"TASK019.1 prepared");
    await waitReady(pool,full,accountId);await waitReady(pool,restricted,accountId);
    expect((await pool.query("SELECT world_model FROM saves WHERE id=$1 AND account_id=$2",[full,accountId])).rows[0].world_model).toBe(1);
    expect((await pool.query("SELECT world_model FROM saves WHERE id=$1 AND account_id=$2",[restricted,accountId])).rows[0].world_model).toBe(2);
    await prepareTwentyTwo(pool,accountId,restricted,hash);
    await verifyFixtureRosterFinance(page, pool, { accountId, saveId: restricted, clubId: tacticsClub, rosterSize: 22 });

    await page.setViewportSize({width:1440,height:900});await openEditor(page,full);
    const initial=await readTactics(page,full) as {supported:{formations:Array<{id:string}>};players:Array<{occurrenceId:string;adaptation:Array<{position:string;projectedOverall:number;generalOverall:number}>}>;effectiveLineup:{starters:Array<{occurrenceId:string|null}>};recommendation:{reserves:string[]};choices:unknown[]};
    expect(initial.supported.formations).toHaveLength(24);expect(initial.players).toHaveLength(50);expect(initial.effectiveLineup.starters.filter(player=>player.occurrenceId)).toHaveLength(11);
    expect(await page.getByLabel("Formação",{exact:true}).locator("option").count()).toBe(24);
    const originColors=await page.locator(".field-player .position-origin").evaluateAll(elements=>Array.from(new Set(elements.flatMap(item=>Array.from(item.classList).filter(name=>name.startsWith("position-origin--"))))));
    expect(originColors).toEqual(expect.arrayContaining(["position-origin--goalkeeper","position-origin--defence","position-origin--midfield","position-origin--attack"]));
    const allFormationDrawings:string[]=[],hitChecks:{width:number;slot:string}[]=[];
    progress("fixture-center-matrix","start",{rosterPlayers:initial.players.length,viewports:2,formations:initial.supported.formations.length});const fixtureMatrixStarted=Date.now();
    for(const viewport of [{width:1440,height:900},{width:844,height:390}]){
      const viewportStarted=Date.now();progress("fixture-center-matrix-viewport","start",{width:viewport.width});
      await page.setViewportSize(viewport);
      for(const [formationIndex,formation] of initial.supported.formations.entries()){
        await page.getByLabel("Formação",{exact:true}).selectOption(formation.id);await expect(page.locator(".field-player")).toHaveCount(11);
        const positions=await page.locator(".field-player").evaluateAll(elements=>elements.map(item=>item.getAttribute("data-position")));
        expect(positions.filter(position=>position==="GK")).toHaveLength(1);if(viewport.width===1440)allFormationDrawings.push(formation.id);
        if(viewport.width===1440&&formation.id==="6-3-1"){
          const centreBackLabels=await page.locator('.field-player[data-position="CB"] .field-role').allTextContents();
          expect(centreBackLabels).toEqual(expect.arrayContaining(["Zagueiro pela esquerda","Zagueiro pela direita"]));expect(new Set(centreBackLabels).size).toBeGreaterThan(1);
        }
        for(const marker of await page.locator(".field-player").all()){
          const hit=await marker.evaluate(element=>{element.scrollIntoView({block:"center",inline:"center"});const rect=element.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2,target=document.elementFromPoint(x,y),owner=target?.closest<HTMLElement>(".field-player");return {slot:element.getAttribute("data-slot-id"),hit:owner?.dataset.slotId,x,y,rect:{left:rect.left,top:rect.top,width:rect.width,height:rect.height},visual:{dx:element.getAttribute("data-visual-dx"),dy:element.getAttribute("data-visual-dy")}};});
          expect(hit.hit,`Centro do elenco de fixture ${viewport.width}px em ${hit.slot}: ${JSON.stringify(hit)}`).toBe(hit.slot);hitChecks.push({width:viewport.width,slot:hit.slot!});
          await page.mouse.click(hit.x,hit.y);expect(await marker.getAttribute("aria-pressed")).toBe("true");
          await page.keyboard.press("Enter");expect(await marker.getAttribute("aria-pressed")).toBe("false");
        }
        await expect(page.getByRole("status")).toContainText(/Sele.*cancelada\./);
        if(viewport.width===1440&&(formation.id==="6-3-1"||formation.id==="3-6-1")){
          await page.mouse.move(0,0);const file=`${evidence}/formacao-${formation.id}-desktop.png`;await page.screenshot({path:file,fullPage:true});
        }
        if(viewport.width===844&&formation.id==="6-3-1")await page.screenshot({path:`${evidence}/qa05-fixture-6-3-1-844x390.png`,fullPage:false});
        if((formationIndex+1)%6===0||formationIndex+1===initial.supported.formations.length)progress("fixture-center-matrix-progress","end",{width:viewport.width,completedFormations:formationIndex+1,totalFormations:initial.supported.formations.length});
      }
      progress("fixture-center-matrix-viewport","end",{width:viewport.width,durationMs:Date.now()-viewportStarted,centerTargets:hitChecks.filter(hit=>hit.width===viewport.width).length});
    }
    expect(allFormationDrawings).toEqual(initial.supported.formations.map(formation=>formation.id));
    expect(hitChecks).toHaveLength(528);progress("fixture-center-matrix","end",{durationMs:Date.now()-fixtureMatrixStarted,centerTargets:hitChecks.length,desktop:hitChecks.filter(hit=>hit.width===1440).length,landscape:hitChecks.filter(hit=>hit.width===844).length});
    await page.setViewportSize({width:1440,height:900});
    const keyboardCenter=page.locator('.field-player[data-position="CB"]').first();await keyboardCenter.focus();await keyboardCenter.press("Enter");await expect(keyboardCenter).toHaveAttribute("aria-pressed","true");
    await keyboardCenter.press("Enter");await expect(keyboardCenter).toHaveAttribute("aria-pressed","false");
    const qa05KeyboardActivation=true;
    await page.getByLabel("Formação",{exact:true}).selectOption("4-3-3");
    const frontline=await page.locator(".field-role").allTextContents();expect(frontline).toContain("Ponta esquerda");expect(frontline).toContain("Centroavante");expect(frontline).toContain("Ponta direita");
    for(const position of ["LW","ST","RW"]){const marker=page.locator(`.field-player[data-position="${position}"]`);await marker.click();await expect(marker).toHaveAttribute("aria-pressed","true");await marker.click();}
    const beforeCoach=await snapshot(page);await page.getByRole("button",{name:"Escolha do técnico",exact:true}).click();await expect(page.getByRole("button",{name:"Desfazer",exact:true})).toBeVisible();
    expect((await snapshot(page)).reserves).toEqual(initial.recommendation.reserves);
    await page.getByRole("button",{name:"Desfazer",exact:true}).click();await expect.poll(()=>snapshot(page)).toEqual(beforeCoach);

    await page.getByLabel("Buscar por nome ou posição").fill("Alex Homonym");
    const forward=page.locator(`.roster-select[data-player-id="${tacticPlayer(49)}"]`);await expect(forward).toBeVisible();await forward.click();await expect(forward).toHaveAttribute("aria-pressed","true");
    await forward.click();await expect(forward).toHaveAttribute("aria-pressed","false");await expect(page.getByRole("status")).toContainText("Sele\u00e7\u00e3o cancelada.");await forward.click();
    const keeper=page.locator('.field-player[data-position="GK"]');await expect(keeper.locator(".field-preview")).toContainText("Como Goleiro: OVR 8");
    await page.screenshot({path:`${evidence}/previa-ovr-goleiro-desktop.png`,fullPage:false});await keeper.click();
    await expect(keeper).toHaveAttribute("data-player-id",tacticPlayer(49));await expect(keeper).toHaveAttribute("data-projected-overall","8");
    await expect(keeper.locator(".position-origin")).toHaveClass(/position-origin--attack/);
    expect(await keeper.locator(".field-rating").innerText()).toContain("OVR 70");expect(await keeper.getAttribute("aria-label")).toContain("Como Goleiro: OVR 8");
    const initialVolante=page.locator('.field-player[data-position="CDM"]').first(),volanteId=(await initialVolante.getAttribute("data-player-id"))!,volante=page.locator(`.field-player[data-player-id="${volanteId}"]`),volanteX=await initialVolante.getAttribute("data-x"),volanteY=await initialVolante.getAttribute("data-y");await volante.click();
    await page.locator(".selected-slot-actions select").selectOption("CM");
    await expect(volante).toHaveAttribute("data-position","CM");await expect(volante).toHaveAttribute("data-x",volanteX!);await expect(volante).toHaveAttribute("data-y",volanteY!);
    await expect(volante.locator(".field-role")).toHaveText("Meio-campista pela esquerda");
    const keyboardTarget=page.locator('.field-player[data-position="CB"]').first(),keyboardX=Number(await keyboardTarget.getAttribute("data-x"));
    await keyboardTarget.focus();await keyboardTarget.press("ArrowLeft");await expect.poll(async()=>Number(await keyboardTarget.getAttribute("data-x"))).toBeCloseTo(keyboardX-0.025,3);
    await keyboardTarget.press("ArrowRight");await expect.poll(async()=>Number(await keyboardTarget.getAttribute("data-x"))).toBeCloseTo(keyboardX,3);
    await keyboardTarget.click();await page.getByRole("button",{name:"Ajustar por toque",exact:true}).click();
    const field=page.locator(".tactics-field"),fieldBox=await field.boundingBox();expect(fieldBox).not.toBeNull();
    await page.mouse.click(fieldBox!.x+fieldBox!.width*(.06+.88*.75),fieldBox!.y+fieldBox!.height*(.08+.84*(1-.28)));
    await expect.poll(async()=>Number(await keyboardTarget.getAttribute("data-x"))).toBeCloseTo(.75,2);
    await expect.poll(async()=>Number(await keyboardTarget.getAttribute("data-y"))).toBeCloseTo(.28,2);
    const dragBox=await keyboardTarget.boundingBox(),dragDx=Number(await keyboardTarget.getAttribute("data-visual-dx")),dragDy=Number(await keyboardTarget.getAttribute("data-visual-dy"));expect(dragBox).not.toBeNull();
    const dragPlayerId=await keyboardTarget.getAttribute("data-player-id");await page.mouse.move(dragBox!.x+dragBox!.width/2,dragBox!.y+dragBox!.height/2);await page.mouse.down();
    await page.mouse.move(fieldBox!.x+fieldBox!.width*(.06+.88*.62)+dragDx,fieldBox!.y+fieldBox!.height*(.08+.84*(1-.34))+dragDy,{steps:4});await page.mouse.up();
    await expect.poll(async()=>Number(await keyboardTarget.getAttribute("data-x"))).toBeCloseTo(.62,2);
    await expect.poll(async()=>Number(await keyboardTarget.getAttribute("data-y"))).toBeCloseTo(.34,2);
    await expect(keyboardTarget).toHaveAttribute("data-player-id",dragPlayerId!);
    await expect(page.getByRole("button",{name:"Ajustar por toque",exact:true})).toHaveAttribute("aria-pressed","false");
    await expect(keyboardTarget).toHaveAttribute("aria-pressed","false");await expect(page.locator(".selected-slot-actions")).toHaveCount(0);
    await page.screenshot({path:`${evidence}/funcao-ajuste-e-arraste-desktop.png`,fullPage:true});
    await page.getByLabel("Buscar por nome ou posição").fill("");
    const outOfRelation=page.locator(".roster-available .roster-player").filter({hasText:"Fora da relação"}).first();await expect(outOfRelation).toBeVisible();
    const draftBeforeLeaving=await snapshot(page);
    await page.locator(".squad-nav a").first().click();await expect(page.locator(".squad-tabs")).toBeVisible();
    await activate(page,page.locator(".squad-tabs a").filter({hasText:"Escala"}));await expect(page.locator(".field-player")).toHaveCount(11);await expect.poll(()=>snapshot(page)).toEqual(draftBeforeLeaving);
    const movedId=await outOfRelation.getAttribute("data-player-id"),movedName=(await outOfRelation.locator(".roster-copy > strong").innerText()).trim();
    const beforeBoundary=await snapshot(page),lastReserve=beforeBoundary.reserves.at(-1)!;
    await outOfRelation.locator(".roster-select").click();await page.locator(`.roster-select[data-player-id="${lastReserve}"]`).click();
    await expect(page.locator(`.roster-available .roster-player[data-player-id="${movedId}"] .roster-status`)).toHaveText("Reserva · 15/15");
    await page.screenshot({path:`${evidence}/disponiveis-fronteira-15-16-desktop.png`,fullPage:true});
    const beforeBankSwap=await snapshot(page),bankFirst=beforeBankSwap.reserves[0]!,bankSecond=beforeBankSwap.reserves[1]!;
    await page.locator(`.roster-select[data-player-id="${bankFirst}"]`).click();await page.locator(`.roster-select[data-player-id="${bankSecond}"]`).click();
    await expect.poll(async()=>((await snapshot(page)).reserves.slice(0,2))).toEqual([bankSecond,bankFirst]);
    const fieldMarkers=page.locator('.field-player[data-position="CB"]'),firstMarker=fieldMarkers.nth(0),secondMarker=fieldMarkers.nth(1),firstId=await firstMarker.getAttribute("data-player-id"),secondId=await secondMarker.getAttribute("data-player-id");
    await firstMarker.click();await secondMarker.click();await expect(firstMarker).toHaveAttribute("data-player-id",secondId!);await expect(secondMarker).toHaveAttribute("data-player-id",firstId!);
    const winger=page.locator('.field-player[data-position="RW"]').first(),starterLeaving=await winger.getAttribute("data-player-id"),beforeFirstReserveSwap=await snapshot(page),reserveEntering=beforeFirstReserveSwap.reserves[0]!;
    await winger.click();await page.locator(`.roster-select[data-player-id="${reserveEntering}"]`).click();
    await expect(winger).toHaveAttribute("data-player-id",reserveEntering);await expect(page.locator(`.roster-select[data-player-id="${starterLeaving}"]`)).toBeVisible();
    const afterFirstReserveSwap=await snapshot(page);expect(afterFirstReserveSwap.reserves[0]).toBe(starterLeaving);expect(afterFirstReserveSwap.reserves.slice(1)).toEqual(beforeFirstReserveSwap.reserves.slice(1));
    await expect(page.getByRole("button",{name:/Subir|Descer .* na ordem/})).toHaveCount(0);
    await expect(page.locator(".roster-order-actions")).toHaveCount(0);
    await page.screenshot({path:`${evidence}/trocas-por-clique-desktop.png`,fullPage:true});
    const moved=await snapshot(page);await page.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(page.getByRole("status")).toContainText("salvo");
    const saved=await readTactics(page,full) as {confirmed:{lineup:{formation:string;starters:Array<{occurrenceId:string;position:string;x:number;y:number}>;reserves:string[];rosterOrder:string[]};revision:string}};
    expect(saved.confirmed.lineup.formation).toBe(moved.formation);expect(saved.confirmed.lineup.starters).toHaveLength(11);expect(saved.confirmed.lineup.reserves).toHaveLength(15);
    const legacyConfirmed=JSON.parse(JSON.stringify(saved.confirmed)) as {lineup:{starters:Array<{occurrenceId:string;position:string;x:number;y:number;roleId?:string}>}};
    for(const player of legacyConfirmed.lineup.starters)delete player.roleId;
    const legacyMidfielder=legacyConfirmed.lineup.starters.find(player=>["CDM","CM","CAM","LM","RM"].includes(player.position));expect(legacyMidfielder).toBeTruthy();legacyMidfielder!.y=.49;
    await pool.query("UPDATE save_tactics SET confirmed=$3::jsonb WHERE account_id=$1 AND save_id=$2 AND club_id=$4",[accountId,full,JSON.stringify(legacyConfirmed),tacticsClub]);
    await page.reload();await openEditor(page,full);expect((await snapshot(page)).starters.map(player=>player.occurrenceId).sort()).toEqual(moved.starters.map(player=>player.occurrenceId).sort());
    await expect(page.locator(`.field-player[data-player-id="${legacyMidfielder!.occurrenceId}"]`)).toHaveAttribute("data-y","0.49");
    const legacyRead=await readTactics(page,full) as {effectiveLineup:{starters:Array<{occurrenceId:string|null}>}};expect(legacyRead.effectiveLineup.starters.filter(player=>player.occurrenceId)).toHaveLength(11);
    await expect(page.locator(`.field-player[data-player-id="${volanteId}"]`)).toHaveAttribute("data-position","CM");

    // QA-05: reproduce a legacy lineup whose two center backs share persisted coordinates.
    const overlapping=JSON.parse(JSON.stringify(saved.confirmed)) as {lineup:{starters:Array<{occurrenceId:string;position:string;x:number;y:number}>}};
    const centerBacks=overlapping.lineup.starters.filter(player=>player.position==="CB");expect(centerBacks.length).toBeGreaterThanOrEqual(2);
    centerBacks[1]!.x=centerBacks[0]!.x;centerBacks[1]!.y=centerBacks[0]!.y;
    await pool.query("UPDATE save_tactics SET confirmed=$3::jsonb WHERE account_id=$1 AND save_id=$2 AND club_id=$4",[accountId,full,JSON.stringify(overlapping),tacticsClub]);
    await page.reload();await openEditor(page,full);
    const legacyChooser=page.getByRole("group",{name:"Vagas com coordenadas de origem coincidentes"});await expect(legacyChooser).toBeVisible();
    const chooserButton=legacyChooser.getByRole("button").filter({hasText:"Tactics Athlete 10"}).first();await chooserButton.focus();await chooserButton.press("Enter");
    const chosenFromName=page.locator(`.field-player[data-player-id="${centerBacks[0]!.occurrenceId}"]`);await expect(chosenFromName).toHaveAttribute("aria-pressed","true");
    await chooserButton.press("Enter");await expect(chosenFromName).toHaveAttribute("aria-pressed","false");
    const coincidentIds=centerBacks.slice(0,2).map(player=>player.occurrenceId),qa05Hits:Array<{viewport:number;slot:string;hit:string|null}>=[];
    for(const viewport of [{width:1440,height:900},{width:844,height:390}]){
      await page.setViewportSize(viewport);
      for(const id of coincidentIds){
        const marker=page.locator(`.field-player[data-player-id="${id}"]`);
        const hit=await marker.evaluate(element=>{element.scrollIntoView({block:"center",inline:"center"});const rect=element.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2,target=document.elementFromPoint(x,y);return {slot:element.getAttribute("data-slot-id")??"",hit:target?.closest<HTMLElement>(".field-player")?.dataset.slotId??null,x,y};});
        expect(hit.hit,`Centro legado em ${viewport.width}px: ${JSON.stringify(hit)}`).toBe(hit.slot);qa05Hits.push({viewport:viewport.width,slot:hit.slot,hit:hit.hit});
        await page.mouse.click(hit.x,hit.y);expect(await marker.getAttribute("aria-pressed")).toBe("true");
        await page.keyboard.press("Enter");expect(await marker.getAttribute("aria-pressed")).toBe("false");
      }
    }
    const persistedOverlap=(await pool.query<{confirmed:{lineup:{starters:Array<{occurrenceId:string;x:number;y:number}>}}}>("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2 AND club_id=$3",[accountId,full,tacticsClub])).rows[0]!.confirmed.lineup.starters.filter(player=>coincidentIds.includes(player.occurrenceId));
    expect(persistedOverlap[0]!.x).toBe(persistedOverlap[1]!.x);expect(persistedOverlap[0]!.y).toBe(persistedOverlap[1]!.y);
    const qa05LegacyReproduction={coincidentOccurrenceIds:coincidentIds,hitTests:qa05Hits,persistedCoordinatesPreserved:true,keyboardNameChooser:true};

    // QA-07: the server commits the command, but its first response is lost in transit.
    const tacticsPath=`**/saves/${full}/tactics`;let putAttempts=0,firstIdempotencyKey="",retryIdempotencyKey="",firstCommandBody:unknown,retryCommandBody:unknown;
    await page.route(tacticsPath,async route=>{
      if(route.request().method()!=="PUT"){await route.continue();return;}
      putAttempts++;const key=route.request().headers()["idempotency-key"]??"";
      if(putAttempts===1){firstIdempotencyKey=key;firstCommandBody=route.request().postDataJSON();const response=await route.fetch();expect(response.status()).toBe(200);await route.abort("failed");return;}
      retryIdempotencyKey=key;retryCommandBody=route.request().postDataJSON();await route.continue();
    });
    await page.getByLabel("Formação",{exact:true}).selectOption("4-2-3-1");await expect(page.locator('.field-player:not([data-player-id=""])')).toHaveCount(11);
    await page.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(page.getByRole("button",{name:"Tentar novamente o salvamento",exact:true})).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("Seu rascunho está preservado");
    await page.screenshot({path:`${evidence}/retry-resposta-perdida-desktop.png`,fullPage:true});
    await page.locator(".squad-nav a").first().click();await expect(page.locator(".squad-tabs")).toBeVisible();
    await page.locator(".squad-tabs a").filter({hasText:"Escala"}).click();await expect(page.getByRole("button",{name:"Tentar novamente o salvamento",exact:true})).toBeVisible();
    const receiptBefore=(await pool.query<{revision:string;receipts:number;events:number}>(`SELECT s.revision::text AS revision,count(DISTINCT cr.command_id)::int AS receipts,count(DISTINCT e.event_id)::int AS events
      FROM saves s LEFT JOIN command_receipts cr ON cr.account_id=s.account_id AND cr.save_id=s.id AND cr.command_type='tactics.confirm' AND cr.idempotency_key=$3
      LEFT JOIN events e ON e.account_id=cr.account_id AND e.save_id=cr.save_id AND e.command_id=cr.command_id
      WHERE s.account_id=$1 AND s.id=$2 GROUP BY s.revision`,[accountId,full,firstIdempotencyKey])).rows[0];
    expect(receiptBefore).toMatchObject({receipts:1,events:1});
    await page.getByRole("button",{name:"Tentar novamente o salvamento",exact:true}).click();await expect(page.getByRole("status")).toHaveText("Time-base salvo.");
    const receiptAfter=(await pool.query<{revision:string;receipts:number;events:number}>(`SELECT s.revision::text AS revision,count(DISTINCT cr.command_id)::int AS receipts,count(DISTINCT e.event_id)::int AS events
      FROM saves s LEFT JOIN command_receipts cr ON cr.account_id=s.account_id AND cr.save_id=s.id AND cr.command_type='tactics.confirm' AND cr.idempotency_key=$3
      LEFT JOIN events e ON e.account_id=cr.account_id AND e.save_id=cr.save_id AND e.command_id=cr.command_id
      WHERE s.account_id=$1 AND s.id=$2 GROUP BY s.revision`,[accountId,full,firstIdempotencyKey])).rows[0];
    expect(putAttempts).toBe(2);expect(retryIdempotencyKey).toBe(firstIdempotencyKey);expect(retryCommandBody).toEqual(firstCommandBody);expect(receiptAfter).toEqual(receiptBefore);
    retryProof={responseLostAfterCommit:true,retryEnabled:true,reentryBeforeRetry:true,idempotencyKeyReused:retryIdempotencyKey===firstIdempotencyKey,
      bodyReused:JSON.stringify(retryCommandBody)===JSON.stringify(firstCommandBody),receipts:receiptAfter.receipts,events:receiptAfter.events,revisionBeforeRetry:receiptBefore.revision,revisionAfterRetry:receiptAfter.revision};
    await page.unroute(tacticsPath);

    // QA-20: two tabs edit from one revision and compare tactical dimensions, starters, bench and order.
    await page.getByLabel("Formação",{exact:true}).selectOption("4-3-3");await page.getByLabel("Estilo").selectOption("possession");
    await page.getByLabel("Postura").selectOption("attacking");await page.getByLabel("Ritmo").selectOption("fast");
    const concurrent=await page.context().newPage();concurrent.setDefaultTimeout(15000);await openEditor(concurrent,full);
    const concurrentCenterBack=concurrent.locator('.field-player[data-position="CB"]').first(),oldStarterId=(await concurrentCenterBack.getAttribute("data-player-id"))!;
    const oldStarterName=(await concurrentCenterBack.locator(".field-name").innerText()).trim(),replacementId=(await snapshot(concurrent)).reserves[0]!;
    const replacementName=(await concurrent.locator(`.roster-select[data-player-id="${replacementId}"] .roster-copy > strong`).innerText()).trim();
    await concurrent.getByLabel("Estilo").selectOption("vertical");await concurrent.getByLabel("Postura").selectOption("defensive");await concurrent.getByLabel("Ritmo").selectOption("controlled");
    await concurrentCenterBack.click();await concurrent.locator(`.roster-select[data-player-id="${replacementId}"]`).click();
    await expect(concurrent.locator(`.field-player[data-player-id="${replacementId}"]`)).toHaveCount(1);await expect(concurrent.locator(`.roster-select[data-player-id="${oldStarterId}"]`)).toBeVisible();
    const beforeBankReorder=await snapshot(concurrent),firstBankId=beforeBankReorder.reserves[0]!,secondBankId=beforeBankReorder.reserves[1]!;
    await concurrent.locator(`.roster-select[data-player-id="${firstBankId}"]`).click();await concurrent.locator(`.roster-select[data-player-id="${secondBankId}"]`).click();
    await concurrent.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(concurrent.getByRole("status")).toContainText("salvo");
    await page.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(page.getByRole("heading",{name:"Outra aba alterou a carreira"})).toBeVisible();
    await page.getByRole("button",{name:"Carregar versão atual para comparar",exact:true}).click();await expect(page.locator(".comparison-version")).toHaveCount(2);
    const versions=page.locator(".comparison-version"),serverVersion=versions.nth(0),draftVersion=versions.nth(1),serverStarters=await serverVersion.locator("ol").first().innerText(),draftStarters=await draftVersion.locator("ol").first().innerText(),serverBank=await serverVersion.locator("ol").nth(1).innerText(),draftBank=await draftVersion.locator("ol").nth(1).innerText(),serverOrder=await serverVersion.locator("p").nth(1).innerText(),draftOrder=await draftVersion.locator("p").nth(1).innerText();
    expect(serverVersion).toContainText("4-2-3-1");expect(draftVersion).toContainText("4-3-3");expect(serverStarters).toContain(replacementName);expect(serverStarters).not.toContain(oldStarterName);expect(draftStarters).toContain(oldStarterName);expect(draftStarters).not.toContain(replacementName);
    expect(serverVersion).toContainText("Jogo vertical");expect(serverVersion).toContainText("Defensiva");expect(serverVersion).toContainText("Controlado");
    expect(draftVersion).toContainText("Posse e controle");expect(draftVersion).toContainText("Ofensiva");expect(draftVersion).toContainText("Rápido");
    expect(serverBank).not.toEqual(draftBank);expect(serverOrder).not.toEqual(draftOrder);
    await page.screenshot({path:`${evidence}/comparacao-conflito-duas-abas-desktop.png`,fullPage:true});
    conflictProof={serverFormation:"4-2-3-1",draftFormation:"4-3-3",serverStarter:replacementName,draftStarter:oldStarterName,staleWriteRejected:true};
    await page.getByRole("button",{name:"Usar versão do servidor",exact:true}).click();await expect(page.getByLabel("Formação",{exact:true})).toHaveValue("4-2-3-1");await concurrent.close();

    // QA-44: retain a dirty draft through navigation/refresh and resolve conflicts both ways.
    progress("qa44","start");const qa44Started=Date.now();
    const sourceView=await readTactics(page,full) as {revision:string};
    await page.getByLabel("Formação",{exact:true}).selectOption("6-3-1");
    const retainedDraft=await snapshot(page);
    await page.locator(".squad-nav a").first().click();await expect(page.locator(".squad-tabs")).toBeVisible();
    const reentryWriter=await page.context().newPage();reentryWriter.setDefaultTimeout(15000);await openEditor(reentryWriter,full);
    await reentryWriter.getByLabel("Formação",{exact:true}).selectOption("3-6-1");
    await reentryWriter.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(reentryWriter.getByRole("status")).toContainText("salvo");
    const writerView=await readTactics(reentryWriter,full) as {revision:string;confirmed:{lineup:{formation:string}}};
    await reentryWriter.close();await page.goBack();await expect(page.locator(".field-player")).toHaveCount(11);
    const reopenedDraft=await snapshot(page),beforeStaleWrite=await readTactics(page,full) as {revision:string;confirmed:{lineup:{formation:string}}};
    expect(reopenedDraft.formation).toBe(retainedDraft.formation);expect(sourceView.revision).not.toBe(writerView.revision);expect(beforeStaleWrite.revision).toBe(writerView.revision);
    await expect(page.getByRole("heading",{name:"Outra aba alterou a carreira",exact:true})).toBeVisible();
    await page.reload();await openEditor(page,full);await expect(page.getByRole("heading",{name:"Outra aba alterou a carreira",exact:true})).toBeVisible();
    expect(await snapshot(page)).toEqual(retainedDraft);
    await page.screenshot({path:`${evidence}/qa44-refresh-conflict-restored-desktop.png`,fullPage:true});
    await page.getByRole("button",{name:"Carregar versão atual para comparar",exact:true}).click();await expect(page.locator(".comparison-version")).toHaveCount(2);
    await expect(page.locator(".comparison-version").nth(0)).toContainText(writerView.confirmed.lineup.formation);
    await expect(page.locator(".comparison-version").nth(1)).toContainText(retainedDraft.formation);
    await page.getByRole("button",{name:"Usar versão do servidor",exact:true}).click();
    const afterStaleWrite=await readTactics(page,full) as {revision:string;confirmed:{lineup:{formation:string}}};
    expect(afterStaleWrite.revision).toBe(writerView.revision);expect(afterStaleWrite.confirmed.lineup.formation).toBe(writerView.confirmed.lineup.formation);
    const qa44Reproduction={sourceRevisionBeforeLeaving:sourceView.revision,revisionWrittenByOtherTab:writerView.revision,
      newerFormationBeforeReentry:writerView.confirmed.lineup.formation,staleDraftOnReentry:reopenedDraft.formation,
      conflictOnReentry:true,backNavigationRestoredDraft:true,refreshRestoredConflict:true,explicitServerChoice:true,staleDraftOverwroteNewerRevision:false};

    await page.getByLabel("Forma\u00e7\u00e3o",{exact:true}).selectOption("4-3-3");
    await page.getByRole("button",{name:"Salvar escala\u00e7\u00e3o",exact:true}).click();await expect(page.getByRole("status")).toContainText("salvo");
    const afterServerResolution=await readTactics(page,full) as {revision:string;confirmed:{lineup:{formation:string}}};
    expect(afterServerResolution.confirmed.lineup.formation).toBe("4-3-3");

    const keepDraftTab=await page.context().newPage();keepDraftTab.setDefaultTimeout(15000);await openEditor(keepDraftTab,full);
    await page.getByLabel("Forma\u00e7\u00e3o",{exact:true}).selectOption("5-3-2");const draftBeforeKeep=await snapshot(page);
    await keepDraftTab.getByLabel("Forma\u00e7\u00e3o",{exact:true}).selectOption("3-6-1");
    await keepDraftTab.getByRole("button",{name:"Salvar escala\u00e7\u00e3o",exact:true}).click();await expect(keepDraftTab.getByRole("status")).toContainText("salvo");
    const keepDraftServer=await readTactics(keepDraftTab,full) as {revision:string;confirmed:{lineup:{formation:string}}};
    await page.getByRole("button",{name:"Salvar escala\u00e7\u00e3o",exact:true}).click();await expect(page.getByRole("heading",{name:"Outra aba alterou a carreira",exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Carregar vers\u00e3o atual para comparar",exact:true}).click();
    await expect(page.locator(".comparison-version").nth(0)).toContainText("3-6-1");await expect(page.locator(".comparison-version").nth(1)).toContainText("5-3-2");
    await page.getByRole("button",{name:"Manter meu rascunho para revis\u00e3o",exact:true}).click();
    await expect(page.getByLabel("Forma\u00e7\u00e3o",{exact:true})).toHaveValue("5-3-2");expect(await snapshot(page)).toEqual(draftBeforeKeep);
    await keepDraftTab.close();await page.getByRole("button",{name:"Salvar escala\u00e7\u00e3o",exact:true}).click();await expect(page.getByRole("status")).toContainText("salvo");
    const afterKeepDraft=await readTactics(page,full) as {revision:string;confirmed:{lineup:{formation:string}}};
    expect(afterKeepDraft.confirmed.lineup.formation).toBe("5-3-2");expect(afterKeepDraft.revision).not.toBe(keepDraftServer.revision);
    Object.assign(qa44Reproduction,{serverChoiceResaved:true,serverChoiceFormation:afterServerResolution.confirmed.lineup.formation,
      keepDraftChoiceResaved:true,keptDraftFormation:afterKeepDraft.confirmed.lineup.formation,serverRevisionBeforeDraftSave:keepDraftServer.revision,
      revisionAfterDraftSave:afterKeepDraft.revision});
    await prepareMatches(pool,accountId,full);
    await page.reload();await openEditor(page,full);
    await page.getByLabel("Disponibilidade para partida").selectOption("league-match");
    const leagueStart=await readTactics(page,full,"league-match") as {context:{match:{matchId:string;competitionName:string;date:string}}};
    expect(leagueStart.context.match).toMatchObject({matchId:"league-match",competitionName:"Brasileirão",date:"2027-01-15"});
    await page.getByLabel("Forma\u00e7\u00e3o",{exact:true}).selectOption("4-4-2");const leagueDraftBeforeConflict=await snapshot(page);
    const cupConflictTab=await page.context().newPage();cupConflictTab.setDefaultTimeout(15000);await openEditor(cupConflictTab,full);
    await cupConflictTab.getByLabel("Disponibilidade para partida").selectOption("cup-match");
    const cupContext=await readTactics(cupConflictTab,full,"cup-match") as {context:{match:{matchId:string;competitionName:string;date:string}}};
    expect(cupContext.context.match).toMatchObject({matchId:"cup-match",competitionName:"Copa do Brasil",date:"2027-01-15"});
    await cupConflictTab.getByLabel("Postura").selectOption("defensive");
    await cupConflictTab.getByRole("button",{name:"Salvar escala\u00e7\u00e3o",exact:true}).click();await expect(cupConflictTab.getByRole("status")).toHaveText("Escala\u00e7\u00e3o salva para esta partida.");
    const cupRevision=await readTactics(cupConflictTab,full,"cup-match") as {revision:string;confirmed:{matchId:string|null}};expect(cupRevision.confirmed.matchId).toBe("cup-match");
    await page.getByRole("button",{name:"Salvar escala\u00e7\u00e3o",exact:true}).click();await expect(page.getByRole("heading",{name:"Outra aba alterou a carreira",exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Carregar vers\u00e3o atual para comparar",exact:true}).click();
    const leagueAfterCupWrite=await readTactics(page,full,"league-match") as {revision:string;context:{match:{matchId:string;competitionName:string;date:string}}};
    expect(leagueAfterCupWrite.revision).toBe(cupRevision.revision);expect(leagueAfterCupWrite.context.match).toMatchObject({matchId:"league-match",competitionName:"Brasileirão",date:"2027-01-15"});
    await expect(page.getByLabel("Disponibilidade para partida")).toHaveValue("league-match");
    await page.screenshot({path:`${evidence}/qa44-cross-competition-date-conflict-desktop.png`,fullPage:true});
    await page.getByRole("button",{name:"Manter meu rascunho para revis\u00e3o",exact:true}).click();
    await expect(page.getByLabel("Disponibilidade para partida")).toHaveValue("league-match");expect(await snapshot(page)).toEqual(leagueDraftBeforeConflict);
    await cupConflictTab.close();await page.getByRole("button",{name:"Salvar escala\u00e7\u00e3o",exact:true}).click();await expect(page.getByRole("status")).toHaveText("Escala\u00e7\u00e3o salva para esta partida.");
    const leagueAfterResolution=await readTactics(page,full,"league-match") as {revision:string;confirmed:{matchId:string|null};context:{match:{matchId:string;date:string}}};
    expect(leagueAfterResolution.confirmed.matchId).toBe("league-match");expect(leagueAfterResolution.context.match).toMatchObject({matchId:"league-match",date:"2027-01-15"});
    await page.getByLabel("Disponibilidade para partida").selectOption("");
    Object.assign(qa44Reproduction,{differentCompetitionConflict:true,conflictDate:"2027-01-15",serverChoiceResaved:true,keptDraftChoiceResaved:true,
      leagueDraftKeptAcrossCupWrite:true,leagueSavedAfterResolution:true,leagueRevisionAfterResolution:leagueAfterResolution.revision});
    progress("qa44","end",{durationMs:Date.now()-qa44Started,serverChoiceResaved:true,keptDraftResaved:true,refreshAndBack:true,crossCompetitionDateConflict:true});

    await saveChoice(page,1,"Pressão em casa","4-3-3","attacking");
    await saveChoice(page,2,"Jogo fora","5-4-1","defensive");
    await saveChoice(page,3,"Plano alternativo","6-3-1","balanced");
    const choices=page.locator(".saved-choice-list");await choices.locator("summary").click();
    await expect(choices.locator("li")).toHaveCount(3);
    const outsideDraft=await snapshot(page);
    const away=choices.locator("li").filter({hasText:"Jogo fora"});await away.getByRole("button",{name:"Carregar"}).click();
    await expect(page.getByLabel("Formação",{exact:true})).toHaveValue("5-4-1");await expect(page.getByLabel("Postura",{exact:true})).toHaveValue("defensive");
    await page.getByRole("button",{name:"Desfazer",exact:true}).click();await expect.poll(()=>snapshot(page)).toEqual(outsideDraft);
    await page.locator(".tactics-controls select").nth(0).selectOption("5-4-1");await page.locator(".tactics-controls select").nth(2).selectOption("defensive");
    const replaceKeyboard=choices.locator("li").filter({hasText:"Jogo fora"}).getByRole("button",{name:"Substituir"});await replaceKeyboard.focus();await replaceKeyboard.press("Enter");
    const choiceEditor=page.locator(".saved-choice-editor");await openDetails(choiceEditor);
    await page.getByLabel("Nome (opcional)").fill("Jogo fora revisto");await page.getByLabel("Confirme a substituição de Jogo fora").fill("Jogo fora");
    const saveChoiceKeyboard=page.getByRole("button",{name:"Salvar escolha técnica",exact:true});await saveChoiceKeyboard.focus();await saveChoiceKeyboard.press("Enter");await expect(page.getByRole("status")).toContainText("guardada");
    const savedList=page.locator(".saved-choice-list");await openDetails(savedList);await savedList.locator("li").filter({hasText:"Plano alternativo"}).getByRole("button",{name:"Excluir"}).click();
    await expect(savedList.locator("li")).toHaveCount(2);
    await saveChoice(page,3,"Plano reutilizado","3-6-1","attacking");
    const serverChoices=await readTactics(page,full) as {choices:Array<{slotNumber:number;name:string;formation:string;posture:string;starters:Array<{occurrenceId:string}>}>};
    expect(serverChoices.choices.map(choice=>choice.name)).toEqual(["Pressão em casa","Jogo fora revisto","Plano reutilizado"]);
    expect(serverChoices.choices.map(choice=>choice.formation)).toEqual(["4-3-3","5-4-1","3-6-1"]);
    expect((await pool.query("SELECT count(*)::int n FROM save_tactics_choices WHERE account_id=$1 AND save_id=$2",[accountId,full])).rows[0].n).toBe(3);
    await openDetails(page.locator(".saved-choice-list"));await page.screenshot({path:`${evidence}/escolhas-tecnicas-desktop.png`,fullPage:true});
    const choiceRows=await pool.query("SELECT slot_number,choice_name,choice FROM save_tactics_choices WHERE account_id=$1 AND save_id=$2 ORDER BY slot_number",[accountId,full]);
    expect(choiceRows.rows).toHaveLength(3);expect(choiceRows.rows[1].choice.starters).toHaveLength(11);

    const desktopContext=await browser.newContext({baseURL:WEB_BASE_URL,viewport:{width:844,height:390},hasTouch:true,isMobile:true,storageState:await page.context().storageState()});
    await redirectLegacyApiRequests(desktopContext);
    try{
      const phone=await desktopContext.newPage();phone.setDefaultTimeout(15000);await openEditor(phone,full);
      const touchCenterMarker=phone.locator(".field-player").first();await touchCenterMarker.scrollIntoViewIfNeeded();
      const touchCenterBox=await touchCenterMarker.boundingBox();expect(touchCenterBox).not.toBeNull();
      await phone.touchscreen.tap(touchCenterBox!.x+touchCenterBox!.width/2,touchCenterBox!.y+touchCenterBox!.height/2);await expect(touchCenterMarker).toHaveAttribute("aria-pressed","true");
      await phone.touchscreen.tap(touchCenterBox!.x+touchCenterBox!.width/2,touchCenterBox!.y+touchCenterBox!.height/2);await expect(touchCenterMarker).toHaveAttribute("aria-pressed","false");
      await phone.locator(".saved-choice-list summary").tap();await expect(phone.locator(".saved-choice-list li")).toHaveCount(3);
      await phone.screenshot({path:`${evidence}/escolhas-tecnicas-844x390.png`,fullPage:true});
      await phone.locator(".saved-choice-list li").filter({hasText:"Jogo fora revisto"}).getByRole("button",{name:"Carregar"}).tap();
      await expect(phone.getByLabel("Formação",{exact:true})).toHaveValue("5-4-1");
      const phoneAway=phone.locator(".saved-choice-list li").filter({hasText:"Jogo fora revisto"});await phoneAway.getByRole("button",{name:"Substituir"}).tap();
      await expect(phone.getByLabel("Nome (opcional)")).toBeVisible();await phone.screenshot({path:`${evidence}/substituir-escolha-toque-844x390.png`});
      await phone.getByLabel("Nome (opcional)").fill("Jogo fora no toque");await phone.getByLabel("Confirme a substituição de Jogo fora revisto").fill("Jogo fora revisto");
      await phone.getByRole("button",{name:"Salvar escolha técnica",exact:true}).tap();await expect(phone.getByRole("status")).toContainText("guardada");mobileChoiceReplacement=true;
      await phone.getByLabel("Disponibilidade para partida").selectOption("");
      const phoneCandidate=phone.locator(".roster-available .roster-select").first();await phoneCandidate.tap();
      await expect(phone.locator(".field-preview").first()).toContainText("Como");
      await phoneCandidate.tap();
    const phoneMarkers=phone.locator('.field-player[data-position="CB"]'),phoneFirst=phoneMarkers.nth(0),phoneSecond=phoneMarkers.nth(1),phoneFirstId=await phoneFirst.getAttribute("data-player-id"),phoneSecondId=await phoneSecond.getAttribute("data-player-id");
      await phoneFirst.tap();await phoneSecond.tap();await expect(phoneFirst).toHaveAttribute("data-player-id",phoneSecondId!);await expect(phoneSecond).toHaveAttribute("data-player-id",phoneFirstId!);
      const phoneBank=(await snapshot(phone)).reserves;await phone.locator(`.roster-select[data-player-id="${phoneBank[0]}"]`).tap();await phone.locator(`.roster-select[data-player-id="${phoneBank[1]}"]`).tap();await expect.poll(async()=>((await snapshot(phone)).reserves.slice(0,2))).toEqual([phoneBank[1],phoneBank[0]]);
      const initialTouchTarget=phone.locator('.field-player[data-position="CM"]').first(),touchTargetId=(await initialTouchTarget.getAttribute("data-player-id"))!,touchTarget=phone.locator(`.field-player[data-player-id="${touchTargetId}"]`);await touchTarget.tap();await phone.getByRole("button",{name:"Ajustar por toque",exact:true}).tap();
      const touchField=phone.locator(".tactics-field"),touchBox=await touchField.boundingBox();expect(touchBox).not.toBeNull();
      await phone.touchscreen.tap(touchBox!.x+touchBox!.width*(.06+.88*.7),touchBox!.y+touchBox!.height*(.08+.84*(1-.48)));
      await expect.poll(async()=>Number(await touchTarget.getAttribute("data-x"))).toBeCloseTo(.7,2);await expect.poll(async()=>Number(await touchTarget.getAttribute("data-y"))).toBeCloseTo(.48,2);
      await touchTarget.tap();const functionSelect=phone.locator(".selected-slot-actions select");await expect(functionSelect).toBeVisible();await functionSelect.selectOption("CDM");await expect(touchTarget).toHaveAttribute("data-position","CDM");await functionSelect.selectOption("CM");await expect(touchTarget).toHaveAttribute("data-position","CM");
      await expect(phone.getByRole("button",{name:"Salvar escalação",exact:true})).toBeEnabled();
      await phone.getByRole("button",{name:"Salvar escalação",exact:true}).tap();await expect(phone.getByRole("status")).toContainText("salvo");
      await phone.locator(".tactics-field").scrollIntoViewIfNeeded();await phone.screenshot({path:`${evidence}/editor-elenco-844x390.png`,fullPage:true});await phone.screenshot({path:`${evidence}/editor-elenco-844x390-viewport.png`});
      const mobileSaved=await readTactics(phone,full) as {confirmed:{matchId:string|null;lineup:{starters:Array<unknown>}}};
      expect(mobileSaved.confirmed.matchId).toBeNull();expect(mobileSaved.confirmed.lineup.starters).toHaveLength(11);
      expect(await phone.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBe(0);
    }finally{await desktopContext.close();}

    const officialRoster=await prepareOfficialTwentyTwoTacticsFixture(pool),officialSave=await createSave(page,officialRoster.hash,3,"TASK-019.1 roster 22");
    await waitReady(pool,officialSave,accountId);await page.setViewportSize({width:1440,height:900});await openEditor(page,officialSave);
    const officialView=await readTactics(page,officialSave) as {players:Array<{occurrenceId:string}>;supported:{formations:Array<{id:string}>}};
    expect(officialRoster.playerCount).toBe(22);expect(officialView.players).toHaveLength(22);expect(officialView.supported.formations).toHaveLength(24);
    const officialHitMatrix:Array<{width:number;formation:string;slot:string;hit:string|null}>=[];progress("qa05-official-center-matrix","start",{rosterPlayers:22,viewports:2,formations:24});const officialMatrixStarted=Date.now();
    for(const viewport of [{width:1440,height:900},{width:844,height:390}]){
      const viewportStarted=Date.now();progress("qa05-official-center-matrix-viewport","start",{width:viewport.width});
      await page.setViewportSize(viewport);
      for(const [formationIndex,formation] of officialView.supported.formations.entries()){
        await page.getByLabel("Formação",{exact:true}).selectOption(formation.id);
        for(const marker of await page.locator(".field-player").all()){
          const center=await marker.evaluate(element=>{element.scrollIntoView({block:"center",inline:"center"});const rect=element.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2,target=document.elementFromPoint(x,y);return {slot:element.getAttribute("data-slot-id")??"",hit:target?.closest<HTMLElement>(".field-player")?.dataset.slotId??null,x,y};});
          expect(center.hit,`Elenco oficial 22, ${formation.id}, ${viewport.width}px: ${JSON.stringify(center)}`).toBe(center.slot);
          await page.mouse.click(center.x,center.y);expect(await marker.getAttribute("aria-pressed")).toBe("true");
          await page.keyboard.press("Enter");expect(await marker.getAttribute("aria-pressed")).toBe("false");
          officialHitMatrix.push({width:viewport.width,formation:formation.id,slot:center.slot,hit:center.hit});
        }
        if((formationIndex+1)%6===0||formationIndex+1===officialView.supported.formations.length)progress("qa05-official-center-matrix-progress","end",{width:viewport.width,completedFormations:formationIndex+1,totalFormations:officialView.supported.formations.length});
      }
      progress("qa05-official-center-matrix-viewport","end",{width:viewport.width,durationMs:Date.now()-viewportStarted,centerTargets:officialHitMatrix.filter(hit=>hit.width===viewport.width).length});
    }
    expect(officialHitMatrix).toHaveLength(528);await page.screenshot({path:`${evidence}/qa05-elenco-oficial-22-matriz-844x390.png`,fullPage:false});
    progress("qa05-official-center-matrix","end",{durationMs:Date.now()-officialMatrixStarted,centerTargets:officialHitMatrix.length,desktop:officialHitMatrix.filter(item=>item.width===1440).length,landscape:officialHitMatrix.filter(item=>item.width===844).length});
    const qa05OfficialMatrix={catalogClub:officialRoster.clubName,sourcePlayerCount:officialRoster.playerCount,renderedPlayers:officialView.players.length,
      centers:officialHitMatrix.length,byViewport:{desktop:officialHitMatrix.filter(item=>item.width===1440).length,landscape:officialHitMatrix.filter(item=>item.width===844).length},allCentersClicked:true};

    await page.setViewportSize({width:1440,height:900});await openEditor(page,restricted);
    // QA-45: the coach recommendation can become stale while this editor remains open.
    progress("qa45","start");const qa45Started=Date.now();
    const staleCoachView=await readTactics(page,restricted) as {recommendation:{starters:Array<{occurrenceId:string|null}>};players:Array<{occurrenceId:string}>};
    const newlyInjured=staleCoachView.recommendation.starters.find(player=>player.occurrenceId)?.occurrenceId;expect(newlyInjured).toBeTruthy();
    await page.getByLabel("Estilo").selectOption("vertical");const dirtyBeforeCoach=await snapshot(page);
    await pool.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4)
      ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=save_world_player_overrides.state_overrides||EXCLUDED.state_overrides`,[accountId,restricted,newlyInjured,JSON.stringify({initialState:{lesionado:true,previsaoRetorno:"2027-02-01"}})]);
    const freshCoachView=await readTactics(page,restricted) as {revision:string;recommendation:{starters:Array<{occurrenceId:string|null}>};players:Array<{occurrenceId:string;availability:{reasons:string[]}}>};
    expect(freshCoachView.players.find(player=>player.occurrenceId===newlyInjured)?.availability.reasons).toContain("injured");
    expect(freshCoachView.recommendation.starters.some(player=>player.occurrenceId===newlyInjured)).toBe(false);
    const coachGetPath=`**/saves/${restricted}/tactics*`;
    await page.route(coachGetPath,async route=>{if(route.request().method()==="GET")await route.abort("failed");else await route.continue();});
    await page.getByRole("button",{name:"Escolha do técnico",exact:true}).click();
    await expect(page.getByRole("alert")).toContainText("Seu rascunho foi preservado");await expect(page.getByRole("button",{name:"Tentar novamente",exact:true})).toBeVisible();
    expect(await snapshot(page)).toEqual(dirtyBeforeCoach);await page.screenshot({path:`${evidence}/qa45-retry-choice-coach-1440x900.png`,fullPage:false});
    await page.unroute(coachGetPath);await page.getByRole("button",{name:"Tentar novamente",exact:true}).click();
    await expect(page.getByRole("button",{name:"Desfazer",exact:true})).toBeVisible();
    const appliedCoach=await snapshot(page),qa45UsesFreshEligibility=appliedCoach.starters.some(player=>player.occurrenceId===newlyInjured);
    expect(qa45UsesFreshEligibility).toBe(false);expect(appliedCoach.style).toBe("vertical");
    await page.getByRole("button",{name:"Desfazer",exact:true}).click();
    const undoneCoach=await snapshot(page);expect(undoneCoach.starters.some(player=>player.occurrenceId===newlyInjured)).toBe(false);
    expect(await page.locator(`.roster-injured .roster-player[data-player-id="${newlyInjured}"]`).count()).toBe(1);
    await pool.query("DELETE FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3",[accountId,restricted,newlyInjured]);
    await page.reload();await openEditor(page,restricted);
    const qa45Reproduction={newlyInjured,availabilityAtClick:"injured",freshRecommendationContainsPlayer:false,
      staleRecommendationApplied:qa45UsesFreshEligibility,draftPreservedOnFailedGet:true,retryReusedCoachAction:true,
      undoRevalidatedNewInjury:true,dirtyDraftStyleRetained:dirtyBeforeCoach.style};
    await page.getByLabel("Buscar por nome ou posição").fill("Tactics Athlete 21");
    const savedInjuryChoice=page.locator(`.roster-select[data-player-id="${tacticPlayer(21)}"]`);await expect(savedInjuryChoice).toBeVisible();await savedInjuryChoice.click();
    const staleSlot=page.locator('.field-player[data-position="ST"]').first();await staleSlot.click();await expect(staleSlot).toHaveAttribute("data-player-id",tacticPlayer(21));
    await saveChoice(page,1,"Plano com atleta saudável","4-3-3","attacking");
    await pool.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4)
      ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=save_world_player_overrides.state_overrides||EXCLUDED.state_overrides`,[accountId,restricted,tacticPlayer(21),JSON.stringify({initialState:{lesionado:true,previsaoRetorno:"2027-01-20"}})]);
    const restrictedChoices=page.locator(".saved-choice-list");await openDetails(restrictedChoices);
    const savedInjuryRow=restrictedChoices.locator("li").filter({hasText:"Plano com atleta saudável"});
    await savedInjuryRow.getByRole("button",{name:"Carregar"}).click();
    const openedSlot=page.locator('.field-player[data-player-id=""]');await expect(openedSlot).toHaveCount(1);await expect(openedSlot.locator(".field-blocked")).toContainText("Tactics Athlete 21");
    await page.screenshot({path:`${evidence}/titular-contundido-vaga-aberta-desktop.png`,fullPage:true});
    const storedInjuryChoice=await readTactics(page,restricted) as {choices:Array<{slotNumber:number;starters:Array<{occurrenceId:string}>}>};
    expect(storedInjuryChoice.choices.find(choice=>choice.slotNumber===1)?.starters.some(player=>player.occurrenceId===tacticPlayer(21))).toBe(true);
    await pool.query("DELETE FROM save_world_player_overrides WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3",[accountId,restricted,tacticPlayer(21)]);
    await savedInjuryRow.getByRole("button",{name:"Carregar"}).click();
    await expect(page.locator(`.field-player[data-player-id="${tacticPlayer(21)}"]`)).toHaveCount(1);
    const states=[
      [tacticPlayer(20),{lesionado:false,suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]}],
      [tacticPlayer(21),{lesionado:true,previsaoRetorno:"2027-01-20",suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]}]
    ] as const;
    for(const [occurrenceId,state] of states)await pool.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4)
      ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=save_world_player_overrides.state_overrides||EXCLUDED.state_overrides`,[accountId,restricted,occurrenceId,JSON.stringify({initialState:state})]);
    await page.getByLabel("Disponibilidade para partida").selectOption("league-match");
    await page.getByLabel("Buscar por nome ou posição").fill("");
    const healthyReplacement=page.locator(`.roster-select[data-player-id="${tacticPlayer(11)}"]`);await expect(healthyReplacement).toBeVisible();await healthyReplacement.click();await page.locator('.field-player[data-player-id=""]').click();
    await expect(page.locator(".roster-available header strong")).toHaveText("Reservas · 9/15");
    const injurySection=page.locator(".roster-injured"),suspendedSection=page.locator(".roster-suspended");
    await expect(injurySection).toBeVisible();await expect(suspendedSection).toBeVisible();
    const order=await page.locator(".tactics-roster > .roster-section").evaluateAll(items=>items.map(item=>item.classList.contains("roster-available")?"available":item.classList.contains("roster-injured")?"injured":item.classList.contains("roster-suspended")?"suspended":"other"));
    expect(order.indexOf("injured")).toBe(order.indexOf("available")+1);
    await expect(injurySection).toContainText("Tactics Athlete 21");await expect(injurySection).toContainText("retorno previsto");await expect(injurySection).toContainText("Brasileirão");
    await expect(suspendedSection).toContainText("Tactics Athlete 20");await expect(suspendedSection).toContainText("Brasileirão");
    expect(await injurySection.locator(`.roster-player[data-player-id="${tacticPlayer(21)}"]`).count()).toBe(1);
    await expect(injurySection.locator(`.roster-player[data-player-id="${tacticPlayer(21)}"] .roster-select`)).toHaveCount(0);
    await expect(suspendedSection.locator(`.roster-player[data-player-id="${tacticPlayer(20)}"] .roster-select`)).toHaveCount(0);
    await page.screenshot({path:`${evidence}/disponiveis-contundidos-suspensos-desktop.png`,fullPage:true});
    await page.getByLabel("Disponibilidade para partida").selectOption("cup-match");
    const cupView=await readTactics(page,restricted,"cup-match") as {context:{match:{matchId:string;competitionName:string;opponentClubName?:string}};players:Array<{occurrenceId:string;availability:{status:string;reasons:string[]}}>;effectiveLineup:{reserves:string[]}};
    expect(cupView.players.find(player=>player.occurrenceId===tacticPlayer(20))?.availability).toMatchObject({status:"eligible",reasons:[]});
    await expect(page.locator(".roster-suspended")).toHaveCount(0);await expect(page.locator(".roster-injured")).toContainText("Tactics Athlete 21");
    expect(cupView.context.match).toMatchObject({matchId:"cup-match",competitionName:"Copa do Brasil"});expect(cupView.context.match.opponentClubName).toBeTruthy();
    const namedContext=page.locator(".tactics-context");await expect(namedContext).toContainText("Copa do Brasil");await expect(namedContext).toContainText(cupView.context.match.opponentClubName!);await expect(namedContext).not.toContainText(/fixture-club|cup-match|cup-2027/);
    await page.getByLabel("Estilo").selectOption("vertical");await page.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(page.getByRole("status")).toHaveText("Escalação salva para esta partida.");
    const matchSaved=await readTactics(page,restricted,"cup-match") as {confirmed:{matchId:string|null}};expect(matchSaved.confirmed.matchId).toBe("cup-match");
    progress("qa45","end",{durationMs:Date.now()-qa45Started,retryAfterFailedGet:true,undoRevalidatedEligibility:true,savedChoiceRevalidated:true,leagueAndCupAvailability:true,apiReadConfirmed:true});
    const browserEvidence={
      fullSave:full,restrictedSave:restricted,modelFormats:[1,2],route:"Central da carreira → Elenco e táticas → Escalação",formations:allFormationDrawings,
      fieldMarkersClicked:["6-3-1","3-6-1"],centerClicks:{fixtureRoster:hitChecks.length,officialTwentyTwo:officialHitMatrix.length},centerClicksByWidth:{desktop:hitChecks.filter(hit=>hit.width===1440).length+officialHitMatrix.filter(hit=>hit.width===1440).length,landscape:hitChecks.filter(hit=>hit.width===844).length+officialHitMatrix.filter(hit=>hit.width===844).length},qa05InputModes:{mouseMatrix:true,touchCenter:true,keyboardCenter:qa05KeyboardActivation},frontThree:["Ponta esquerda","Centroavante","Ponta direita"],coachUsesRecommendedBench:true,coachUndo:true,keyboardFieldAdjustment:true,touchSectorAdjustment:true,roleChangePreservesCoordinates:true,originColors,adaptedPlayerRetainsAttackColor:true,ovrPreview:{player:tacticPlayer(49),origin:70,goalkeeper:8,matchedAfterSwap:true},
      rosterBoundary:{movedPlayer:movedId,movedName,now:"Reserva · 15/15"},firstReservePromotionPreservesOrder:true,clickClickFieldSwap:true,clickClickBankSwap:true,arrowSwapControls:0,savedLineupReopened:true,legacyElevenReopened:true,
      choices:serverChoices.choices.map(choice=>({slotNumber:choice.slotNumber,name:choice.name,formation:choice.formation,posture:choice.posture,starters:choice.starters.length})),
      choiceLoadUndo:true,choiceReplacement:true,choiceReplacementByKeyboard:true,choiceDeletionAndReuse:true,matchContextSave:{matchId:matchSaved.confirmed.matchId,status:"Escalação salva para esta partida."},competitionAndOpponentDisplay:{competition:cupView.context.match.competitionName,opponent:cupView.context.match.opponentClubName},availability:{eligibleReserves:9,injuredBelowAvailable:true,injuredSuspendedShownOnce:true,competitionOnlySuspensionEligibleInCup:true},
      interactionProof:{dragDoesNotSelect:true,unsavedDraftRestoredAfterLeaving:true,swapsUseClicksOnly:true,lostResponseRetry:retryProof,revisionConflictComparison:conflictProof,
        reentryStaleDraft:qa44Reproduction,legacyCoincidentMarkers:qa05LegacyReproduction,officialTwentyTwoMatrix:qa05OfficialMatrix,coachEligibilityRefresh:qa45Reproduction},
      viewports:[[1440,900],[844,390]],errors
    };
    await page.screenshot({path:`${evidence}/competicao-seletor-copa-desktop.png`,fullPage:true});
    const phoneContext=await browser.newContext({baseURL:WEB_BASE_URL,viewport:{width:844,height:390},hasTouch:true,isMobile:true,storageState:await page.context().storageState()});
    await redirectLegacyApiRequests(phoneContext);
    try{
      const phone=await phoneContext.newPage();phone.setDefaultTimeout(15000);await openEditor(phone,restricted);await phone.getByLabel("Disponibilidade para partida").selectOption("league-match");
      await expect(phone.locator(".roster-available header strong")).toHaveText("Reservas · 9/15");await expect(phone.locator(".roster-injured")).toContainText("Tactics Athlete 21");
      expect(await phone.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBe(0);
      await phone.screenshot({path:`${evidence}/disponiveis-contundidos-9-reservas-844x390.png`,fullPage:true});
      await phone.screenshot({path:`${evidence}/disponiveis-contundidos-9-reservas-844x390-viewport.png`});
      await phone.getByLabel("Disponibilidade para partida").selectOption("cup-match");
      const availablePlayer=phone.locator(`.roster-available .roster-player[data-player-id="${tacticPlayer(20)}"] .roster-select`);
      const inField=phone.locator(`.field-player[data-player-id="${tacticPlayer(20)}"]`);
      await expect.poll(async()=>await availablePlayer.count()+await inField.count()).toBeGreaterThan(0);
      expect(await readTactics(phone,restricted,"cup-match").then((data:{players:Array<{occurrenceId:string;availability:{status:string}}>})=>data.players.find(player=>player.occurrenceId===tacticPlayer(20))?.availability.status)).toBe("eligible");
    }finally{await phoneContext.close();}
    await writeFile(`${evidence}/browser.json`,JSON.stringify({...browserEvidence,mobileChoiceReplacement},null,2)+"\n");expect(errors).toEqual([]);
    progress("scenario","end",{durationMs:Date.now()-scenarioStarted,centerTargets:officialHitMatrix.length,errors:errors.length});
  }catch(error){
    console.error(JSON.stringify({url:page.url(),errors,body:(await page.locator("body").innerText()).slice(0,2500)}));
    await page.screenshot({path:"test-results/task0191-failure.png",fullPage:true});throw error;
  }finally{
    await pool.query("DROP TRIGGER IF EXISTS task0191_snapshot_world ON saves");await pool.query("DROP FUNCTION IF EXISTS task0191_snapshot_world()");
  }
}
