import { compareFinanceText, financeBeneficiarySortKey, type FinanceObligation } from './obligations.js';
import { assertRepresentableBalance } from './ledger.js';

export interface DailyDueStep {
  kind: 'external' | 'payer-settlement' | 'payer-overdue';
  obligations: FinanceObligation[];
  payerClubIds: string[];
  affectedClubIds: string[];
  initialBalances: Record<string, string>;
  finalBalances: Record<string, string>;
}

/** Pure representation of the legacy external-first, then payer-group selection. */
export function planDailyDueSteps(obligations: FinanceObligation[], gameDate: string,
  openingBalances: ReadonlyMap<string, bigint>): { steps: DailyDueStep[]; balances: Map<string, bigint> } {
  const pending = obligations.filter(row => row.state === 'scheduled' && row.dueDate <= gameDate);
  const balances = new Map(openingBalances);
  const steps: DailyDueStep[] = [];
  const byStorageOrder = (a: FinanceObligation, b: FinanceObligation) =>
    compareFinanceText(a.dueDate, b.dueDate) || compareFinanceText(a.clubId, b.clubId) ||
    compareFinanceText(a.beneficiarySortKey ?? financeBeneficiarySortKey(a.beneficiaryName),
      b.beneficiarySortKey ?? financeBeneficiarySortKey(b.beneficiaryName)) ||
    compareFinanceText(a.beneficiaryId, b.beneficiaryId) || compareFinanceText(a.obligationId, b.obligationId);
  const bySettlementOrder = (a: FinanceObligation, b: FinanceObligation) =>
    compareFinanceText(a.dueDate, b.dueDate) ||
    compareFinanceText(a.beneficiarySortKey ?? financeBeneficiarySortKey(a.beneficiaryName),
      b.beneficiarySortKey ?? financeBeneficiarySortKey(b.beneficiaryName)) ||
    compareFinanceText(a.beneficiaryId, b.beneficiaryId) || compareFinanceText(a.obligationId, b.obligationId);
  const payer = (row: FinanceObligation) => row.direction === 'payable' ? row.clubId : row.counterpartyId;
  const affected = (rows: FinanceObligation[]) => [...new Set(rows.flatMap(row =>
    row.counterpartyType === 'club' && row.counterpartyId ? [row.clubId, row.counterpartyId] : [row.clubId]))]
    .sort(compareFinanceText);
  const balanceRecord = (ids: string[]) => Object.fromEntries(ids.map(id => {
    const balance = balances.get(id);
    if (balance === undefined) throw new Error('FINANCE_DUE_PAYER_OPENING_MISSING');
    return [id, balance.toString()];
  }));
  const external = pending.filter(row => row.direction === 'receivable' && row.counterpartyType !== 'club')
    .sort(byStorageOrder);
  const grouped = new Map<string, { total: bigint; obligations: FinanceObligation[] }>();
  for (const row of pending) {
    if (row.direction === 'receivable' && row.counterpartyType !== 'club') continue;
    const id = payer(row);
    if (!id) throw new Error('FINANCE_DUE_PAYER_MISSING');
    const group = grouped.get(id) ?? { total: 0n, obligations: [] };
    group.total += BigInt(row.amountCents);
    group.obligations.push(row);
    grouped.set(id, group);
  }
  const payerIds = [...grouped.keys()].sort(compareFinanceText);
  let externalCursor = 0;
  let checkedPayerBalances = false;
  while (externalCursor < external.length || payerIds.length) {
    let chosen: FinanceObligation[], payerClubIds: string[], kind: DailyDueStep['kind'];
    if (externalCursor < external.length) {
      chosen = external.slice(externalCursor, externalCursor + 256);
      externalCursor += chosen.length;
      payerClubIds = [];
      kind = 'external';
    } else {
      if (!checkedPayerBalances) {
        for (const id of payerIds) if (!balances.has(id)) throw new Error('FINANCE_DUE_PAYER_OPENING_MISSING');
        checkedPayerBalances = true;
      }
      const selectedPositions: number[] = [];
      payerClubIds = [];
      for (let index = 0; index < payerIds.length && payerClubIds.length < 16; index++) {
        const id = payerIds[index]!;
        if (grouped.get(id)!.total > balances.get(id)!) continue;
        selectedPositions.push(index);
        payerClubIds.push(id);
      }
      const affordable = payerClubIds.length > 0;
      if (!affordable) payerClubIds = payerIds.splice(0, 16);
      chosen = payerClubIds.flatMap(id => grouped.get(id)!.obligations).sort(byStorageOrder);
      kind = affordable ? 'payer-settlement' : 'payer-overdue';
      if (selectedPositions.at(-1) === payerClubIds.length - 1) payerIds.splice(0, payerClubIds.length);
      else for (let index = selectedPositions.length - 1; index >= 0; index--)
        payerIds.splice(selectedPositions[index]!, 1);
      for (const id of payerClubIds) grouped.delete(id);
    }
    if (kind !== 'payer-overdue') chosen.sort(bySettlementOrder);
    const affectedClubIds = affected(chosen);
    const initialBalances = balanceRecord(affectedClubIds);
    if (kind !== 'payer-overdue') {
      for (const row of chosen) {
        const amount = BigInt(row.amountCents);
        const payerId = payer(row);
        const recipientId = row.direction === 'receivable' ? row.clubId :
          row.counterpartyType === 'club' ? row.counterpartyId : null;
        if (payerId) {
          const next = (balances.get(payerId) ?? 0n) - amount;
          assertRepresentableBalance(next);
          balances.set(payerId, next);
        }
        if (recipientId) {
          const next = (balances.get(recipientId) ?? 0n) + amount;
          assertRepresentableBalance(next);
          balances.set(recipientId, next);
        }
      }
      for (const id of affectedClubIds) if ((balances.get(id) ?? 0n) < 0n) throw new Error('FINANCE_INSUFFICIENT_FUNDS');
    }
    steps.push({ kind, obligations: chosen, payerClubIds, affectedClubIds,
      initialBalances, finalBalances: balanceRecord(affectedClubIds) });
  }
  return { steps, balances };
}

/** TextEncoder replaces lone UTF-16 surrogates with U+FFFD. */
const scalar = (text: string, offset: number) => {
  const point = text.codePointAt(offset)!;
  return point >= 0xd800 && point <= 0xdfff ? 0xfffd : point;
};
const utf8Bytes = (point: number) => point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
/** PostgreSQL COLLATE "C" compares UTF-8 bytes; scalar order is equivalent. */
export function compareFinanceUtf8(a: string, b: string): number {
  let left = 0, right = 0;
  while (left < a.length && right < b.length) {
    const aPoint = scalar(a, left), bPoint = scalar(b, right);
    if (aPoint < bPoint) return -1;
    if (aPoint > bPoint) return 1;
    left += a.codePointAt(left)! > 0xffff ? 2 : 1;
    right += b.codePointAt(right)! > 0xffff ? 2 : 1;
  }
  let remaining = 0;
  while (left < a.length) { const point = scalar(a,left); remaining += utf8Bytes(point); left += a.codePointAt(left)! > 0xffff ? 2 : 1; }
  while (right < b.length) { const point = scalar(b,right); remaining -= utf8Bytes(point); right += b.codePointAt(right)! > 0xffff ? 2 : 1; }
  return remaining;
}
