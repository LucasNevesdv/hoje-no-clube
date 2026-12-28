import { expect, type Page, type Response } from "@playwright/test";
import type { Pool } from "pg";
import type { FinanceOverview } from "../../../backend/src/modules/finance/domain/overview.js";

interface CareerFixture {
  accountId: string;
  saveId: string;
  clubId: string;
  rosterSize: number;
}

/** Reconciles untouched first-day QA careers, where each initial monthly salary is due in full. */
export async function verifyFixtureRosterFinance(page: Page, db: Pool, scope: CareerFixture): Promise<void> {
  const result = await db.query<{
    world_date: string;
    revision: string;
    opening: string;
    cash: string;
    entries: number;
    roster_size: number;
    salaries: number;
    salary_total: string;
  }>(
    `SELECT w.world_date::text,s.revision::text,COALESCE(o.opening_balance_cents,base.balance_cents)::text AS opening,
       (COALESCE(o.opening_balance_cents,base.balance_cents)+COALESCE(entries.total,0))::text AS cash,entries.count::int AS entries,
       roster.count::int AS roster_size,roster.salaries::int,roster.total::text AS salary_total
     FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
     JOIN catalog_world_club_base base ON base.source_sha256=w.source_sha256
       AND base.projection_version=w.world_base_version AND base.club_id=s.club_id
     LEFT JOIN save_finance_openings o ON o.account_id=s.account_id AND o.save_id=s.id AND o.club_id=s.club_id
     CROSS JOIN LATERAL (
       SELECT COALESCE(sum(e.amount_cents),0) AS total,count(*) AS count
       FROM save_finance_entries e
       WHERE e.account_id=s.account_id AND e.save_id=s.id AND e.club_id=s.club_id AND e.account_code='cash'
     ) entries
     CROSS JOIN LATERAL (
       SELECT count(*) AS count,count(*) FILTER (WHERE salary.cents>0) AS salaries,
         COALESCE(sum(salary.cents),0) AS total
       FROM catalog_world_player_base b
       JOIN catalog_players p ON p.source_sha256=b.source_sha256 AND p.id=b.occurrence_id
       LEFT JOIN save_world_player_overrides po ON po.account_id=s.account_id AND po.save_id=s.id AND po.occurrence_id=b.occurrence_id
       CROSS JOIN LATERAL (SELECT round((p.financial_data->>'salario_mensal')::numeric * 100) AS cents) salary
       WHERE b.source_sha256=w.source_sha256 AND b.projection_version=w.world_base_version
         AND CASE WHEN po.club_override_present THEN po.club_id ELSE b.original_club_id END=s.club_id
     ) roster WHERE s.account_id=$1 AND s.id=$2 AND s.club_id=$3 AND w.storage_model='catalog_base_v2'`,
    [scope.accountId, scope.saveId, scope.clubId]
  );
  const expected = result.rows[0];
  expect(expected).toMatchObject({ world_date: "2027-01-01", roster_size: scope.rosterSize });
  function waitOverview(view: "summary" | "full", period: "month" | "year"): Promise<Response> {
    return page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === "GET" &&
        url.pathname === `/saves/${scope.saveId}/finance/clubs/${scope.clubId}/overview` &&
        url.searchParams.get("view") === view && url.searchParams.get("period") === period;
    });
  }
  async function confirmed(response: Response): Promise<FinanceOverview> {
    expect(response.status()).toBe(200);
    const { finance } = await response.json() as { finance: FinanceOverview };
    expect(finance).toMatchObject({
      saveId: scope.saveId, clubId: scope.clubId, gameDate: expected.world_date, revision: expected.revision,
      summary: { cashCents: expected.cash, openingCents: expected.opening }
    });
    return finance;
  }
  const summaryResponse = waitOverview("summary", "month");
  await page.goto(`/career/${scope.saveId}`);
  const summary = await confirmed(await summaryResponse);
  const preview = page.locator('[data-panel-id="finances"] .finance-preview');
  await expect(preview).toHaveAttribute("data-cash-cents", expected.cash);
  await expect(preview).toHaveAttribute("data-revision", expected.revision);
  const fullResponse = waitOverview("full", "month");
  await page.locator('[data-panel-id="finances"]').click();
  const month = await confirmed(await fullResponse);
  expect(month.summary).toEqual(summary.summary);
  expect(month.pagination.total).toBe(expected.entries);
  await expect(page.getByRole("heading", { name: "Extrato" })).toBeVisible();

  function checkSalaries(overview: FinanceOverview, dueOn: string): void {
    expect(overview.agenda).toBeDefined();
    const salaries = overview.agenda!.filter(item => item.category === "salario_jogadores" && item.date === dueOn);
    expect(salaries).toHaveLength(expected.salaries);
    expect(salaries.reduce((total, row) => total + BigInt(row.cents), 0n)).toBe(BigInt(expected.salary_total));
  }
  checkSalaries(month, "2027-01-31");
  const yearly = waitOverview("full", "year");
  await page.getByLabel("Período", { exact: true }).selectOption("year");
  checkSalaries(await confirmed(await yearly), "2027-02-28");
  await page.getByRole("link", { name: "Voltar à central" }).click();
  await expect(page).toHaveURL(`/career/${scope.saveId}`);
}
