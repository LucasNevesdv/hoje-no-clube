import { describe, expect, it } from "vitest";
import { PostgresFinanceStore } from "../../src/modules/finance/infrastructure/postgres/postgres-finance-store.js";
import type { PostgresQueryExecutor } from "../../src/modules/save-context/infrastructure/postgres/postgres-transaction.js";

type Row = Record<string, unknown> & {
  obligation_id: string; account_id: string; save_id: string; club_id: string; direction: "payable" | "receivable";
  counterparty_type: "club" | "organization" | "person"; counterparty_id: string | null;
  beneficiary_id: string; beneficiary_name: string; beneficiary_sort_key: string; due_date: string;
};

function row(id: string, values: Partial<Row> = {}): Row {
  return {
    obligation_id: id, account_id: "account-a", save_id: "save-a", club_id: "club-a", direction: "payable",
    counterparty_type: "person", counterparty_id: null, counterparty_name: "Counterparty", beneficiary_id: id,
    beneficiary_name: id, beneficiary_sort_key: id, category: "Folha", source_type: "fixture", source_id: id,
    origin_fingerprint: "a".repeat(64), installment_number: 1, amount_cents: "1", currency: "BRL", due_date: "2027-01-01",
    state: "scheduled", created_game_date: "2027-01-01", created_event_id: `event-${id}`, settled_game_date: null,
    settlement_transaction_id: null, settlement_event_id: null, settled_by_type: null, settled_by_id: null, ...values
  };
}

function compareDue(a: Row, b: Row): number {
  const byteCompare = (left: string, right: string) => Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
  return byteCompare(a.due_date, b.due_date) || byteCompare(a.club_id, b.club_id) ||
    byteCompare(a.beneficiary_sort_key, b.beneficiary_sort_key) || byteCompare(a.beneficiary_id, b.beneficiary_id) ||
    byteCompare(a.obligation_id, b.obligation_id);
}

describe("readDuePayerBatch SQL branches", () => {
  it("matches the previous CASE oracle and ordering for payables/interclub receivables while keeping scope", async () => {
    const fixture = [
      row("pay-a", { beneficiary_sort_key: "Ana" }),
      row("pay-b", { beneficiary_sort_key: "Bruno" }),
      row("pay-uppercase-accent", { beneficiary_sort_key: "Álvaro" }),
      row("pay-lowercase", { beneficiary_sort_key: "ana" }),
      row("interclub-a", { direction: "receivable", counterparty_type: "club", counterparty_id: "club-a", club_id: "club-b", beneficiary_sort_key: "Caio" }),
      row("interclub-b", { direction: "receivable", counterparty_type: "club", counterparty_id: "club-b", club_id: "club-a", beneficiary_sort_key: "Davi" }),
      row("external-no-id", { direction: "receivable", counterparty_type: "organization", counterparty_id: null, beneficiary_sort_key: "External null" }),
      row("other-save", { save_id: "save-b" }),
      row("other-account", { account_id: "account-b" })
    ];
    const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
    const executor = {
      async query<T extends Record<string, unknown>>(sql: string, values: readonly unknown[] = []) {
        calls.push({ sql, values });
        const [accountId, saveId, date, payerIds, limit] = values as [string, string, string, string[], number];
        const rows = fixture.filter(item => item.account_id === accountId && item.save_id === saveId &&
          item.state === "scheduled" && item.due_date <= date &&
          ((item.direction === "payable" && item.club_id && payerIds.includes(item.club_id)) ||
            (item.direction === "receivable" && item.counterparty_type === "club" && item.counterparty_id !== null && payerIds.includes(item.counterparty_id))))
          .sort(compareDue).slice(0, limit);
        return { rows: rows.map(item => ({ ...item,
          payer_club_id: item.direction === "payable" ? item.club_id : item.counterparty_type === "club" ? item.counterparty_id : null
        })) as unknown as T[] };
      }
    } as PostgresQueryExecutor;
    const store = new PostgresFinanceStore(executor);
    const context = { accountId: "account-a", saveId: "save-a" };
    const payerIds = ["club-a", "club-b"];

    const actual = await store.readDuePayerBatch(context, "2027-01-01", payerIds);
    const oracle = fixture.filter(item => item.account_id === context.accountId && item.save_id === context.saveId &&
      item.state === "scheduled" && item.due_date <= "2027-01-01" &&
      (item.direction === "payable" ? item.club_id : item.counterparty_id) !== null &&
      payerIds.includes(item.direction === "payable" ? item.club_id : item.counterparty_id!)).sort(compareDue);
    expect(actual.map(item => item.obligationId)).toEqual(oracle.map(item => item.obligation_id));
    expect(actual.map(item => item.payerClubId)).toEqual(oracle.map(item =>
      item.direction === "payable" ? item.club_id : item.counterparty_id));
    // Migration 0023 enforces non-club counterparties to have a null counterparty_id.
    expect(actual.map(item => item.obligationId)).not.toContain("external-no-id");

    const call = calls[0]!;
    expect(call.sql).toContain("UNION ALL");
    expect(call.sql).toContain("o.direction='payable' AND o.club_id=ANY($4::text[])");
    expect(call.sql).toContain("o.direction='receivable' AND o.counterparty_type='club' AND o.counterparty_id=ANY($4::text[])");
    expect(call.sql).toContain("ORDER BY due_date,club_id COLLATE \"C\",order_beneficiary_sort_key COLLATE \"C\",");
    expect(call.values).toEqual(["account-a", "save-a", "2027-01-01", payerIds, 2_147_483_647]);

    expect(await store.readDuePayerBatch(context, "2027-01-01", [])).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("keeps external receivables on their independent query branch", async () => {
    const calls: string[] = [];
    const executor = { async query<T extends Record<string, unknown>>(sql: string) { calls.push(sql); return { rows: [] as T[] }; } } as PostgresQueryExecutor;
    const store = new PostgresFinanceStore(executor);
    expect(await store.readDueExternalBatch({ accountId: "a", saveId: "s" }, "2027-01-01", 20)).toEqual([]);
    expect(calls[0]).toContain("o.direction='receivable' AND o.counterparty_type<>'club'");
    expect(calls[0]).not.toContain("UNION ALL");
  });
});
