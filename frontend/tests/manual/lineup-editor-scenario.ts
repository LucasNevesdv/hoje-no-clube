import {expect,type Page,type Browser,type Locator} from "@playwright/test";
import type {Pool} from "pg";
import {mkdir,writeFile} from "node:fs/promises";
import {alignmentDefinition} from "../../../backend/tests/fixtures/catalog/alignment-definition.js";
import {prepareTacticsFixture,tacticsClub,tacticPlayer} from "../../../backend/tests/fixtures/catalog/tactics-fixture.js";
import { WEB_BASE_URL, redirectLegacyApiRequests } from "../e2e/test-urls.js";

const evidence="docs/entregas/evidencias/TASK-019.1";
async function activate(page:Page,button:Locator){if(await page.evaluate(()=>navigator.maxTouchPoints>0))await button.tap();else await button.click();}
async function openDetails(details:Locator){if(!await details.evaluate(item=>(item as HTMLDetailsElement).open))await details.locator("summary").click();}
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
  await expect(page.getByRole("status")).toContainText("guardada",{timeout:15000});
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
  const keep=Array.from({length:22},(_,index)=>tacticPlayer(index));
  await pool.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
    SELECT $1,$2,id,true,NULL FROM catalog_players WHERE source_sha256=$3 AND NOT(id=ANY($4::text[]))
    ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET club_override_present=true,club_id=NULL`,[accountId,saveId,hash,keep]);
  const states=[
    [tacticPlayer(20),{lesionado:false,suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]}],
    [tacticPlayer(21),{lesionado:true,previsaoRetorno:"2027-01-20",suspensions:[{competitionId:"league",editionId:"league-2027",remainingMatches:1,effectiveFrom:"2027-01-01"}]}]
  ] as const;
  for(const [occurrenceId,state] of states)await pool.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,state_overrides) VALUES($1,$2,$3,$4)
    ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state_overrides=save_world_player_overrides.state_overrides||EXCLUDED.state_overrides`,[accountId,saveId,occurrenceId,JSON.stringify({initialState:state})]);
  await prepareMatches(pool,accountId,saveId);
}

export async function lineupEditorScenario(page:Page,browser:Browser,pool:Pool,accountId:string){
  page.setDefaultTimeout(15000);expect((await pool.query("SELECT current_database() AS db")).rows[0].db).toBe("gestor_futebol_test");
  const hash=await prepareTacticsFixture(pool),errors:string[]=[];page.on("pageerror",error=>errors.push(error.message));await mkdir(evidence,{recursive:true});
  await pool.query(`CREATE OR REPLACE FUNCTION task0191_snapshot_world() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.manager_name='TASK019.1 snapshot' THEN NEW.world_model=1; END IF; RETURN NEW; END $$`);
  await pool.query("CREATE TRIGGER task0191_snapshot_world BEFORE INSERT ON saves FOR EACH ROW EXECUTE FUNCTION task0191_snapshot_world()");
  try{
    const full=await createSave(page,hash,1,"TASK019.1 snapshot"),restricted=await createSave(page,hash,2,"TASK019.1 prepared");
    await waitReady(pool,full,accountId);await waitReady(pool,restricted,accountId);
    expect((await pool.query("SELECT world_model FROM saves WHERE id=$1 AND account_id=$2",[full,accountId])).rows[0].world_model).toBe(1);
    expect((await pool.query("SELECT world_model FROM saves WHERE id=$1 AND account_id=$2",[restricted,accountId])).rows[0].world_model).toBe(2);
    await prepareTwentyTwo(pool,accountId,restricted,hash);

    await page.setViewportSize({width:1440,height:900});await openEditor(page,full);
    const initial=await readTactics(page,full) as {supported:{formations:Array<{id:string}>};players:Array<{occurrenceId:string;adaptation:Array<{position:string;projectedOverall:number;generalOverall:number}>}>;effectiveLineup:{starters:Array<{occurrenceId:string|null}>};choices:unknown[]};
    expect(initial.supported.formations).toHaveLength(24);expect(initial.players).toHaveLength(50);expect(initial.effectiveLineup.starters.filter(player=>player.occurrenceId)).toHaveLength(11);
    expect(await page.getByLabel("Formação",{exact:true}).locator("option").count()).toBe(24);
    const originColors=await page.locator(".field-player .position-origin").evaluateAll(elements=>Array.from(new Set(elements.flatMap(item=>Array.from(item.classList).filter(name=>name.startsWith("position-origin--"))))));
    expect(originColors).toEqual(expect.arrayContaining(["position-origin--goalkeeper","position-origin--defence","position-origin--midfield","position-origin--attack"]));
    const allFormationDrawings:string[]=[];
    for(const formation of initial.supported.formations){
      await page.getByLabel("Formação",{exact:true}).selectOption(formation.id);await expect(page.locator(".field-player")).toHaveCount(11);
      const positions=await page.locator(".field-player").evaluateAll(elements=>elements.map(item=>item.getAttribute("data-position")));
      expect(positions.filter(position=>position==="GK")).toHaveLength(1);allFormationDrawings.push(formation.id);
      if(formation.id==="6-3-1"||formation.id==="3-6-1"){
        for(const item of await page.locator(".field-player").all()){
          await item.click();await expect(item).toHaveAttribute("aria-pressed","true");await item.click();
        }
        await page.mouse.move(0,0);const file=`${evidence}/formacao-${formation.id}-desktop.png`;await page.screenshot({path:file,fullPage:true});
      }
    }
    await page.getByLabel("Formação",{exact:true}).selectOption("4-3-3");
    const frontline=await page.locator(".field-role").allTextContents();expect(frontline).toContain("Ponta esquerda");expect(frontline).toContain("Centroavante");expect(frontline).toContain("Ponta direita");
    for(const position of ["LW","ST","RW"]){const marker=page.locator(`.field-player[data-position="${position}"]`);await marker.click();await expect(marker).toHaveAttribute("aria-pressed","true");await marker.click();}
    const beforeCoach=await snapshot(page);await page.getByRole("button",{name:"Escolha do técnico",exact:true}).click();await expect(page.getByRole("button",{name:"Desfazer",exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Desfazer",exact:true}).click();await expect.poll(()=>snapshot(page)).toEqual(beforeCoach);

    await page.getByLabel("Buscar por nome ou posição").fill("Alex Homonym");
    const forward=page.locator(`.roster-select[data-player-id="${tacticPlayer(49)}"]`);await expect(forward).toBeVisible();await forward.click();
    const keeper=page.locator('.field-player[data-position="GK"]');await expect(keeper.locator(".field-preview")).toContainText("Como Goleiro: OVR 8");
    await page.screenshot({path:`${evidence}/previa-ovr-goleiro-desktop.png`,fullPage:false});await keeper.click();
    await expect(keeper).toHaveAttribute("data-player-id",tacticPlayer(49));await expect(keeper).toHaveAttribute("data-projected-overall","8");
    await expect(keeper.locator(".position-origin")).toHaveClass(/position-origin--attack/);
    expect(await keeper.locator(".field-rating").innerText()).toContain("OVR 70");expect(await keeper.getAttribute("aria-label")).toContain("Como Goleiro: OVR 8");
    const keyboardTarget=page.locator('.field-player[data-position="CB"]').first(),keyboardX=Number(await keyboardTarget.getAttribute("data-x"));
    await keyboardTarget.focus();await keyboardTarget.press("ArrowLeft");await expect.poll(async()=>Number(await keyboardTarget.getAttribute("data-x"))).toBeCloseTo(keyboardX-0.025,3);
    await keyboardTarget.press("ArrowRight");await expect.poll(async()=>Number(await keyboardTarget.getAttribute("data-x"))).toBeCloseTo(keyboardX,3);
    await page.getByLabel("Buscar por nome ou posição").fill("");
    const outOfRelation=page.locator(".roster-available .roster-player").filter({hasText:"Fora da relação"}).first();await expect(outOfRelation).toBeVisible();
    const movedId=await outOfRelation.getAttribute("data-player-id"),movedName=(await outOfRelation.locator(".roster-copy > strong").innerText()).trim();
    await page.getByRole("button",{name:`Subir ${movedName} na ordem`}).click();
    await expect(page.locator(`.roster-available .roster-player[data-player-id="${movedId}"] .roster-status`)).toHaveText("Reserva · 15/15");
    await page.screenshot({path:`${evidence}/disponiveis-fronteira-15-16-desktop.png`,fullPage:true});
    const dragSource=page.locator(".roster-available .roster-player").first(),dragId=await dragSource.getAttribute("data-player-id"),dragTarget=page.locator('.field-player[data-position="CB"]').first();
    await dragSource.dragTo(dragTarget);await expect(dragTarget).toHaveAttribute("data-player-id",dragId!);
    const moved=await snapshot(page);await page.getByRole("button",{name:"Salvar escalação",exact:true}).click();await expect(page.getByRole("status")).toContainText("Escalação salva");
    const saved=await readTactics(page,full) as {confirmed:{lineup:{formation:string;starters:Array<{occurrenceId:string;position:string;x:number;y:number}>;reserves:string[];rosterOrder:string[]};revision:string}};
    expect(saved.confirmed.lineup.formation).toBe(moved.formation);expect(saved.confirmed.lineup.starters).toHaveLength(11);expect(saved.confirmed.lineup.reserves).toHaveLength(15);
    await page.reload();await openEditor(page,full);expect((await snapshot(page)).starters.map(player=>player.occurrenceId)).toEqual(moved.starters.map(player=>player.occurrenceId));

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
    await choices.locator("li").filter({hasText:"Jogo fora"}).getByRole("button",{name:"Substituir"}).click();
    const choiceEditor=page.locator(".saved-choice-editor");await openDetails(choiceEditor);
    await page.getByLabel("Nome (opcional)").fill("Jogo fora revisto");await page.getByLabel("Confirme a substituição de Jogo fora").fill("Jogo fora");
    await page.getByRole("button",{name:"Salvar escolha técnica",exact:true}).click();await expect(page.getByRole("status")).toContainText("guardada");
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
      await phone.locator(".saved-choice-list summary").tap();await expect(phone.locator(".saved-choice-list li")).toHaveCount(3);
      await phone.screenshot({path:`${evidence}/escolhas-tecnicas-844x390.png`,fullPage:true});
      await phone.locator(".saved-choice-list li").filter({hasText:"Jogo fora revisto"}).getByRole("button",{name:"Carregar"}).tap();
      await expect(phone.getByLabel("Formação",{exact:true})).toHaveValue("5-4-1");
      const phoneCandidate=phone.locator(".roster-available .roster-select").first();await phoneCandidate.tap();
      await expect(phone.locator(".field-preview").first()).toContainText("Como");
      await phone.locator('.field-player[data-position="CM"]').first().tap();
      await expect(phone.getByRole("button",{name:"Salvar escalação",exact:true})).toBeEnabled();
      await phone.getByRole("button",{name:"Salvar escalação",exact:true}).tap();await expect(phone.getByRole("status")).toContainText("Escalação salva");
      await phone.locator(".tactics-field").scrollIntoViewIfNeeded();await phone.screenshot({path:`${evidence}/editor-elenco-844x390.png`,fullPage:true});await phone.screenshot({path:`${evidence}/editor-elenco-844x390-viewport.png`});
      expect(await phone.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBe(0);
    }finally{await desktopContext.close();}

    await page.setViewportSize({width:1440,height:900});await openEditor(page,restricted);await page.getByLabel("Disponibilidade para partida").selectOption("league-match");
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
    const cupView=await readTactics(page,restricted,"cup-match") as {players:Array<{occurrenceId:string;availability:{status:string;reasons:string[]}}>;effectiveLineup:{reserves:string[]}};
    expect(cupView.players.find(player=>player.occurrenceId===tacticPlayer(20))?.availability).toMatchObject({status:"eligible",reasons:[]});
    await expect(page.locator(".roster-suspended")).toHaveCount(0);await expect(page.locator(".roster-injured")).toContainText("Tactics Athlete 21");
    const browserEvidence={
      fullSave:full,restrictedSave:restricted,modelFormats:[1,2],route:"Central da carreira → Elenco e táticas → Escalação",formations:allFormationDrawings,
      fieldMarkersClicked:["6-3-1","3-6-1"],frontThree:["Ponta esquerda","Centroavante","Ponta direita"],coachUndo:true,keyboardFieldAdjustment:true,originColors,adaptedPlayerRetainsAttackColor:true,ovrPreview:{player:tacticPlayer(49),origin:70,goalkeeper:8,matchedAfterSwap:true},
      rosterBoundary:{movedPlayer:movedId,movedName,now:"Reserva · 15/15"},mouseDrag:true,savedLineupReopened:true,
      choices:serverChoices.choices.map(choice=>({slotNumber:choice.slotNumber,name:choice.name,formation:choice.formation,posture:choice.posture,starters:choice.starters.length})),
      choiceLoadUndo:true,choiceReplacement:true,choiceDeletionAndReuse:true,availability:{eligibleReserves:9,injuredBelowAvailable:true,injuredSuspendedShownOnce:true,competitionOnlySuspensionEligibleInCup:true},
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
    await writeFile(`${evidence}/browser.json`,JSON.stringify(browserEvidence,null,2)+"\n");expect(errors).toEqual([]);
  }catch(error){
    console.error(JSON.stringify({url:page.url(),errors,body:(await page.locator("body").innerText()).slice(0,2500)}));
    await page.screenshot({path:"test-results/task0191-failure.png",fullPage:true});throw error;
  }finally{
    await pool.query("DROP TRIGGER IF EXISTS task0191_snapshot_world ON saves");await pool.query("DROP FUNCTION IF EXISTS task0191_snapshot_world()");
  }
}
