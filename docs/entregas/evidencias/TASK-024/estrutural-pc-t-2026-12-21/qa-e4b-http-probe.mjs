/* global process */
import pg from 'pg';
import {randomBytes,createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';
import {createBackendComposition} from '../../../../../backend/src/shared/composition.ts';
import {buildServer} from '../../../../../backend/src/presentation/http/server.ts';
import {parseApiConfig} from '../../../../../backend/src/presentation/http/api-config.ts';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw Error('unsafe-target');
const accountId='a719aca8-9fc7-4281-8e6e-74c05a886577',saveId='5eb67bd7-59d3-5b89-b16d-de3454602ea8',clubId='c_00190b8166af917c';
const out={at:new Date().toISOString(),samples:[]};const db=new pg.Client({connectionString:u.toString()});let app,server,tokenHash,vite,browser;
try{
 await db.connect();const id=(await db.query(`SELECT current_database() db,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136'||id.marker!=='futebas:task-004:test')throw Error('identity');out.identity=id;
 const token=randomBytes(32).toString('base64url');tokenHash=createHash('sha256').update(token).digest('hex');
 await db.query(`INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '10 minutes')`,[tokenHash,accountId]);
 app=createBackendComposition('test');const config=parseApiConfig({...process.env,API_HOST:'127.0.0.1',API_PORT:'3000',API_LOG_LEVEL:'silent',AUTH_ALLOWED_ORIGIN:'http://127.0.0.1:5187'});
 server=buildServer(config,app.application,app.authApplication,app.savesApplication,app.catalogApplication,app.worldStateReader,app.tacticsApplication,app.financeApplication,app.worldAdvance);
 const base=await server.listen({host:'127.0.0.1',port:0});
 const sample=async(label)=>{try{const rows=(await db.query(`SELECT pid,state,wait_event_type,wait_event,round(extract(epoch from now()-query_start)::numeric,3) age_s,left(query,1800) query FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND state='active' ORDER BY query_start`)).rows;out.samples.push({label,at:new Date().toISOString(),rows});}catch(e){out.samples.push({label,error:e.message});}};
 const measure=async(label,url)=>{const start=performance.now();const res=await fetch(url,{headers:{Cookie:`futebas_session=${token}`},signal:AbortSignal.timeout(45000)});let body=await res.json().catch(()=>null);out[label]={elapsedMs:performance.now()-start,status:res.status,clubId:body?.finance?.clubId,entryCount:body?.finance?.entries?.length,groupIds:body?.finance?.entries?.map(x=>x.groupObligationId).filter(Boolean),errorCode:body?.error?.code};};
 await measure('health',`${base}/health`);
 const timers=[setTimeout(()=>void sample('5s'),5000),setTimeout(()=>void sample('15s'),15000)];
 try{await measure('overview',`${base}/saves/${saveId}/finance/clubs/${clubId}/overview?period=month&view=full&page=1&pageSize=25`);}finally{for(const t of timers)clearTimeout(t);}
 const groupId=out.overview.groupIds?.[0];
 if(groupId){const pages=[];for(const page of [1,2]){const res=await fetch(`${base}/saves/${saveId}/finance/clubs/${clubId}/obligations/${groupId}/payroll-details?page=${page}&pageSize=10`,{headers:{Cookie:`futebas_session=${token}`}});const body=await res.json();pages.push({status:res.status,total:body.payrollDetails?.total,amountCents:body.payrollDetails?.amountCents,rows:body.payrollDetails?.details?.map(x=>({sourceId:x.sourceId,amountCents:x.amountCents}))});}out.detailPages=pages;}
 vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','frontend','--host','127.0.0.1','--port','5187','--strictPort'],{cwd:process.cwd(),env:{...process.env,VITE_API_BASE_URL:base},stdio:'ignore',windowsHide:true});
 for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:5187')).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:900},locale:'pt-BR'});
 await context.addCookies([{name:'futebas_session',value:token,url:base}]);
 const page=await context.newPage();const navStart=performance.now();
 await page.goto(`http://127.0.0.1:5187/career/${saveId}`);await page.getByRole('link',{name:/Financeiro/}).click();
 await page.getByLabel('Consultar clube da IA').fill('APEA Akrotiriou');await page.getByRole('button',{name:'Buscar clube'}).click();
 await page.getByRole('button',{name:/APEA Akrotiriou/}).last().click();
 out.browser={navigationMs:performance.now()-navStart,url:page.url()};
 try{await page.getByText('Ver salários individuais desta folha').first().waitFor({timeout:15000});out.browser.disclosure=true;}
 catch(e){out.browser.disclosure=false;out.browser.alerts=await page.getByRole('alert').allTextContents();out.browser.status=await page.getByRole('status').allTextContents();}
 await page.screenshot({path:fileURLToPath(new URL('./qa-e4b-ui-official/probe-browser-desktop.png',import.meta.url)),fullPage:true});
 if(out.browser.disclosure){await page.getByText('Ver salários individuais desta folha').first().click();await page.getByText('18 salários').first().waitFor({timeout:5000});out.browser.detail=true;
  out.browser.detailItems=await page.locator('.finance-payroll-details li').count();
  await page.screenshot({path:fileURLToPath(new URL('./qa-e4b-ui-official/probe-browser-desktop-detail.png',import.meta.url)),fullPage:true});
  await page.getByRole('button',{name:'Voltar ao meu clube'}).click();out.browser.controlledReturn=await page.getByText('Consulta do clube da IA. Os pagamentos deste clube são processados pelo calendário.').count()===0;
 }
 await context.close();
 for(const [label,width,height] of [['phone844',844,390],['phone667',667,375]]){
  const mc=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,locale:'pt-BR'});await mc.addCookies([{name:'futebas_session',value:token,url:base}]);
  const mp=await mc.newPage();await mp.goto(`http://127.0.0.1:5187/career/${saveId}`);await mp.getByRole('link',{name:/Financeiro/}).tap();
  await mp.getByLabel('Consultar clube da IA').fill('APEA Akrotiriou');await mp.getByRole('button',{name:'Buscar clube'}).tap();await mp.getByRole('button',{name:/APEA Akrotiriou/}).last().tap();
  await mp.getByText('Ver salários individuais desta folha').first().tap();await mp.getByText('18 salários').first().waitFor({timeout:5000});
  out[label]={disclosure:true,items:await mp.locator('.finance-payroll-details li').count(),horizontalOverflow:await mp.evaluate(()=>document.documentElement.scrollWidth>innerWidth)};
  await mp.screenshot({path:fileURLToPath(new URL(`./qa-e4b-ui-official/probe-browser-${label}.png`,import.meta.url)),fullPage:true});await mc.close();
 }
}catch(e){out.failure={message:e.message.split('Call log:')[0],code:e.code};process.exitCode=1;}
finally{await writeFile(new URL('./qa-e4b-http-probe.json',import.meta.url),JSON.stringify(out,null,2)+'\n');if(browser)await browser.close();if(vite)vite.kill();if(server)await server.close();if(app)await app.close();if(tokenHash)await db.query('DELETE FROM auth_sessions WHERE token_hash=$1',[tokenHash]);await db.end();}
