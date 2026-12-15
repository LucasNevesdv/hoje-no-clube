import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';

const source = process.argv[2];
const experiment = process.argv[3];
const bytes = readFileSync(source);
const raw = bytes.includes(0) ? bytes.toString('utf16le') : bytes.toString('utf8');
const objects = [...raw.matchAll(/FUTEBAS_POOL_DIAG (\{[^}]+\})/g)];
const events = [];
const invalid = [];
for (const [index, match] of objects.entries()) {
  try {
    events.push({experiment, ...JSON.parse(match[1].replaceAll(/\r?\n/g, ''))});
  } catch {
    invalid.push(index);
  }
}
const path = 'docs/entregas/evidencias/TASK-021/diagnostico-pool-pc1/pool-b2.ndjson';
writeFileSync(path, `${events.map(event => JSON.stringify(event)).join('\n')}\n`, {flag: 'a'});
const grouped = Object.groupBy(events, event => event.event);
const requests = events.filter(event => event.event === 'http_requested' && event.requestId);
const completed = events.filter(event => event.event === 'http_completed' && event.requestId);
const uow = events.filter(event => event.event === 'checkout_acquired' && event.requestId);
const paired = completed.filter(event => requests.some(start => start.requestId === event.requestId));
const linkedUow = uow.filter(event => requests.some(start => start.requestId === event.requestId));
process.stdout.write(`${JSON.stringify({experiment, extracted: events.length, invalid: invalid.length, counts: Object.fromEntries(Object.entries(grouped).map(([key, value]) => [key, value.length])), requests: requests.length, completed: completed.length, paired: paired.length, linkedUow: linkedUow.length, routeTemplates: [...new Set(requests.map(event => event.route))]})}\n`);
