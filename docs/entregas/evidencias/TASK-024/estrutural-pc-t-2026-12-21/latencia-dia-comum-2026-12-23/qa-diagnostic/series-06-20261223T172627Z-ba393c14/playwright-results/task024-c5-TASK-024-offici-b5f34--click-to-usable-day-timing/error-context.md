# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: task024-c5.spec.ts >> TASK-024 official catalog browser flow >> TASK-024 C5: official calendar click-to-usable-day timing
- Location: frontend\tests\e2e\task024-c5.spec.ts:64:1

# Error details

```
Error: advance 2027-07-30→2027-07-31 exceeded 10 s to usable UI

expect(received).toBeLessThanOrEqual(expected)

Expected: <= 10000
Received:    20946.3166
```

# Test source

```ts
  232 |           response: await response.text().catch(error => `READ_ERROR: ${String(error)}`)
  233 |         };
  234 |       })());
  235 |     }
  236 |     if (/\/saves\/[^/]+\/finance\//.test(url.pathname)) financeResponses.push((async () => {
  237 |       let body: unknown;
  238 |       try { body = await response.json(); } catch { body = null; }
  239 |       const record = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {};
  240 |       const finance = typeof record.finance === 'object' && record.finance !== null
  241 |         ? record.finance as Record<string, unknown> : {};
  242 |       return { path: url.pathname, query: url.search, status: response.status(), bodyKeys: Object.keys(record),
  243 |         financeKeys: Object.keys(finance), entryCount: Array.isArray(finance.entries) ? finance.entries.length : null };
  244 |     })());
  245 |   });
  246 |   page.on('requestfailed', request => {
  247 |     const pathname = new URL(request.url()).pathname;
  248 |     if (request.method() === 'POST' && /\/saves\/[^/]+\/world-time\/continue$/.test(pathname))
  249 |       continueRequestFailures.push({ error: request.failure()?.errorText ?? null });
  250 |     if (/\/saves\/[^/]+\/finance\//.test(pathname))
  251 |       financeRequestFailures.push({ path: pathname, error: request.failure()?.errorText ?? null });
  252 |   });
  253 |   const captureContinueFailure = async (from: string, to: string, assertion: unknown) => {
  254 |     const persisted = await admin.query(`
  255 |       SELECT s.world_date::text,s.revision::text,s.lifecycle_state,
  256 |         s.club_id,s.current_club_id,
  257 |         j.id::text AS job_id,j.status AS job_status,j.requested_revision::text,
  258 |         j.origin_date::text,j.target_date::text,j.cursor_date::text,
  259 |         j.processing_date::text,j.failure_code AS job_failure_code,j.steps,
  260 |         j.created_at::text AS job_created_at,j.updated_at::text AS job_updated_at
  261 |       FROM saves s LEFT JOIN LATERAL (
  262 |         SELECT * FROM save_world_advance_jobs
  263 |          WHERE account_id=s.account_id AND save_id=s.id
  264 |          ORDER BY created_at DESC,id DESC LIMIT 1
  265 |       ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId,saveId])
  266 |       .then(result => result.rows[0] ?? null)
  267 |       .catch(error => ({ queryError: String(error) }));
  268 |     const uiErrors = await page.getByRole('alert').allTextContents().catch(error => [`READ_ERROR: ${String(error)}`]);
  269 |     const uiStatuses = await page.getByRole('status').allTextContents().catch(error => [`READ_ERROR: ${String(error)}`]);
  270 |     await writeFile(resolve(runEvidence, 'continue-assertion-failure.json'), JSON.stringify({
  271 |       runId, at: new Date().toISOString(), from, to, assertion: String(assertion),
  272 |       continueRequests, continueResponses: await Promise.all(continueResponses), continueRequestFailures,
  273 |       uiErrors, uiStatuses, persisted
  274 |     }, null, 2));
  275 |   };
  276 |   const extractCheckpoint = async (step: string, extra: Record<string, unknown> = {}) => {
  277 |     const responses = await Promise.all(financeResponses);
  278 |     await writeFile(resolve(runEvidence, 'finance-extract-checkpoints.json'), JSON.stringify({
  279 |       runId, calendar: calendarType, step, at: new Date().toISOString(),
  280 |       financeResponses: responses, financeRequestFailures, pageErrors, ...extra
  281 |     }, null, 2));
  282 |   };
  283 |   const persistTiming = async (row: Omit<(typeof timings)[number], 'elapsedMs'>) => {
  284 |     const elapsedMs = row.clickToUsableUiMs;
  285 |     timings.push({ ...row, elapsedMs: Math.round(elapsedMs * 100) / 100 });
  286 |     await writeFile(resolve(runEvidence, 'per-day-click-to-ui.json'), JSON.stringify({
  287 |       runId, measuredAt: new Date().toISOString(), calendar: calendarType, saveId,
  288 |       source: 'official catalog via UI, Playwright browser + PostgreSQL QA', limitMs: 10_000, timings
  289 |     }, null, 2));
  290 |   };
  291 |   while (currentDate < monthEnd) {
  292 |     const expectedDate = new Date(`${currentDate}T00:00:00.000Z`);
  293 |     expectedDate.setUTCDate(expectedDate.getUTCDate() + 1);
  294 |     const nextDate = expectedDate.toISOString().slice(0, 10);
  295 |     const advance = page.getByRole('button', { name: 'Avançar um dia', exact: true });
  296 |     await expect(advance).toBeEnabled();
  297 |     const startedAt = performance.now();
  298 |     await advance.click();
  299 |     if (currentDate === before.world_date) {
  300 |       try {
  301 |         await expect(page.getByRole('progressbar', { name: /Processamento do dia/ })).toBeVisible();
  302 |         await page.screenshot({ path: resolve(runEvidence, 'progress-desktop.png'), fullPage: true });
  303 |       await expect(page.getByRole('status').filter({ hasText: /Avançando para/ })).toBeVisible();
  304 |       } catch (error) {
  305 |         await captureContinueFailure(currentDate,nextDate,error);
  306 |         throw error;
  307 |       }
  308 |     }
  309 |     let firstDurableCompletedAt: number | null = null;
  310 |     await expect.poll(async () => {
  311 |       const observed = (await admin.query<{world_date:string,status:string}>(`
  312 |       SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
  313 |         SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
  314 |         ORDER BY created_at DESC LIMIT 1
  315 |       ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
  316 |       if (observed?.world_date === nextDate && observed.status === 'completed' && firstDurableCompletedAt === null)
  317 |         firstDurableCompletedAt = performance.now();
  318 |       return observed;
  319 |     }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: nextDate, status: 'completed' });
  320 |     await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
  321 |     const displayNext = new Date(`${nextDate}T00:00:00.000Z`);
  322 |     displayNext.setUTCDate(displayNext.getUTCDate() + 1);
  323 |     const nextDisplayedDate = `${String(displayNext.getUTCDate()).padStart(2, '0')}/${String(displayNext.getUTCMonth() + 1).padStart(2, '0')}/${displayNext.getUTCFullYear()}`;
  324 |     await expect(page.getByText(`Próximo dia a processar: ${nextDisplayedDate}`, { exact: true })).toBeVisible();
  325 |     await expect(page.locator('.finance-preview')).toContainText('Líquido do mês');
  326 |     const usableAt = performance.now();
  327 |     const elapsedMs = usableAt - startedAt;
  328 |     await persistTiming({ from: currentDate, to: nextDate, phase: nextDate === monthEnd ? 'month_end_1' : 'daily',
  329 |       status: 'completed_and_ui_refreshed',
  330 |       clickToFirstDurableCompletedMs: firstDurableCompletedAt === null ? null : firstDurableCompletedAt - startedAt,
  331 |       clickToUsableUiMs: elapsedMs });
> 332 |     expect(elapsedMs, `advance ${currentDate}→${nextDate} exceeded 10 s to usable UI`).toBeLessThanOrEqual(10_000);
      |                                                                                        ^ Error: advance 2027-07-30→2027-07-31 exceeded 10 s to usable UI
  333 |     currentDate = nextDate;
  334 |   }
  335 |   const rolloverStartedAt = performance.now();
  336 |   const rolloverDate = new Date(`${monthEnd}T00:00:00.000Z`);
  337 |   rolloverDate.setUTCDate(rolloverDate.getUTCDate() + 1);
  338 |   const firstDayNextMonth = rolloverDate.toISOString().slice(0, 10);
  339 |   await page.getByRole('button', { name: 'Avançar um dia', exact: true }).click();
  340 |   let firstRolloverDurableAt: number | null = null;
  341 |   await expect.poll(async () => {
  342 |     const observed = (await admin.query<{world_date:string,status:string}>(`
  343 |     SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
  344 |       SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
  345 |       ORDER BY created_at DESC LIMIT 1
  346 |     ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
  347 |     if (observed?.world_date === firstDayNextMonth && observed.status === 'completed' && firstRolloverDurableAt === null)
  348 |       firstRolloverDurableAt = performance.now();
  349 |     return observed;
  350 |   }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: firstDayNextMonth, status: 'completed' });
  351 |   await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
  352 |   const afterRolloverDisplay = new Date(`${firstDayNextMonth}T00:00:00.000Z`);
  353 |   afterRolloverDisplay.setUTCDate(afterRolloverDisplay.getUTCDate() + 1);
  354 |   const nextDateText = `${String(afterRolloverDisplay.getUTCDate()).padStart(2, '0')}/${String(afterRolloverDisplay.getUTCMonth() + 1).padStart(2, '0')}/${afterRolloverDisplay.getUTCFullYear()}`;
  355 |   await expect(page.getByText(`Próximo dia a processar: ${nextDateText}`, { exact: true })).toBeVisible();
  356 |   await expect(page.locator('.finance-preview')).toContainText('Líquido do mês');
  357 |   const rolloverMs = performance.now() - rolloverStartedAt;
  358 |   await persistTiming({ from: monthEnd, to: firstDayNextMonth, phase: 'rollover_1', status: 'completed_and_ui_refreshed',
  359 |     clickToFirstDurableCompletedMs: firstRolloverDurableAt === null ? null : firstRolloverDurableAt - rolloverStartedAt,
  360 |     clickToUsableUiMs: rolloverMs });
  361 |   expect(rolloverMs, 'month rollover 31/01→01/02 exceeded 10 s to usable UI').toBeLessThanOrEqual(10_000);
  362 |   currentDate = firstDayNextMonth;
  363 |   const secondMonthEndValue = new Date(`${firstDayNextMonth.slice(0, 7)}-01T00:00:00.000Z`);
  364 |   secondMonthEndValue.setUTCMonth(secondMonthEndValue.getUTCMonth() + 1, 0);
  365 |   const secondMonthEnd = secondMonthEndValue.toISOString().slice(0, 10);
  366 |   while (currentDate < secondMonthEnd) {
  367 |     const expected = new Date(`${currentDate}T00:00:00.000Z`);
  368 |     expected.setUTCDate(expected.getUTCDate() + 1);
  369 |     const target = expected.toISOString().slice(0, 10);
  370 |     const startedAt = performance.now();
  371 |     await page.getByRole('button', { name: 'Avançar um dia', exact: true }).click();
  372 |     let firstDurableCompletedAt: number | null = null;
  373 |     await expect.poll(async () => {
  374 |       const observed = (await admin.query<{world_date:string,status:string}>(`
  375 |       SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
  376 |         SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
  377 |         ORDER BY created_at DESC LIMIT 1
  378 |       ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
  379 |       if (observed?.world_date === target && observed.status === 'completed' && firstDurableCompletedAt === null)
  380 |         firstDurableCompletedAt = performance.now();
  381 |       return observed;
  382 |     }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: target, status: 'completed' });
  383 |     await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
  384 |     const displayDate = new Date(`${target}T00:00:00.000Z`);
  385 |     displayDate.setUTCDate(displayDate.getUTCDate() + 1);
  386 |     const displayed = `${String(displayDate.getUTCDate()).padStart(2, '0')}/${String(displayDate.getUTCMonth() + 1).padStart(2, '0')}/${displayDate.getUTCFullYear()}`;
  387 |     await expect(page.getByText(`Próximo dia a processar: ${displayed}`, { exact: true })).toBeVisible();
  388 |     await expect(page.locator('.finance-preview')).toContainText('Líquido do mês');
  389 |     const elapsedMs = performance.now() - startedAt;
  390 |     await persistTiming({ from: currentDate, to: target, phase: target === secondMonthEnd ? 'month_end_2' : 'daily',
  391 |       status: 'completed_and_ui_refreshed',
  392 |       clickToFirstDurableCompletedMs: firstDurableCompletedAt === null ? null : firstDurableCompletedAt - startedAt,
  393 |       clickToUsableUiMs: elapsedMs });
  394 |     expect(elapsedMs, `advance ${currentDate}→${target} exceeded 10 s to usable UI`).toBeLessThanOrEqual(10_000);
  395 |     currentDate = target;
  396 |   }
  397 |   const secondRolloverStartedAt = performance.now();
  398 |   const secondRolloverValue = new Date(`${secondMonthEnd}T00:00:00.000Z`);
  399 |   secondRolloverValue.setUTCDate(secondRolloverValue.getUTCDate() + 1);
  400 |   const secondRollover = secondRolloverValue.toISOString().slice(0, 10);
  401 |   let secondRolloverDurableAt: number | null = null;
  402 |   await page.getByRole('button', { name: 'Avançar um dia', exact: true }).click();
  403 |   await expect.poll(async () => {
  404 |     const observed = (await admin.query<{world_date:string,status:string}>(`
  405 |     SELECT s.world_date::text,j.status FROM saves s JOIN LATERAL (
  406 |       SELECT status FROM save_world_advance_jobs WHERE account_id=s.account_id AND save_id=s.id
  407 |       ORDER BY created_at DESC LIMIT 1
  408 |     ) j ON true WHERE s.account_id=$1 AND s.id=$2`, [accountId, saveId])).rows[0];
  409 |     if (observed?.world_date === secondRollover && observed.status === 'completed' && secondRolloverDurableAt === null)
  410 |       secondRolloverDurableAt = performance.now();
  411 |     return observed;
  412 |   }, { timeout: 120_000, intervals: [250, 500, 1_000] }).toEqual({ world_date: secondRollover, status: 'completed' });
  413 |   await expect(page.getByRole('status').filter({ hasText: 'Avanço confirmado. Calendário e financeiro atualizados.' })).toBeVisible();
  414 |   const nextAfterSecondRollover = new Date(`${secondRollover}T00:00:00.000Z`);
  415 |   nextAfterSecondRollover.setUTCDate(nextAfterSecondRollover.getUTCDate() + 1);
  416 |   const nextAfterSecondRolloverText = `${String(nextAfterSecondRollover.getUTCDate()).padStart(2, '0')}/${String(nextAfterSecondRollover.getUTCMonth() + 1).padStart(2, '0')}/${nextAfterSecondRollover.getUTCFullYear()}`;
  417 |   await expect(page.getByText(`Próximo dia a processar: ${nextAfterSecondRolloverText}`, { exact: true })).toBeVisible();
  418 |   await expect(page.locator('.finance-preview')).toContainText('Líquido do mês');
  419 |   const secondRolloverMs = performance.now() - secondRolloverStartedAt;
  420 |   await persistTiming({ from: secondMonthEnd, to: secondRollover, phase: 'rollover_2', status: 'completed_and_ui_refreshed',
  421 |     clickToFirstDurableCompletedMs: secondRolloverDurableAt === null ? null : secondRolloverDurableAt - secondRolloverStartedAt,
  422 |     clickToUsableUiMs: secondRolloverMs });
  423 |   expect(secondRolloverMs, `month rollover ${secondMonthEnd}→${secondRollover} exceeded 10 s to usable UI`).toBeLessThanOrEqual(10_000);
  424 |   const after = (await admin.query<{world_date:string,revision:string}>(
  425 |     'SELECT world_date::text,revision::text FROM saves WHERE account_id=$1 AND id=$2',
  426 |     [accountId, saveId])).rows[0]!;
  427 |   expect(after.world_date).toBe(secondRollover);
  428 |   expect(BigInt(after.revision) > BigInt(before.revision)).toBe(true);
  429 |
  430 |   const { rows: [ledger] } = await admin.query<{payments:number,entries:number,balance:string}>(`
  431 |     SELECT count(DISTINCT t.transaction_id)::int payments,count(e.entry_number)::int entries,
  432 |       coalesce(sum(e.amount_cents),0)::text balance
```
