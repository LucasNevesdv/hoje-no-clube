/** Lost response after paying the ENTIRE category, reload with no debts, then recover same attempt. */
import {strict as assert} from 'node:assert';import {randomUUID} from 'node:crypto';import {readFile,writeFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';import pg from 'pg';import {createBackendComposition} from '../../src/shared/composition.js';
assert.equal(process.env.QA_TASK023_WRITE_AUTH,'isolated-5435');for(const key of ['TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']){const u=new URL(process.env[key]!);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5435');assert.equal(u.pathname,'/gestor_futebol_test');}
const path='docs/entregas/evidencias/TASK-023/revisao-2026-12-16';const proof=JSON.parse(await readFile(`${path}/qa-baseline.json`,'utf8'));
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL}),app=createBackendComposition('test'),browser=await chromium.launch({headless:true});
const report:Record<string,unknown>={};
try{
 await app.verifyRuntimeDatabase();const login='qa023_full_'+randomUUID().replaceAll('-',''),password=randomUUID()+randomUUID();await app.authApplication.createInitialAccount(login,password);
 const accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id as string,clubId='alignment-0-0';
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA full category',catalogVersion:proof.preservedFixture.catalogVersion,clubId,slotNumber:1});
 const ctx={accountId,saveId:created.save.id};for(let n=0;n<100;n++)if(!(await app.worldInitializationWorker.runStep({saveId:ctx.saveId,batchSize:500})).claimed)break;
 await db.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"0"}')`,[accountId,ctx.saveId,clubId]);
 const revision=async()=>BigInt((await app.savesApplication.get(ctx))!.revision);
 for(const[name,amount]of[['Ana','6000'],['Bruno','5000'],['Carlos','1000']]as const)await app.financeApplication.createObligation(ctx,randomUUID(),await revision(),{direction:'payable',clubId,counterpartyType:'person',counterpartyId:null,counterpartyName:name,beneficiaryId:name,beneficiaryName:name,category:'salario_jogadores',sourceType:'qa.task023.browser-full',sourceId:randomUUID(),installmentNumber:1,amountCents:amount,dueDate:'2027-01-01',currency:'BRL'});
 await app.financeApplication.processDue(ctx,randomUUID(),await revision());
 // Real cash-zero overdue classification, then real financing restores exactly the full salary amount.
 const paidBefore=(await db.query("SELECT count(*)::int AS n FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND state='settled'",[accountId,ctx.saveId])).rows[0].n;
 assert.equal(paidBefore,0,'Fixture must be overdue without prior automatic payment');
 await app.financeApplication.recordInfrastructureFinancing(ctx,randomUUID(),await revision(),{clubId,principalCents:'12000',gameDate:'2027-01-01',sourceType:'qa.task023.full-funding',sourceId:randomUUID()});
 const context=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true,locale:'pt-BR'}),page=await context.newPage();page.setDefaultTimeout(12000);
 await page.goto('http://127.0.0.1:5185/');await page.getByLabel('Login',{exact:true}).fill(login);await page.getByLabel('Senha',{exact:true}).fill(password);await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await page.locator('.save-card').filter({hasText:'Independent QA full category'}).getByRole('button',{name:'Continuar jogo',exact:true}).click();await page.locator('[data-panel-id="finances"]').click();
 let lost=false;const keys:string[]=[];await page.route('**/obligations/pay-category',async route=>{keys.push(route.request().headers()['idempotency-key']!);if(!lost){lost=true;await route.fetch();await route.abort('failed');}else await route.continue();});
 await page.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true}).click();await page.getByRole('button',{name:'Confirmar pagamento da categoria',exact:true}).click();await expect(page.getByRole('button',{name:'Tentar a mesma operação',exact:true})).toBeVisible();
 const afterCommit=(await db.query('SELECT count(*)::int AS n FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2',[accountId,ctx.saveId])).rows[0];assert.equal(afterCommit.n,4);
 await page.reload();await expect(page.getByRole('button',{name:'Conferir tentativa anterior',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Conferir tentativa anterior',exact:true}).click();await page.getByRole('button',{name:'Tentar a mesma operação',exact:true}).click();await expect(page.locator('.finance-payment-result')).toContainText('Pagos: 3');await expect(page.locator('.finance-payment-result')).toContainText('Pendentes nesta categoria: 0');
 assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);assert.deepEqual((await db.query('SELECT count(*)::int AS n FROM save_finance_transactions WHERE account_id=$1 AND save_id=$2',[accountId,ctx.saveId])).rows[0],afterCommit);
 assert.equal((await app.financeApplication.reconcile(ctx,clubId))!.balanceCents,'0');await page.screenshot({path:`${path}/qa-browser-full-category-resumed.png`,fullPage:true});
 report.saveId=ctx.saveId;report.transactions=afterCommit.n;report.sameKey=true;report.cashCents='0';report.reloadedWithNoSalaryDebts=true;
 await page.unroute('**/obligations/pay-category');
 const ordinary=await app.savesApplication.create(accountId,randomUUID(),{managerName:'Independent QA normal full keyboard',catalogVersion:proof.preservedFixture.catalogVersion,clubId,slotNumber:2});
 const normal={accountId,saveId:ordinary.save.id};for(let n=0;n<100;n++)if(!(await app.worldInitializationWorker.runStep({saveId:normal.saveId,batchSize:500})).claimed)break;
 await db.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"0"}')`,[accountId,normal.saveId,clubId]);
 const normalRevision=async()=>BigInt((await app.savesApplication.get(normal))!.revision);
 await app.financeApplication.createObligation(normal,randomUUID(),await normalRevision(),{direction:'payable',clubId,counterpartyType:'person',counterpartyId:null,counterpartyName:'Ana',beneficiaryId:'ana',beneficiaryName:'Ana',category:'salario_jogadores',sourceType:'qa.task023.normal-full',sourceId:randomUUID(),installmentNumber:1,amountCents:'6000',dueDate:'2027-01-01',currency:'BRL'});
 await app.financeApplication.processDue(normal,randomUUID(),await normalRevision());
 await app.financeApplication.recordInfrastructureFinancing(normal,randomUUID(),await normalRevision(),{clubId,principalCents:'6000',gameDate:'2027-01-01',sourceType:'qa.task023.normal-fund',sourceId:randomUUID()});
 await page.goto('http://127.0.0.1:5185/saves');await page.locator('.save-card').filter({hasText:'Independent QA normal full keyboard'}).getByRole('button',{name:'Continuar jogo',exact:true}).click();await page.locator('[data-panel-id="finances"]').click();
 const opener=page.getByRole('button',{name:'Pagar Salários dos jogadores',exact:true});await opener.click();
 await expect(page.getByRole('button',{name:'Voltar',exact:true})).toBeFocused();
 await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Confirmar pagamento da categoria',exact:true})).toBeFocused();
 await page.screenshot({path:`${path}/qa-browser-confirmation-focus.png`,fullPage:true});
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).not.toBeVisible();await expect(opener).toBeFocused();
 await page.keyboard.press('Enter');await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Tab');await page.keyboard.press('Enter');
 await expect(page.locator('.finance-payment-result')).toContainText('Pagos: 1');await expect(page.locator('.finance-payment-result')).toContainText('Pendentes nesta categoria: 0');
 await expect(page.getByText('Sem categorias em atraso para pagar.',{exact:true})).toBeVisible();
 assert.equal((await app.financeApplication.reconcile(normal,clubId))!.balanceCents,'0');
 await page.screenshot({path:`${path}/qa-browser-normal-full-keyboard.png`,fullPage:true});report.normalFull={saveId:normal.saveId,paid:1,cashCents:'0',keyboardFocusTabEscapeReturn:true};
 await context.close();
}catch(error){report.failure=error instanceof Error?error.stack:String(error);throw error;}
finally{await writeFile(`${path}/qa-browser-full-category.json`,JSON.stringify(report,null,2));await browser.close();await Promise.all([db.end(),app.close()]);}
