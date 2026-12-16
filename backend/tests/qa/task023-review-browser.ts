/** Independent Chromium proof through real login, saves, central and finance controls. */
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { chromium, expect, type Locator } from '@playwright/test';
import pg from 'pg';
import { createBackendComposition } from '../../src/shared/composition.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');
for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){
 const url=new URL(process.env[key]!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'5435');assert.equal(url.pathname,'/gestor_futebol_test');
}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';
const baseline=JSON.parse(await readFile(`${path}/qa-baseline.json`,'utf8'));
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL});
const app=createBackendComposition('test');
const browser=await chromium.launch({headless:true});
const report:{viewports:unknown[];errors:string[];failure?:string}={viewports:[],errors:[]};
const touchOnly=process.env.QA_BROWSER_TOUCH_ONLY==='1';
try{
 await app.verifyRuntimeDatabase();
 const login='qa023_browser_'+randomUUID().replaceAll('-',''),password=randomUUID()+randomUUID();
 await app.authApplication.createInitialAccount(login,password);
 const accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id as string;
 const clubId='alignment-0-0';
 for(const [index,viewport] of [{width:1440,height:900},{width:844,height:390},{width:667,height:375}].entries()){
  if(touchOnly&&index===0)continue;
  const activate=async(target:Locator)=>index>0?target.tap():target.click();
  const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA browser '+viewport.width,
   catalogVersion:baseline.preservedFixture.catalogVersion,clubId,slotNumber:index+1});
  const ctx={accountId,saveId:created.save.id};
  for(let n=0;n<100;n++)if(!(await app.worldInitializationWorker.runStep({saveId:ctx.saveId,batchSize:500})).claimed)break;
  await db.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"10000"}')`,[accountId,ctx.saveId,clubId]);
  const revision=async()=>BigInt((await app.savesApplication.get(ctx))!.revision);
  for(const [name,amount]of [['Ana','6000'],['Bruno','5000'],['Carlos','1000']]as const){
   await app.financeApplication.createObligation(ctx,randomUUID(),await revision(),{direction:'payable',clubId,counterpartyType:'person',counterpartyId:null,
    counterpartyName:name,beneficiaryId:name,beneficiaryName:name,category:'salario_jogadores',sourceType:'qa.task023.browser',sourceId:randomUUID(),installmentNumber:1,amountCents:amount,dueDate:'2027-01-01',currency:'BRL'});
  }
  await app.financeApplication.processDue(ctx,randomUUID(),await revision());
  const context=await browser.newContext({viewport,hasTouch:index>0,isMobile:index>0,locale:'pt-BR',timezoneId:'America/Sao_Paulo'});
  const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',error=>report.errors.push(error.message));
  await page.goto('http://127.0.0.1:5185/');await page.getByLabel('Login',{exact:true}).fill(login);await page.getByLabel('Senha',{exact:true}).fill(password);
  await activate(page.getByRole('button',{name:'Entrar',exact:true}));await expect(page.getByRole('heading',{name:'Meus jogos',exact:true})).toBeVisible();
  const card=page.locator('.save-card').filter({hasText:'Independent QA browser '+viewport.width});
  const start=performance.now();await activate(card.getByRole('button',{name:'Continuar jogo',exact:true}));
  await expect(page.locator('[data-panel-id="finances"]')).toBeVisible();const continueMs=performance.now()-start;
  await activate(page.locator('[data-panel-id="finances"]'));await expect(page.getByRole('heading',{name:'Financeiro',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true})).toBeEnabled();
  await activate(page.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true}));await expect(page.getByRole('dialog')).toBeVisible();
  await activate(page.getByRole('button',{name:'Voltar',exact:true}));await expect(page.getByRole('dialog')).not.toBeVisible();
  await activate(page.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true}));
  const keys:string[]=[];let lost=false;
  if(index===0)await page.route('**/obligations/pay-category',async route=>{
   keys.push(route.request().headers()['idempotency-key']!);
   if(!lost){lost=true;await route.fetch();await route.abort('failed');}else await route.continue();
  });
  if(index===1){
   const second=await context.newPage();await second.goto(`http://127.0.0.1:5185/career/${ctx.saveId}/finance`);
   await second.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true}).tap();
   await second.getByRole('button',{name:'Confirmar pagamento da categoria',exact:true}).tap();
   await expect(second.locator('.finance-payment-result')).toContainText('Pago: Ana');
   await second.close();
  }
  await activate(page.getByRole('button',{name:'Confirmar pagamento da categoria',exact:true}));
  if(index===0){
   await expect(page.getByRole('button',{name:'Tentar a mesma operação',exact:true})).toBeVisible();
   await page.screenshot({path:`${path}/qa-browser-response-lost.png`,fullPage:true});
   await page.getByRole('button',{name:'Tentar a mesma operação',exact:true}).click();
   await expect.poll(()=>keys.length).toBe(2);assert.equal(keys[0],keys[1],'Lost response retries must retain idempotency key');
  }
  if(index===1){
   await expect(page.getByRole('alert')).toContainText('O financeiro mudou em outra operação');
   await expect(page.locator('.finance-summary')).toContainText('40,00');
  }else{
   await expect(page.locator('.finance-payment-result')).toContainText('Pago: Ana');
   await expect(page.locator('.finance-payment-result')).toContainText('Primeiro não pago: Bruno');
   await expect(page.locator('.finance-payment-result')).toContainText('40,00');
   await expect(page.locator('.finance-payment-result')).toContainText('Pendente: Carlos');
  }
  const persisted=(await db.query('SELECT beneficiary_name,state FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 ORDER BY beneficiary_name',[accountId,ctx.saveId])).rows;
  assert.deepEqual(persisted.map(row=>[row.beneficiary_name,row.state]),[['Ana','settled'],['Bruno','overdue'],['Carlos','overdue']]);
  assert.equal((await app.financeApplication.reconcile(ctx,clubId))!.balanceCents,'4000');
  await page.screenshot({path:`${path}/${touchOnly?'qa-browser-touch':'qa-browser'}-payment-${viewport.width}.png`,fullPage:true});
  await activate(page.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true}));
  await activate(page.getByRole('button',{name:'Confirmar pagamento da categoria',exact:true}));
  await expect(page.getByRole('heading',{name:'Nenhuma obrigação foi paga',exact:true})).toBeVisible();
  await page.getByLabel('Período',{exact:true}).selectOption('year');
  await page.getByLabel('Movimentos por página').selectOption('1');await expect(page.locator('.finance-ledger article')).toHaveCount(1);
  await expect(page.getByRole('heading',{name:'Composição do período',exact:true})).toBeVisible();
  const counts=async()=>(await db.query(`SELECT (SELECT count(*)::int FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2) AS transactions,
   (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) AS obligations,
   (SELECT count(*)::int FROM events WHERE account_id=$1 AND save_id=$2) AS events,
   (SELECT count(*)::int FROM command_receipts WHERE account_id=$1 AND save_id=$2) AS receipts`,[accountId,ctx.saveId])).rows[0];
  const beforeSimulation=await counts();
  for(const preset of ['Contratação','Obra','Financiamento']){
   await page.getByLabel('Tipo de simulação').selectOption(preset);
   await page.getByLabel(preset==='Financiamento'?'Crédito à vista (R$)':'Pagamento à vista (R$)',{exact:true}).fill('10');
   if(preset==='Contratação')await page.getByLabel('Folha mensal (R$)',{exact:true}).fill('31');
   await activate(page.getByRole('button',{name:'Comparar simulação',exact:true}));
   await expect(page.locator('.finance-impact [role="status"]')).toContainText('Antes / Com a simulação');
   await activate(page.getByRole('button',{name:'Cancelar e limpar',exact:true}));
  }
  assert.deepEqual(await counts(),beforeSimulation);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No horizontal overflow');
  await page.reload();await expect(page.locator('.finance-summary')).toContainText('40,00');
  if(index===0){
   await page.unroute('**/obligations/pay-category');
   // Expire only this disposable account's sessions; browser must log in again and resume its pending attempt.
   await db.query("UPDATE auth_sessions SET created_at=clock_timestamp()-interval '2 days',expires_at=clock_timestamp()-interval '1 day' WHERE account_id=$1 AND revoked_at IS NULL",[accountId]);
   await page.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true}).click();
   await page.getByRole('button',{name:'Confirmar pagamento da categoria',exact:true}).click();
   await expect(page.getByLabel('Login',{exact:true})).toBeVisible();
   await page.getByLabel('Login',{exact:true}).fill(login);await page.getByLabel('Senha',{exact:true}).fill(password);
   await page.getByRole('button',{name:'Entrar',exact:true}).click();
   await page.locator('.save-card').filter({hasText:'Independent QA browser '+viewport.width}).getByRole('button',{name:'Continuar jogo',exact:true}).click();
   await page.locator('[data-panel-id="finances"]').click();
   await page.getByRole('button',{name:'Conferir tentativa anterior',exact:true}).click();
   await page.getByRole('button',{name:'Tentar a mesma operação',exact:true}).click();
   await expect(page.getByRole('heading',{name:'Nenhuma obrigação foi paga',exact:true})).toBeVisible();
   await page.screenshot({path:`${path}/qa-browser-session-resumed.png`,fullPage:true});
   const other=await app.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA browser switch',
    catalogVersion:baseline.preservedFixture.catalogVersion,clubId,slotNumber:5});
   for(let n=0;n<100;n++)if(!(await app.worldInitializationWorker.runStep({saveId:other.save.id,batchSize:500})).claimed)break;
   await db.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"90000"}')`,[accountId,other.save.id,clubId]);
   let release!:()=>void,fetched=false,heldRequests=0;const gate=new Promise<void>(resolve=>{release=resolve;});
   await page.route('**/obligations/pay-category',async route=>{
    heldRequests++;const response=await route.fetch();fetched=true;await gate;await route.fulfill({response}).catch(()=>{});
   });
   await page.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true}).click();
   await page.getByRole('button',{name:'Confirmar pagamento da categoria',exact:true}).click();
   await expect.poll(()=>fetched).toBe(true);
   const busyButton=page.getByRole('button',{name:/Conferindo pagamento/});await expect(busyButton).toBeDisabled();
   const box=await busyButton.boundingBox();assert(box);await page.mouse.click(box.x+box.width/2,box.y+box.height/2,{clickCount:2,delay:0});
   assert.equal(heldRequests,1,'Physical double click on the disabled pending button must not submit again');
   await page.goto('http://127.0.0.1:5185/saves');
   await page.locator('.save-card').filter({hasText:'Independent QA browser switch'}).getByRole('button',{name:'Continuar jogo',exact:true}).click();
   await page.locator('[data-panel-id="finances"]').click();await expect(page.locator('.finance-summary')).toContainText('900,00');
   release();await page.unroute('**/obligations/pay-category');
   await expect(page.locator('.finance-summary')).toContainText('900,00');await expect(page.locator('.finance-payment-result')).toHaveCount(0);
   await expect(page.getByText('Sem categorias em atraso para pagar.',{exact:true})).toBeVisible();
   assert.equal((await app.financeApplication.reconcile({accountId,saveId:other.save.id},clubId))!.balanceCents,'90000');
   await page.screenshot({path:`${path}/qa-browser-save-switch.png`,fullPage:true});
   await page.goto('http://127.0.0.1:5185/saves');
   await page.locator('.save-card').filter({hasText:'Independent QA browser '+viewport.width}).getByRole('button',{name:'Continuar jogo',exact:true}).click();
   await page.locator('[data-panel-id="finances"]').click();
   await page.getByRole('button',{name:'Conferir tentativa anterior',exact:true}).click();
   await page.getByRole('button',{name:'Tentar a mesma operação',exact:true}).click();
   await expect(page.getByRole('heading',{name:'Nenhuma obrigação foi paga',exact:true})).toBeVisible();
  }
  await activate(page.getByRole('link',{name:'Voltar à central'}));await expect(page.locator('[data-panel-id="finances"]')).toContainText('40,00');
  report.viewports.push({viewport,hasTouch:index>0,isMobile:index>0,saveId:ctx.saveId,continueMs,persisted,lostResponse:index===0,
   replayKeysEqual:index===0?keys[0]===keys[1]:null,staleTwoTabs:index===1,expiredSessionResumed:index===0,lateResponseSaveSwitch:index===0,busyPhysicalDoubleClickBlocked:index===0,tapActions:index>0,simulationImmutableCounts:beforeSimulation});
  await context.close();
 }
 assert.deepEqual(report.errors,[]);
}catch(error){report.failure=error instanceof Error?error.stack:String(error);throw error;}
finally{await writeFile(`${path}/${touchOnly?'qa-browser-touch-only':'qa-browser'}.json`,JSON.stringify(report,null,2));await browser.close();await Promise.all([app.close(),db.end()]);}
