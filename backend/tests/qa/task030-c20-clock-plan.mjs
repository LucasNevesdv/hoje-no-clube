import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';

// Generates only a private QA manifest and a disposable test overlay. R4 defaults remain byte-identical.
const [profilePath, requestedLoad, kind, samplesCsv, manifestPath, specPath, proofPath] = process.argv.slice(2);
assert(profilePath?.endsWith('.private.json') && manifestPath?.endsWith('.private.json'));
for(const path of [profilePath,manifestPath])assert(resolve(path).replaceAll('\\','/').toLowerCase().startsWith('c:/w/t030-runs/'),'Credentials must remain outside Git');
assert(['native', '500', '1663'].includes(requestedLoad)); assert(['ordinary', 'finance', 'rollover'].includes(kind));
assert(specPath?.endsWith('task030-c20-clock.local.spec.ts') && proofPath && !existsSync('.env'));
for (const path of [manifestPath, specPath, proofPath]) assert(!existsSync(path), `New output required: ${path}`);
assert(resolve(specPath).startsWith(resolve('frontend/tests/e2e') + (process.platform === 'win32' ? '\\' : '/')));
const profile = JSON.parse(readFileSync(profilePath, 'utf8'));
assert.equal(profile.port, '55478'); assert.equal(profile.systemId, '7725132425213907052');
const samples = samplesCsv.split(',').map(Number); assert(new Set(samples).size === samples.length);
const selected = samples.map(sample => {
  const candidates = profile.cases.filter(item => item.sample === sample); assert.equal(candidates.length, 1);
  const scope = candidates[0];
  const privateCase = profile.privateCases.find(item => item.sample === sample && item.targetDate === scope.targetDate); assert(privateCase);
  const finance = privateCase.roles.find(role => role.role === 'finance'); assert(finance);
  assert.equal(finance.scope.saveId, scope.finance.saveId); assert.equal(finance.scope.accountId, scope.finance.accountId);
  return { scope, finance };
});
assert(selected.length >= 1 && selected.length <= 10);
const date = selected[0].scope.targetDate; for (const item of selected) assert.equal(item.scope.targetDate, date);
const start = new Date(Date.parse(date+'T12:00:00Z')-86400000).toISOString().slice(0,10);
const scenario = { kind, date, maxMs: kind === 'finance' ? 5000 : 1500, ...(requestedLoad === 'native' ? { nativeGames: 10 } : { stress: Number(requestedLoad) }) };
const manifest = { catalogVersion: profile.catalog, start, cases: selected.map(({scope,finance},index) => ({ trial: index+1, login: finance.login,
  password: finance.password, saveId: scope.finance.saveId, projectionSeedIndex: scope.sample })), scenarios: [scenario] };
const sourcePath='frontend/tests/manual/task029-clock-reference.spec.ts'; const source=readFileSync(sourcePath,'utf8');
assert(source.includes('["55450", "futebas_t029r3qa55450", ...selection]'));
assert(source.includes('["official-clock", probe.manifest, String(trial)]'));
const content=source.replace('["55450", "futebas_t029r3qa55450", ...selection]','["55478", "futebas_t030qa55478", ...selection]')
  .replace('["official-clock", probe.manifest, String(trial)]','["task030-clock", probe.manifest, String(trial)]')
  .replace('const ready = receive<unknown>("ready")','let auditDone: Promise<unknown> | undefined;\n  let currentResult: ProjectionResult | undefined;\n  const ready = receive<unknown>("ready")')
  .replace('const result = receive<ProjectionResult>("done");','const result = receive<ProjectionResult>("done");\n      auditDone = receive<{audit:unknown}>("audited").then(message => { if(currentResult) Object.assign(currentResult,{audit:message.audit}); return message.audit; });\n      void auditDone.catch(() => undefined);')
  .replace('return result;','currentResult = await result; return currentResult;')
  .replace('async release() {','async release() {\n      await auditDone;')
  .replace('async close() {','async close() {\n      await auditDone;')
  .replace('TASK-029 · referência real do avanço normal','TASK-030 · C20 projeção QA de saúde e disciplina');
writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
writeFileSync(specPath,content,{flag:'wx'});
const proof={kind:'private C20 clock plan; no execution',scenario,samples,sourceTemplate:sourcePath,
  templateSha256:createHash('sha256').update(source).digest('hex'),overlaySha256:createHash('sha256').update(content).digest('hex'),
  projection:'three real QA careers; immutable source, financial API career, separate effect target; not official TASK032 atomicity',
  envRequired:['FUTEBAS_QA_TASK030_PROFILE='+profilePath,'FUTEBAS_TASK029_CLOCK_MANIFEST='+manifestPath,'FUTEBAS_TASK029_CLOCK_OUTPUT=<new JSON>',
    'FUTEBAS_QA_COMPILED_PROJECTION=1',
    ...(requestedLoad==='native'?['FUTEBAS_TASK029_PROBE_MANIFEST='+profilePath]:[])],
  limits:'gross click includes read/build/applyMany/COMMIT/reread; known measurement overhead is reported, not silently subtracted',
  compilePreparation:{command:'npx tsc -p backend/tsconfig.qa-match-clock.json',beforeAnyClick:true,includedInClocks:false,
    runtime:'compiled-node; same opt-in flag and entry as the R4 clock reference',optionalSmokeReceipt:'TASK030_C20_COMPILE_PROOF=<compile receipt JSON>'},
  warmPolicy:'synthetic runner first case is cold and later cases share workers; native runner starts on first click and warms before later cases. No sample is relabeled or discarded.'};
writeFileSync(proofPath,JSON.stringify(proof,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({scenario,samples,templateUnchanged:true}));
