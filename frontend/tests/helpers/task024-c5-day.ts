import { expect, type Page } from '@playwright/test';
import type { Pool } from 'pg';

export function nextDay(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

// The official C5 career keeps its selected manager club throughout the run.
// Read its opening and cash movements in the same snapshot as the completed job.
async function observeCommit(db: Pool, account: string, save: string, club: string, from: string, to: string) {
  let commit: { observedAtMs: number; revision: string; cashCents: string } | undefined;
  await expect.poll(async () => {
    const { rows: [row] } = await db.query<{ revision: string; cash: string | null }>(`
      SELECT s.revision::text, (coalesce(o.opening_balance_cents::numeric,
          (overrides.field_overrides->>'balanceCents')::numeric,b.balance_cents::numeric)
        + coalesce((SELECT sum(amount_cents) FROM save_finance_entries
            WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND account_code='cash'),0)
        + coalesce((SELECT sum(cash_delta_cents) FROM save_finance_ai_daily_postings
            WHERE account_id=$1 AND save_id=$2 AND club_id=$3),0)
        - coalesce((SELECT sum(amount_cents) FROM save_finance_ai_late_settlements
            WHERE account_id=$1 AND save_id=$2 AND club_id=$3),0))::text cash
      FROM saves s
      JOIN catalog_world_club_base b ON b.source_sha256=s.catalog_version_sha256
        AND b.projection_version=s.world_base_version AND b.club_id=$3
      LEFT JOIN save_world_club_overrides overrides
        ON overrides.account_id=s.account_id AND overrides.save_id=s.id AND overrides.club_id=$3
      LEFT JOIN save_finance_openings o ON o.account_id=s.account_id AND o.save_id=s.id AND o.club_id=$3
      WHERE s.account_id=$1 AND s.id=$2 AND coalesce(s.current_club_id,s.club_id)=$3
        AND s.world_date=$5::date AND EXISTS (SELECT 1 FROM save_world_advance_jobs j
          WHERE j.account_id=s.account_id AND j.save_id=s.id AND j.status='completed'
            AND j.origin_date=$4::date AND j.target_date=$5::date AND j.cursor_date=s.world_date
            AND s.revision>j.requested_revision)`, [account, save, club, from, to]);
    if (row?.cash != null)
      commit = { observedAtMs: performance.timeOrigin + performance.now(), revision: row.revision, cashCents: row.cash };
    return commit !== undefined;
  }, { timeout: 120_000, intervals: [25] }).toBe(true);
  if (!commit) throw new Error('C5 did not observe a committed target day');
  return commit;
}

export async function observeDay(page: Page, db: Pool, account: string, save: string, club: string,
  from: string, input: 'click' | 'touch', progressScreenshot?: string) {
  const to = nextDay(from);
  const action = page.getByRole('button', { name: 'Avançar um dia', exact: true });
  await page.bringToFront();
  await expect(action).toBeEnabled();
  const probe = await page.evaluateHandle(({ to, following, input }) => {
    const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(to));
    const next = `Próximo dia a processar: ${following.split('-').reverse().join('/')}`;
    const selector = '.career-world-time button.primary-button';
    const eventType = input === 'touch' ? 'touchstart' : 'click';
    const visible = (el: HTMLElement | null): el is HTMLElement =>
      el !== null && el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible';
    const rendered = (selector: string) => {
      const el = document.querySelector<HTMLElement>(selector);
      return visible(el) ? el.innerText.replace(/\s+/g, ' ').trim() : '';
    };
    let clickAtMs: number | null = null;
    let ready: { atMs: number; revision: string; cashCents: string; headerCash: string; previewCash: string } | null = null;
    let frame: number;
    const sample = () => {
      const finance = document.querySelector<HTMLElement>('.finance-preview');
      const action = document.querySelector<HTMLButtonElement>(selector);
      const calendar = document.querySelector('.career-world-time');
      if (calendar && finance?.dataset.gameDate === to && visible(finance) && visible(action) && !action.disabled &&
        action.innerText.trim() === 'Avançar um dia' && rendered('.career-essential-date dd') === date &&
        [...calendar.querySelectorAll<HTMLElement>('[role="status"]')].some(el => visible(el) &&
          el.innerText.includes('Avanço confirmado. Calendário e financeiro atualizados.')) &&
        [...calendar.querySelectorAll<HTMLElement>('p')].some(el => visible(el) && el.innerText === next) &&
        finance.innerText.includes('Líquido do mês')) {
        const headerCash = rendered('.career-essential-cash dd');
        const previewCash = rendered('.finance-preview .career-panel-cash strong');
        const { revision, cashCents } = finance.dataset;
        if (revision && cashCents && headerCash && previewCash) {
          if (!ready || ready.revision !== revision || ready.cashCents !== cashCents ||
            ready.headerCash !== headerCash || ready.previewCash !== previewCash)
            ready = { atMs: performance.now(), revision, cashCents, headerCash, previewCash };
        } else ready = null;
      } else ready = null;
      frame = requestAnimationFrame(sample);
    };
    const start = (event: Event) => {
      if (clickAtMs !== null || !event.isTrusted || !(event.target instanceof Element) ||
        !event.target.closest(selector)) return;
      clickAtMs = event.timeStamp;
      frame = requestAnimationFrame(sample);
    };
    document.addEventListener(eventType, start, true);
    return { read: () => ({ origin: performance.timeOrigin, clickAtMs, ready }),
      stop: () => { document.removeEventListener(eventType, start, true); cancelAnimationFrame(frame); } };
  }, { to, following: nextDay(to), input });
  let authoritative: Awaited<ReturnType<typeof observeCommit>> | undefined;
  try {
    const [commit] = await Promise.all([observeCommit(db, account, save, club, from, to), (async () => {
      if (input === 'touch') await action.tap();
      else await action.click();
      if (progressScreenshot && await page.getByRole('progressbar', { name: /Processamento do dia/ }).isVisible())
        await page.screenshot({ path: progressScreenshot, fullPage: true });
    })()]);
    authoritative = commit;
    const cash = BigInt(commit.cashCents);
    const magnitude = cash < 0n ? -cash : cash;
    const cashLabel = `${cash < 0n ? '−' : ''}R$ ${(magnitude / 100n).toLocaleString('pt-BR')},${String(magnitude % 100n).padStart(2, '0')}`;
    const matched = await page.waitForFunction(({ probe, revision, cashCents, cashLabel }) => {
      const { origin, clickAtMs, ready } = probe.read();
      if (clickAtMs === null || !ready || ready.revision !== revision || ready.cashCents !== cashCents ||
        ready.headerCash !== cashLabel || ready.previewCash !== cashLabel) return false;
      return { clickAtMs: origin + clickAtMs, usableAtMs: origin + ready.atMs,
        clickToUsableUiMs: ready.atMs - clickAtMs, revision: ready.revision, cashCents: ready.cashCents,
        headerCash: ready.headerCash, previewCash: ready.previewCash };
    }, { probe, revision: commit.revision, cashCents: commit.cashCents, cashLabel }, { polling: 'raf', timeout: 15_000 });
    const ui = await matched.jsonValue();
    await matched.dispose();
    if (!ui) throw new Error('C5 did not observe a reconciled UI');
    // Chromium and Node run on the same host. Translate each monotonic clock
    // with its own timeOrigin before comparing their observations.
    const clickToFirstDurableCompletedMs = commit.observedAtMs - ui.clickAtMs;
    expect(clickToFirstDurableCompletedMs).toBeGreaterThanOrEqual(0);
    return { ...ui, input, durableAtMs: commit.observedAtMs, durableRevision: commit.revision,
      durableCashCents: commit.cashCents, clickToFirstDurableCompletedMs,
      elapsedMs: Math.max(ui.clickToUsableUiMs, clickToFirstDurableCompletedMs) };
  } catch (cause) {
    const browser = await probe.evaluate(probe => probe.read()).catch(() => null);
    throw new Error(`C5 ${from}→${to}: ${String(cause)}. ${JSON.stringify({ authoritative, browser })}`, { cause });
  } finally {
    await probe.evaluate(probe => probe.stop()).catch(() => undefined);
    await probe.dispose();
  }
}
