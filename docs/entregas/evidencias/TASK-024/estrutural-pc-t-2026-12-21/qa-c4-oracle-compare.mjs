/* global URL, process */
import { readFile, writeFile } from 'node:fs/promises';
const reports = [];
for (const family of ['recorded','settled']) {
  const before = JSON.parse(await readFile(new URL(`./qa-0031-${family}-negative.json`, import.meta.url)));
  const after = JSON.parse(await readFile(new URL(`./qa-c4-${family}-negative.json`, import.meta.url)));
  const negatives = report => new Map(report.checks.filter(c => c.id?.startsWith('negative-'))
    .map(c => [c.id,{passed:c.passed,sqlstate:c.sqlstate}]));
  const oldCases = negatives(before), newCases = negatives(after);
  const cases = [...oldCases].map(([id,old]) => ({id,old,current:newCases.get(id),
    identical:JSON.stringify(old)===JSON.stringify(newCases.get(id))}));
  reports.push({family,oldCount:oldCases.size,newCount:newCases.size,cases,
    passed:oldCases.size===newCases.size && cases.length>0 && cases.every(c=>c.identical)});
}
const result={at:new Date().toISOString(),reports,passed:reports.every(r=>r.passed)};
await writeFile(new URL('./qa-c4-oracle-compare.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
if(!result.passed)process.exitCode=1;
