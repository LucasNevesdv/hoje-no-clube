/* global process, console */
import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {URL} from 'node:url';
const url=new URL(process.env.DATABASE_ADMIN_URL);
if(url.hostname!=='127.0.0.1'||url.port!=='5433'||url.pathname!=='/postgres')throw Error('QA wrapper missing');
url.port='5432';
const env={...process.env,DATABASE_ADMIN_URL:url.toString(),WORLD_TIME_EXPECTED_PORT:'5433',WORLD_TIME_EXPECTED_CLUSTER:'7719575185206327136',WORLD_TIME_CALENDAR_TYPE:'annual'};
const result=spawnSync(process.execPath,['node_modules/vitest/vitest.mjs','run','--config','vitest.official.config.ts'],{env,encoding:'utf8',timeout:30000,maxBuffer:1000000});
const combined=`${result.stdout??''}\n${result.stderr??''}`;
const expected=combined.includes('QA statistics URL does not match the verified migrator target');
const report={at:new Date().toISOString(),case:'admin URL port divergence before test body',childExit:result.status,expectedGuard:expected,timeout:Boolean(result.error),noSqlOrSecretsIncluded:true};
writeFileSync(new URL('./negative-admin-url.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
if(result.status===0||!expected||result.error)process.exitCode=1;
