/* global console */
import { readFile, writeFile } from 'node:fs/promises';
import { readdir } from 'node:fs/promises';
const dir='docs/entregas/evidencias/TASK-024/correcao-pc2-2026-12-19/qa';
for (const name of await readdir(dir)) {
 if (!name.startsWith('snapshot-http-worker') || !name.endsWith('.json') || name.includes('unsanitized.local')) continue;
 const p=`${dir}/${name}`; const data=JSON.parse(await readFile(p,'utf8'));
 function clean(x) {
  if (Array.isArray(x)) return x.map(v=>clean(v));
  if (x && typeof x==='object') { const o={}; for (const [key,val] of Object.entries(x)) { if (/cookie|authorization|session.?token|password/i.test(key)) { o.cookieIssued=true; continue; } if (/accountId|saveId|sourceId|controlId/i.test(key)) { o[key==='accountId'?'account':'id']=typeof val==='string'?'[qa-id]':val; continue; } o[key]=clean(val); } return o; }
  if (typeof x==='string') return x.replace(/futebas_session=[^;\s]+/g,'futebas_session=[redacted]').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi,'[qa-id]');
  return x;
 }
 await writeFile(p,JSON.stringify(clean(data),null,2)+'\n');
}
console.info('Sanitized snapshot HTTP QA JSON artifacts; credential values were not emitted.');
