import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import { writeFileSync } from 'node:fs';
import { assertTask030BrowserTarget } from './task030-browser-fixture.ts';
const env = (port='55477') => Object.fromEntries([['TASK030_QA_PORT',port],['TASK030_QA_CLUSTER_ID','7725105350507342928'],
  ...['DATABASE_ADMIN_URL','DATABASE_URL','MIGRATOR_DATABASE_URL','TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL'].map(key=>[key,`postgresql://${key==='DATABASE_ADMIN_URL'?'postgres':key.includes('MIGRATOR')?'futebas_migrator':'futebas_app'}:dummy@127.0.0.1:${port}/${key==='DATABASE_ADMIN_URL'?'postgres':'gestor_futebol_test'}`])]);
const devPair = e => ({...e,DATABASE_URL:e.DATABASE_URL.replace('/gestor_futebol_test','/gestor_futebol_dev'),MIGRATOR_DATABASE_URL:e.MIGRATOR_DATABASE_URL.replace('/gestor_futebol_test','/gestor_futebol_dev')});
const ci = () => ({...devPair(env('5432')),GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',TASK030_EPHEMERAL_GITHUB_QA:'1',GITHUB_REPOSITORY:'lucasnevesdv/hoje-no-clube'});
const rows=[];
function check(id,run){try{run();rows.push({id,status:'passed'});}catch(error){rows.push({id,status:'failed',message:error.message});}}
check('isolated-Windows-explicit',()=>assert.equal(assertTask030BrowserTarget(env(),'win32').port,'55477'));
check('isolated-Linux-explicit',()=>assert.equal(assertTask030BrowserTarget(env('55480'),'linux').port,'55480'));
check('ephemeral-hosted-Linux-explicit',()=>assert.equal(assertTask030BrowserTarget(ci(),'linux').ephemeralGitHub,true));
check('local-dev-test-pair',()=>assert.equal(assertTask030BrowserTarget(devPair(env('55480')),'win32').port,'55480'));
check('ephemeral-test-test-alias',()=>assert.equal(assertTask030BrowserTarget({...ci(),...env('5432')},'linux').ephemeralGitHub,true));
check('Windows5432-rejected-even-with-CI-flags',()=>assert.throws(()=>assertTask030BrowserTarget(ci(),'win32')));
for(const key of ['GITHUB_ACTIONS','RUNNER_ENVIRONMENT','TASK030_EPHEMERAL_GITHUB_QA','TASK030_QA_CLUSTER_ID','GITHUB_REPOSITORY'])check(`CI-missing-${key}-rejected`,()=>{const e=ci();delete e[key];assert.throws(()=>assertTask030BrowserTarget(e,'linux'));});
check('self-hosted5432-rejected',()=>assert.throws(()=>assertTask030BrowserTarget({...ci(),RUNNER_ENVIRONMENT:'self-hosted'},'linux')));
check('wrong-CI-repository-rejected',()=>assert.throws(()=>assertTask030BrowserTarget({...ci(),GITHUB_REPOSITORY:'other/repo'},'linux')));
for(const port of ['5432','5433','55474','55500',''])check(`local-port-${port||'empty'}-rejected`,()=>assert.throws(()=>assertTask030BrowserTarget(env(port),'win32')));
for(const key of ['DATABASE_ADMIN_URL','DATABASE_URL','MIGRATOR_DATABASE_URL','TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL']) {
  check(`divergent-${key}-rejected`,()=>assert.throws(()=>assertTask030BrowserTarget({...env(),[key]:'postgresql://qa:dummy@127.0.0.1:5432/gestor_futebol_test'},'win32')));
  check(`missing-${key}-rejected`,()=>{const e=env();delete e[key];assert.throws(()=>assertTask030BrowserTarget(e,'win32'));});
}
check('missing-systemid-rejected',()=>{const e=env();delete e.TASK030_QA_CLUSTER_ID;assert.throws(()=>assertTask030BrowserTarget(e,'win32'));});
check('invalid-systemid-rejected',()=>assert.throws(()=>assertTask030BrowserTarget({...env(),TASK030_QA_CLUSTER_ID:'not-system-id'},'win32')));
check('localhost-host-rejected',()=>assert.throws(()=>assertTask030BrowserTarget({...env(),DATABASE_URL:'postgresql://qa:dummy@localhost:55477/gestor_futebol_test'},'win32')));
check('unknown-database-rejected',()=>assert.throws(()=>assertTask030BrowserTarget({...env(),DATABASE_URL:'postgresql://futebas_app:dummy@127.0.0.1:55477/other_database'},'win32')));
check('mixed-local-aliases-rejected',()=>assert.throws(()=>assertTask030BrowserTarget({...devPair(env()),MIGRATOR_DATABASE_URL:env().MIGRATOR_DATABASE_URL},'win32')));
check('TEST-alias-dev-rejected',()=>assert.throws(()=>assertTask030BrowserTarget({...devPair(env()),TEST_DATABASE_URL:devPair(env()).DATABASE_URL},'win32')));
check('wrong-runtime-role-rejected',()=>assert.throws(()=>assertTask030BrowserTarget({...env(),TEST_DATABASE_URL:env().TEST_DATABASE_URL.replace('futebas_app','postgres')},'win32')));
const report={scope:'pure target guard; no PostgreSQL connection or write',counts:{passed:rows.filter(r=>r.status==='passed').length,failed:rows.filter(r=>r.status==='failed').length,skipped:0},rows};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report));if(report.counts.failed)process.exitCode=1;
