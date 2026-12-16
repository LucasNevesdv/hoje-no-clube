import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { FinanceApplication } from "../../src/modules/finance/application/finance-application.js";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";

/** Only disposable careers supplied by the caller; production commands construct the ledger. */
export async function seedFinanceOverview(pool:Pool,finance:FinanceApplication,context:SaveContext,clubId:string) {
  const revision=async()=>BigInt((await pool.query<{revision:string}>("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2",[context.accountId,context.saveId])).rows[0]!.revision);
  const date=(await pool.query<{date:string}>("SELECT world_date::text AS date FROM saves WHERE account_id=$1 AND id=$2",[context.accountId,context.saveId])).rows[0]!.date;
  await pool.query(`INSERT INTO save_world_club_overrides(account_id,save_id,club_id,field_overrides) VALUES($1,$2,$3,'{"balanceCents":"100000"}'::jsonb)
    ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET field_overrides=EXCLUDED.field_overrides`,[context.accountId,context.saveId,clubId]);
  for(const [direction,amountCents,category,dueDate,sourceId] of [
    ['receivable','10000','Venda parcelada',date,'sale-paid'],['payable','5000','Folha',date,'salary-paid'],
    ['receivable','20000','Venda parcelada',date.slice(0,7)+'-20','sale-future'],
    ['payable','8000','Obra',date.slice(0,7)+'-25','work-future']
  ] as const)await finance.createObligation(context,randomUUID(),await revision(),{direction,clubId,counterpartyType:'organization',counterpartyId:null,
    counterpartyName:'Fixture TASK-023',beneficiaryId:'fixture-task023',beneficiaryName:'Fixture TASK-023',category,
    sourceType:'task023-fixture',sourceId:sourceId.startsWith('sale-')?'sale-300':sourceId,
    installmentNumber:sourceId==='sale-future'?2:1,amountCents,dueDate,currency:'BRL'});
  await finance.processDue(context,randomUUID(),await revision());
  await finance.recordInfrastructureFinancing(context,randomUUID(),await revision(),{clubId,principalCents:'20000',gameDate:date,sourceType:'task023-fixture',sourceId:'loan'});
}
