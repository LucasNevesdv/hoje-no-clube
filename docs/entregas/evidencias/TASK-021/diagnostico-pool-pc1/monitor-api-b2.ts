import type { Page, Request } from '@playwright/test';
import { appendFileSync } from 'node:fs';

const path = 'docs/entregas/evidencias/TASK-021/diagnostico-pool-pc1/http-b2.ndjson';
const route = (url: string) => new URL(url).pathname
  .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '/:id')
  .replace(/\/c_[0-9a-f]{16}/gi, '/:clubId');
const isApi = (url: string) => new URL(url).port === '3000';

export function monitorApi(page: Page, experiment: string, context: 'desktop' | 'phone') {
  const started = new Map<Request, number>();
  const write = (value: object) => appendFileSync(path, `${JSON.stringify(value)}\n`);
  page.on('request', request => {
    if (isApi(request.url())) started.set(request, performance.now());
  });
  page.on('response', response => {
    const request = response.request();
    if (!isApi(request.url())) return;
    write({at: new Date().toISOString(), experiment, context, method: request.method(), route: route(request.url()), status: response.status(), durationMs: Math.round(performance.now() - (started.get(request) ?? performance.now()))});
    started.delete(request);
  });
  page.on('requestfailed', request => {
    if (!isApi(request.url())) return;
    write({at: new Date().toISOString(), experiment, context, method: request.method(), route: route(request.url()), status: null, networkFailure: true, durationMs: Math.round(performance.now() - (started.get(request) ?? performance.now()))});
    started.delete(request);
  });
  return () => started.size;
}
