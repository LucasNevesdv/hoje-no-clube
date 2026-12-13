import type { SaveContext } from "../../../save-context/domain/model.js";
import type { PostgresQueryExecutor } from "../../../save-context/infrastructure/postgres/postgres-transaction.js";
import type {
  FinanceCareer,
  FinanceNewEntry,
  FinanceNewTransaction,
  FinanceOpening,
  FinanceStore,
  FinanceStoredTransaction
} from "../../application/ports.js";
import type {
  FinanceAccountCode,
  FinanceMovement,
  FinanceTransactionType
} from "../../domain/ledger.js";

interface CareerRow {
  account_id: string;
  save_id: string;
  catalog_version: string;
  world_base_version: number;
  world_model: number;
  world_date: string;
  revision: string;
  state: string;
}

interface OpeningRow {
  opening_balance_cents: string;
  opening_source: string;
}

interface ReconciliationRow {
  opening_balance_cents: string;
  opening_source: string;
  opening_persisted: boolean;
  net_cash_movements_cents: string;
  infrastructure_debt_cents: string;
  operational_revenue_cents: string;
  balance_cents: string;
  entries_total: string;
}

interface TransactionRow {
  transaction_id: string;
  transaction_type: FinanceTransactionType;
  game_date: string;
  amount_cents: string;
  currency: "BRL";
  source_type: string;
  source_id: string;
  source_fingerprint: string;
  original_transaction_id: string | null;
  event_id: string;
}

interface EntryRow {
  entry_number: number;
  club_id: string;
  account_code: FinanceAccountCode;
  amount_cents: string;
  counterparty_club_id: string | null;
}

interface MovementJsonRow extends FinanceMovement {
  fingerprint?: string;
}

export class PostgresFinanceStore implements FinanceStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async getCareer(context: SaveContext, lock = false): Promise<FinanceCareer | null> {
    const result = await this.executor.query<CareerRow>(
      `SELECT account_id, id AS save_id, catalog_version_sha256 AS catalog_version,
              world_base_version, world_model, world_date::text AS world_date,
              revision::text AS revision, lifecycle_state AS state
         FROM saves
        WHERE account_id = $1 AND id = $2 AND lifecycle_state IS NOT NULL
          AND lifecycle_state <> 'deleted'${lock ? " FOR UPDATE" : ""}`,
      [context.accountId, context.saveId]
    );
    const row = result.rows[0];
    if (!row) return null;
    if (![1, 2].includes(row.world_model) || !row.world_date) {
      return {
        accountId: row.account_id,
        saveId: row.save_id,
        catalogVersion: row.catalog_version,
        worldBaseVersion: row.world_base_version,
        worldModel: row.world_model as 1 | 2,
        worldDate: "",
        revision: BigInt(row.revision),
        state: row.state
      };
    }
    return {
      accountId: row.account_id,
      saveId: row.save_id,
      catalogVersion: row.catalog_version,
      worldBaseVersion: row.world_base_version,
      worldModel: row.world_model as 1 | 2,
      worldDate: row.world_date,
      revision: BigInt(row.revision),
      state: row.state
    };
  }

  async isClubInSave(context: SaveContext, career: FinanceCareer, clubId: string): Promise<boolean> {
    const result = await this.executor.query<{ exists: boolean }>(
      `SELECT CASE WHEN $4 = 1 THEN EXISTS (
                 SELECT 1 FROM save_world_clubs c
                  WHERE c.account_id = $1 AND c.save_id = $2 AND c.club_id = $3
               ) ELSE EXISTS (
                 SELECT 1 FROM catalog_world_club_base c
                  WHERE c.source_sha256 = $5 AND c.projection_version = $6 AND c.club_id = $3
               ) END AS exists`,
      [context.accountId, context.saveId, clubId, career.worldModel, career.catalogVersion, career.worldBaseVersion]
    );
    return result.rows[0]?.exists ?? false;
  }

  async readOpening(context: SaveContext, _career: FinanceCareer, clubId: string): Promise<FinanceOpening | null> {
    const result = await this.executor.query<OpeningRow>(
      `SELECT opening_balance_cents::text, opening_source
         FROM save_finance_openings
        WHERE account_id = $1 AND save_id = $2 AND club_id = $3`,
      [context.accountId, context.saveId, clubId]
    );
    const row = result.rows[0];
    return row ? { balanceCents: row.opening_balance_cents, source: row.opening_source, persisted: true } : null;
  }

  async ensureOpening(context: SaveContext, career: FinanceCareer, clubId: string): Promise<FinanceOpening> {
    await this.executor.query(
      `INSERT INTO save_finance_openings (
         account_id, save_id, source_sha256, club_id, opening_balance_cents,
         opening_source, source_reference
       )
       SELECT s.account_id, s.id, s.catalog_version_sha256, $3,
              CASE WHEN s.world_model = 1 THEN snapshot_club.balance_cents
                   WHEN club_override.field_overrides ? 'balanceCents'
                     THEN (club_override.field_overrides->>'balanceCents')::bigint
                   ELSE base_club.balance_cents END,
              CASE WHEN s.world_model = 1 THEN 'snapshot_v1'
                   WHEN club_override.field_overrides ? 'balanceCents'
                     THEN 'legacy_catalog_override'
                   ELSE 'catalog_base_v2' END,
              jsonb_build_object(
                'worldModel', s.world_model,
                'catalogVersion', s.catalog_version_sha256,
                'worldBaseVersion', s.world_base_version,
                'worldDate', s.world_date::text,
                'balanceSource', CASE WHEN s.world_model = 1 THEN 'save_world_clubs.balance_cents'
                                      WHEN club_override.field_overrides ? 'balanceCents' THEN 'save_world_club_overrides.balanceCents'
                                      ELSE 'catalog_world_club_base.balance_cents' END
              )
         FROM saves s
         LEFT JOIN save_world_clubs snapshot_club
           ON snapshot_club.account_id = s.account_id AND snapshot_club.save_id = s.id
          AND snapshot_club.club_id = $3 AND s.world_model = 1
         LEFT JOIN catalog_world_club_base base_club
           ON base_club.source_sha256 = s.catalog_version_sha256
          AND base_club.projection_version = s.world_base_version
          AND base_club.club_id = $3 AND s.world_model = 2
         LEFT JOIN save_world_club_overrides club_override
           ON club_override.account_id = s.account_id AND club_override.save_id = s.id
          AND club_override.club_id = $3 AND s.world_model = 2
        WHERE s.account_id = $1 AND s.id = $2 AND s.lifecycle_state = 'ready'
          AND s.world_date IS NOT NULL
          AND ((s.world_model = 1 AND snapshot_club.club_id IS NOT NULL)
            OR (s.world_model = 2 AND base_club.club_id IS NOT NULL))
       ON CONFLICT (account_id, save_id, club_id) DO NOTHING`,
      [context.accountId, context.saveId, clubId]
    );
    const opening = await this.readOpening(context, career, clubId);
    if (!opening) throw new Error("FINANCE_OPENING_COULD_NOT_BE_ESTABLISHED");
    return opening;
  }

  async readBalanceCents(context: SaveContext, clubId: string): Promise<string> {
    const value = await this.readReconciliation(context, clubId, 1, 1);
    if (!value) throw new Error("FINANCE_BALANCE_UNAVAILABLE");
    return value.balanceCents;
  }

  async readReconciliation(context: SaveContext, clubId: string, page: number, pageSize: number): Promise<{
    openingBalanceCents: string;
    openingSource: string;
    openingPersisted: boolean;
    netCashMovementsCents: string;
    infrastructureDebtCents: string;
    operationalRevenueCents: string;
    balanceCents: string;
    entriesTotal: string;
    entries: FinanceMovement[];
  } | null> {
    const result = await this.executor.query<ReconciliationRow>(
      `SELECT COALESCE(opening.opening_balance_cents, initial.balance_cents)::text AS opening_balance_cents,
              COALESCE(opening.opening_source,
                CASE WHEN s.world_model = 1 THEN 'snapshot_v1'
                     WHEN club_override.field_overrides ? 'balanceCents' THEN 'legacy_catalog_override'
                     ELSE 'catalog_base_v2' END) AS opening_source,
              (opening.club_id IS NOT NULL) AS opening_persisted,
              COALESCE(movements.cash_delta, 0)::text AS net_cash_movements_cents,
              COALESCE(-movements.debt_delta, 0)::text AS infrastructure_debt_cents,
              COALESCE(-movements.operational_revenue_delta, 0)::text AS operational_revenue_cents,
              (COALESCE(opening.opening_balance_cents, initial.balance_cents)::numeric
                + COALESCE(movements.cash_delta, 0))::text AS balance_cents
         FROM saves s
         LEFT JOIN save_world_clubs snapshot_club
           ON snapshot_club.account_id = s.account_id AND snapshot_club.save_id = s.id
          AND snapshot_club.club_id = $3 AND s.world_model = 1
         LEFT JOIN catalog_world_club_base base_club
           ON base_club.source_sha256 = s.catalog_version_sha256
          AND base_club.projection_version = s.world_base_version
          AND base_club.club_id = $3 AND s.world_model = 2
         LEFT JOIN save_world_club_overrides club_override
           ON club_override.account_id = s.account_id AND club_override.save_id = s.id
          AND club_override.club_id = $3 AND s.world_model = 2
         LEFT JOIN LATERAL (
           SELECT CASE WHEN s.world_model = 1 THEN snapshot_club.balance_cents::numeric
                       WHEN club_override.field_overrides ? 'balanceCents'
                         THEN (club_override.field_overrides->>'balanceCents')::numeric
                       ELSE base_club.balance_cents::numeric END AS balance_cents
         ) initial ON true
         LEFT JOIN save_finance_openings opening
           ON opening.account_id = s.account_id AND opening.save_id = s.id AND opening.club_id = $3
         LEFT JOIN LATERAL (
           SELECT sum(entry.amount_cents) FILTER (WHERE entry.account_code = 'cash') AS cash_delta,
                  sum(entry.amount_cents) FILTER (WHERE entry.account_code = 'infrastructure_debt') AS debt_delta,
                  sum(entry.amount_cents) FILTER (WHERE entry.account_code = 'operational_revenue') AS operational_revenue_delta
             FROM save_finance_entries entry
            WHERE entry.account_id = s.account_id AND entry.save_id = s.id AND entry.club_id = $3
         ) movements ON true
        WHERE s.account_id = $1 AND s.id = $2 AND s.lifecycle_state = 'ready'
          AND initial.balance_cents IS NOT NULL`,
      [context.accountId, context.saveId, clubId]
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      openingBalanceCents: row.opening_balance_cents,
      openingSource: row.opening_source,
      openingPersisted: row.opening_persisted,
      netCashMovementsCents: row.net_cash_movements_cents,
      infrastructureDebtCents: row.infrastructure_debt_cents,
      operationalRevenueCents: row.operational_revenue_cents,
      balanceCents: row.balance_cents,
      ...await this.readHistory(context, clubId, page, pageSize)
    };
  }

  async findByOrigin(context: SaveContext, sourceType: string, sourceId: string): Promise<FinanceStoredTransaction | null> {
    const result = await this.executor.query<TransactionRow>(
      `SELECT transaction_id, transaction_type, game_date::text, amount_cents::text,
              currency, source_type, source_id, source_fingerprint, original_transaction_id, event_id
         FROM save_finance_transactions
        WHERE account_id = $1 AND save_id = $2 AND source_type = $3 AND source_id = $4`,
      [context.accountId, context.saveId, sourceType, sourceId]
    );
    const row = result.rows[0];
    return row ? this.toStoredTransaction(context, row) : null;
  }

  async findTransaction(context: SaveContext, transactionId: string): Promise<FinanceStoredTransaction | null> {
    const result = await this.executor.query<TransactionRow>(
      `SELECT transaction_id, transaction_type, game_date::text, amount_cents::text,
              currency, source_type, source_id, source_fingerprint, original_transaction_id, event_id
         FROM save_finance_transactions
        WHERE account_id = $1 AND save_id = $2 AND transaction_id = $3`,
      [context.accountId, context.saveId, transactionId]
    );
    const row = result.rows[0];
    return row ? this.toStoredTransaction(context, row) : null;
  }

  async insertTransaction(context: SaveContext, transaction: FinanceNewTransaction): Promise<void> {
    await this.executor.query(
      `INSERT INTO save_finance_transactions (
         transaction_id, account_id, save_id, source_sha256, transaction_type,
         game_date, amount_cents, source_type, source_id, source_fingerprint,
         original_transaction_id, command_id, event_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [transaction.transactionId, context.accountId, context.saveId, transaction.sourceSha256,
       transaction.type, transaction.gameDate, transaction.amountCents, transaction.sourceType,
       transaction.sourceId, transaction.sourceFingerprint, transaction.originalTransactionId,
       transaction.commandId, transaction.eventId]
    );
  }

  async insertEntry(context: SaveContext, entry: FinanceNewEntry): Promise<void> {
    await this.executor.query(
      `INSERT INTO save_finance_entries (
         account_id, save_id, transaction_id, source_sha256, entry_number,
         club_id, account_code, amount_cents, counterparty_club_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [context.accountId, context.saveId, entry.transactionId, entry.sourceSha256,
       entry.entryNumber, entry.clubId, entry.accountCode, entry.amountCents,
       entry.counterpartyClubId]
    );
  }

  private async toStoredTransaction(context: SaveContext, row: TransactionRow): Promise<FinanceStoredTransaction> {
    const entries = await this.executor.query<EntryRow>(
      `SELECT entry_number, club_id, account_code, amount_cents::text, counterparty_club_id
         FROM save_finance_entries
        WHERE account_id = $1 AND save_id = $2 AND transaction_id = $3
        ORDER BY entry_number`,
      [context.accountId, context.saveId, row.transaction_id]
    );
    return {
      transactionId: row.transaction_id,
      type: row.transaction_type,
      gameDate: row.game_date,
      amountCents: row.amount_cents,
      currency: row.currency,
      sourceType: row.source_type,
      sourceId: row.source_id,
      originalTransactionId: row.original_transaction_id,
      eventId: row.event_id,
      fingerprint: row.source_fingerprint,
      entries: entries.rows.map(toMovementEntry)
    };
  }

  private async readHistory(context: SaveContext, clubId: string, page: number, pageSize: number): Promise<{
    entriesTotal: string;
    entries: FinanceMovement[];
  }> {
    const count = await this.executor.query<{ entries_total: string }>(
      `SELECT count(*)::text AS entries_total
         FROM save_finance_transactions tx
        WHERE tx.account_id = $1 AND tx.save_id = $2
          AND EXISTS (
            SELECT 1 FROM save_finance_entries club_entry
             WHERE club_entry.account_id = tx.account_id AND club_entry.save_id = tx.save_id
               AND club_entry.transaction_id = tx.transaction_id AND club_entry.club_id = $3
          )`,
      [context.accountId, context.saveId, clubId]
    );
    const result = await this.executor.query<{ movement: MovementJsonRow }>(
      `SELECT jsonb_build_object(
                'transactionId', tx.transaction_id,
                'type', tx.transaction_type,
                'gameDate', tx.game_date::text,
                'amountCents', tx.amount_cents::text,
                'currency', tx.currency,
                'sourceType', tx.source_type,
                'sourceId', tx.source_id,
                'originalTransactionId', tx.original_transaction_id,
                'eventId', tx.event_id,
                'entries', jsonb_agg(jsonb_build_object(
                  'entryNumber', entry.entry_number,
                  'clubId', entry.club_id,
                  'accountCode', entry.account_code,
                  'amountCents', entry.amount_cents::text,
                  'counterpartyClubId', entry.counterparty_club_id
                ) ORDER BY entry.entry_number)
              ) AS movement
         FROM save_finance_transactions tx
         JOIN save_finance_entries entry
           ON entry.account_id = tx.account_id AND entry.save_id = tx.save_id
          AND entry.transaction_id = tx.transaction_id
        WHERE tx.account_id = $1 AND tx.save_id = $2
          AND EXISTS (
            SELECT 1 FROM save_finance_entries club_entry
             WHERE club_entry.account_id = tx.account_id AND club_entry.save_id = tx.save_id
               AND club_entry.transaction_id = tx.transaction_id AND club_entry.club_id = $3
          )
        GROUP BY tx.transaction_id
        ORDER BY tx.game_date DESC, tx.recorded_at DESC, tx.transaction_id
        LIMIT $4 OFFSET $5`,
      [context.accountId, context.saveId, clubId, pageSize, (page - 1) * pageSize]
    );
    return {
      entriesTotal: count.rows[0]?.entries_total ?? "0",
      entries: result.rows.map((row) => row.movement)
    };
  }
}

function toMovementEntry(row: EntryRow) {
  return {
    entryNumber: row.entry_number,
    clubId: row.club_id,
    accountCode: row.account_code,
    amountCents: row.amount_cents,
    counterpartyClubId: row.counterparty_club_id
  };
}
