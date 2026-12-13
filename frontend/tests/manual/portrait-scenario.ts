import { expect, type Browser, type Page, type Locator } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { portraitIdentity } from "../../src/features/player-portrait/portrait-identity.js";
import { redirectLegacyApiRequests } from "../e2e/test-urls.js";

export async function loadedPortrait(image: Locator) {
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 320)).toBe(true);
  return image.evaluate((img: HTMLImageElement) => ({src:new URL(img.currentSrc).pathname,id:img.dataset.avatarId,width:img.naturalWidth,height:img.naturalHeight}));
}

export async function portraitScenario(page: Page, browser: Browser, saveId: string) {
  const evidence = "docs/entregas/evidencias/TASK-018.1";
  await mkdir(evidence, {recursive:true});
  const profiles: string[] = [];
  const requests = (request: {url():string}) => { if (/\/world\/players\/[^/?]+/.test(request.url())) profiles.push(request.url()); };
  page.on("request", requests);
  await page.locator('[data-panel-id="squad-tactics"]').focus(); await page.keyboard.press("Enter");
  await expect(page.locator(".squad-row")).toHaveCount(50);
  await expect.poll(() => page.locator(".squad-row .player-portrait").evaluateAll(images => images.every(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth===320))).toBe(true);
  expect(profiles).toEqual([]);
  await expect(page.getByText("Função não informada", {exact:true})).toHaveCount(0);
  await expect(page.locator('[id="player-squad-player-3"]')).toContainText("Condição não informada");
  await page.screenshot({path:`${evidence}/fixture-elenco-completo-desktop.png`});
  const ids = ["fixture-player-homonym-a", "squad-player-2"];
  const initial = [];
  for (const id of ids) {
    const row = page.locator(`[id="player-${id}"]`);
    const portrait = await loadedPortrait(row.locator(".player-portrait"));
    expect(portrait.src).toBe(portraitIdentity(id).avatar);
    initial.push({id,portrait,overall:await row.locator(".squad-overall strong").innerText()});
  }
  await page.getByLabel("Ordenar por").selectOption("overall");
  const overalls = await page.locator(".squad-overall strong").allTextContents();
  expect(overalls.map(Number)).toEqual(overalls.map(Number).sort((a,b) => b-a));
  // OVR shares one actual column, independent of name length.
  const columns = await page.locator(".squad-overall").evaluateAll(items => items.map(item => item.getBoundingClientRect().x));
  expect(new Set(columns).size).toBe(1);
  await page.getByLabel("Buscar jogador").fill("Alex");
  await page.getByLabel("Posição",{exact:true}).selectOption("RB");
  await expect(page.locator(".squad-row")).toHaveCount(2);
  expect(profiles).toEqual([]);
  for (const player of initial) {
    const row = page.locator(`[id="player-${player.id}"]`);
    expect(await loadedPortrait(row.locator(".player-portrait"))).toEqual(player.portrait);
    await row.focus(); await page.keyboard.press("Enter");
    await expect(page.locator(".player-hero h1")).toHaveText("Alex Example");
    expect(await loadedPortrait(page.locator(".player-hero .player-portrait"))).toEqual(player.portrait);
    await expect(page.locator(".player-quality strong")).toHaveText(player.overall);
    await page.getByText("Voltar ao elenco",{exact:false}).click();
    await expect(row).toBeFocused();
    await expect(page.getByLabel("Buscar jogador")).toHaveValue("Alex");
    await expect(page.getByLabel("Posição",{exact:true})).toHaveValue("RB");
    await expect(page.getByLabel("Ordenar por")).toHaveValue("overall");
  }
  await page.reload();
  await expect(page.locator(".squad-row")).toHaveCount(2);
  for(const player of initial) expect(await loadedPortrait(page.locator(`[id="player-${player.id}"] .player-portrait`))).toEqual(player.portrait);
  await page.getByLabel("Buscar jogador").fill(""); await page.getByLabel("Posição",{exact:true}).selectOption("GK");
  const keeper = page.locator(".squad-row");
  await expect(keeper).toContainText("Lesionado · Condição física 64%");
  const keeperPortrait = await loadedPortrait(keeper.locator(".player-portrait"));
  const keeperOverall = await keeper.locator(".squad-overall strong").innerText();
  await page.screenshot({path:`${evidence}/fixture-elenco-desktop.png`});
  await keeper.click();
  expect(await loadedPortrait(page.locator(".player-hero .player-portrait"))).toEqual(keeperPortrait);
  await expect(page.locator(".player-quality strong")).toHaveText(keeperOverall);
  await page.screenshot({path:`${evidence}/fixture-ficha-desktop.png`});
  page.off("request",requests);
  const phoneContext = await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true,storageState:await page.context().storageState()});
  await redirectLegacyApiRequests(phoneContext);
  try {
    const phone = await phoneContext.newPage();
    await phone.goto(`/career/${saveId}`); await expect(phone.locator(".squad-preview")).toContainText("50 profissionais");
    await phone.locator('[data-panel-id="squad-tactics"]').tap();
    await expect(phone.locator(".squad-row")).toHaveCount(50);
    await loadedPortrait(phone.locator(".squad-row .player-portrait").first());
    await phone.screenshot({path:`${evidence}/fixture-elenco-completo-844.png`});
    await phone.getByLabel("Posição",{exact:true}).selectOption("GK");
    for (const [width,height] of [[844,390],[667,375]]) {
      await phone.setViewportSize({width,height});
      const row = phone.locator(".squad-row");
      expect(await loadedPortrait(row.locator(".player-portrait"))).toEqual(keeperPortrait);
      await expect(row.locator(".squad-overall")).toContainText(`OVR ${keeperOverall}`);
      expect(await phone.evaluate(() => document.documentElement.scrollWidth-innerWidth)).toBe(0);
      await phone.screenshot({path:`${evidence}/fixture-elenco-${width}.png`});
      await row.tap();
      expect(await loadedPortrait(phone.locator(".player-hero .player-portrait"))).toEqual(keeperPortrait);
      await expect(phone.locator(".player-quality strong")).toHaveText(keeperOverall);
      await phone.screenshot({path:`${evidence}/fixture-ficha-${width}.png`});
      await phone.getByText("Voltar ao elenco",{exact:false}).tap();
      await expect(phone.getByLabel("Posição",{exact:true})).toHaveValue("GK");
    }
  } finally { await phoneContext.close(); }
  await writeFile(`${evidence}/fixture-browser.json`,JSON.stringify({saveId,total:50,initial,individualProfileRequestsOnList:0,loadedDimensions:[320,320],injured:{portrait:keeperPortrait,overall:keeperOverall,condition:64},viewports:[[1440,900],[844,390],[667,375]],keyboard:true,touch:true,filterSortReturnReload:true},null,2)+"\n");
  await page.goto(`/career/${saveId}`); await expect(page.locator(".squad-preview")).toContainText("50 profissionais");
}
