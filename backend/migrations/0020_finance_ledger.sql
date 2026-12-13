CREATE TABLE save_finance_openings (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  club_id text NOT NULL,
  opening_balance_cents bigint NOT NULL,
  opening_source text NOT NULL CHECK (opening_source IN (
    'snapshot_v1',
    'legacy_snapshot_transition',
    'catalog_base_v2',
    'legacy_catalog_override_transition',
    'legacy_catalog_override'
  )),
  source_reference jsonb NOT NULL CHECK (jsonb_typeof(source_reference) = 'object'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, club_id),
  FOREIGN KEY (account_id, save_id)
    REFERENCES saves (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE RESTRICT
);

CREATE TABLE save_finance_transactions (
  transaction_id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN (
    'club_transfer', 'movement_reversal', 'infrastructure_financing'
  )),
  game_date date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
  source_type text NOT NULL CHECK (length(btrim(source_type)) BETWEEN 1 AND 100),
  source_id text NOT NULL CHECK (length(btrim(source_id)) BETWEEN 1 AND 200),
  source_fingerprint text NOT NULL CHECK (source_fingerprint ~ '^[0-9a-f]{64}$'),
  original_transaction_id uuid,
  command_id uuid NOT NULL,
  event_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (account_id, save_id, transaction_id, source_sha256),
  UNIQUE (account_id, save_id, source_type, source_id),
  UNIQUE (account_id, save_id, event_id),
  FOREIGN KEY (account_id, save_id)
    REFERENCES saves (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256)
    REFERENCES catalog_import_versions (source_sha256) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, save_id, command_id)
    REFERENCES command_receipts (account_id, save_id, command_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, save_id, event_id)
    REFERENCES events (account_id, save_id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, save_id, original_transaction_id, source_sha256)
    REFERENCES save_finance_transactions (account_id, save_id, transaction_id, source_sha256)
    ON DELETE CASCADE,
  CHECK (
    (transaction_type = 'movement_reversal') = (original_transaction_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX save_finance_single_full_reversal_idx
  ON save_finance_transactions (account_id, save_id, original_transaction_id)
  WHERE original_transaction_id IS NOT NULL;

CREATE TABLE save_finance_entries (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  entry_number smallint NOT NULL CHECK (entry_number BETWEEN 1 AND 20),
  club_id text NOT NULL,
  account_code text NOT NULL CHECK (account_code IN (
    'cash', 'infrastructure_debt', 'operational_revenue'
  )),
  amount_cents bigint NOT NULL CHECK (amount_cents <> 0),
  counterparty_club_id text,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, transaction_id, entry_number),
  FOREIGN KEY (account_id, save_id, transaction_id, source_sha256)
    REFERENCES save_finance_transactions (account_id, save_id, transaction_id, source_sha256)
    ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, save_id, club_id)
    REFERENCES save_finance_openings (account_id, save_id, club_id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, counterparty_club_id)
    REFERENCES catalog_clubs (source_sha256, id) ON DELETE RESTRICT
);

CREATE INDEX save_finance_entries_club_account_idx
  ON save_finance_entries (account_id, save_id, club_id, account_code, transaction_id);

CREATE FUNCTION validate_save_finance_transaction() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  tx save_finance_transactions%ROWTYPE;
  entry_count integer;
  total_cents numeric;
  cash_count integer;
  debt_count integer;
  reciprocal_count integer;
  mirrored_count integer;
BEGIN
  SELECT * INTO tx FROM save_finance_transactions
   WHERE account_id = NEW.account_id AND save_id = NEW.save_id
     AND transaction_id = NEW.transaction_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'finance transaction header is missing' USING ERRCODE = '23514';
  END IF;

  SELECT count(*), COALESCE(sum(amount_cents), 0)
    INTO entry_count, total_cents
    FROM save_finance_entries
   WHERE account_id = tx.account_id AND save_id = tx.save_id
     AND transaction_id = tx.transaction_id;
  IF entry_count < 2 OR total_cents <> 0 THEN
    RAISE EXCEPTION 'finance transaction postings must balance to zero' USING ERRCODE = '23514';
  END IF;

  IF tx.transaction_type = 'club_transfer' THEN
    SELECT count(*) FILTER (WHERE account_code = 'cash'),
           count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = -tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'cash' AND counterparty_club_id IS NOT NULL)
      INTO cash_count, debt_count, mirrored_count, reciprocal_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF entry_count <> 2 OR cash_count <> 2 OR debt_count <> 1
       OR mirrored_count <> 1 OR reciprocal_count <> 2
       OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
            WHERE account_id = tx.account_id AND save_id = tx.save_id
              AND transaction_id = tx.transaction_id) <> 2
       OR EXISTS (
         SELECT 1 FROM save_finance_entries debit
          WHERE debit.account_id = tx.account_id AND debit.save_id = tx.save_id
            AND debit.transaction_id = tx.transaction_id
            AND NOT EXISTS (
              SELECT 1 FROM save_finance_entries credit
               WHERE credit.account_id = debit.account_id AND credit.save_id = debit.save_id
                 AND credit.transaction_id = debit.transaction_id
                 AND credit.club_id = debit.counterparty_club_id
                 AND credit.counterparty_club_id = debit.club_id
            )
       ) THEN
      RAISE EXCEPTION 'club transfer postings do not match both clubs and the transfer amount' USING ERRCODE = '23514';
    END IF;
  ELSIF tx.transaction_type = 'infrastructure_financing' THEN
    SELECT count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'infrastructure_debt' AND amount_cents = -tx.amount_cents)
      INTO cash_count, debt_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF entry_count <> 2 OR cash_count <> 1 OR debt_count <> 1
       OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
            WHERE account_id = tx.account_id AND save_id = tx.save_id
              AND transaction_id = tx.transaction_id) <> 1
       OR EXISTS (SELECT 1 FROM save_finance_entries WHERE account_id = tx.account_id
                   AND save_id = tx.save_id AND transaction_id = tx.transaction_id
                   AND (counterparty_club_id IS NOT NULL OR account_code NOT IN ('cash','infrastructure_debt'))) THEN
      RAISE EXCEPTION 'infrastructure financing must pair cash with debt for one club' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT count(*) INTO mirrored_count
      FROM (
        (SELECT entry_number, club_id, account_code, -amount_cents AS amount_cents, counterparty_club_id
           FROM save_finance_entries
          WHERE account_id = tx.account_id AND save_id = tx.save_id
            AND transaction_id = tx.original_transaction_id
         EXCEPT
         SELECT entry_number, club_id, account_code, amount_cents, counterparty_club_id
           FROM save_finance_entries
          WHERE account_id = tx.account_id AND save_id = tx.save_id
            AND transaction_id = tx.transaction_id)
        UNION ALL
        (SELECT entry_number, club_id, account_code, amount_cents, counterparty_club_id
           FROM save_finance_entries
          WHERE account_id = tx.account_id AND save_id = tx.save_id
            AND transaction_id = tx.transaction_id
         EXCEPT
         SELECT entry_number, club_id, account_code, -amount_cents AS amount_cents, counterparty_club_id
           FROM save_finance_entries
          WHERE account_id = tx.account_id AND save_id = tx.save_id
            AND transaction_id = tx.original_transaction_id)
      ) AS differences;
    IF tx.original_transaction_id IS NULL OR tx.amount_cents IS DISTINCT FROM
       (SELECT amount_cents FROM save_finance_transactions
         WHERE account_id = tx.account_id AND save_id = tx.save_id
           AND transaction_id = tx.original_transaction_id)
       OR mirrored_count <> 0 THEN
      RAISE EXCEPTION 'reversal postings must exactly negate the original transaction' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER save_finance_transaction_header_balanced
  AFTER INSERT ON save_finance_transactions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_save_finance_transaction();

CREATE CONSTRAINT TRIGGER save_finance_entries_balanced
  AFTER INSERT ON save_finance_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_save_finance_transaction();

-- Transition already-materialized snapshot cash and explicit prepared-world overrides exactly once.
INSERT INTO save_finance_openings (
  account_id, save_id, source_sha256, club_id, opening_balance_cents,
  opening_source, source_reference
)
SELECT world_club.account_id, world_club.save_id, world_club.source_sha256,
       world_club.club_id, world_club.balance_cents,
       'legacy_snapshot_transition',
       jsonb_build_object('worldModel', 1, 'transition', '0020_finance_ledger',
                          'catalogVersion', save.catalog_version_sha256)
  FROM save_world_clubs AS world_club
  JOIN saves AS save ON save.account_id = world_club.account_id AND save.id = world_club.save_id
 WHERE save.world_model = 1
ON CONFLICT (account_id, save_id, club_id) DO NOTHING;

INSERT INTO save_finance_openings (
  account_id, save_id, source_sha256, club_id, opening_balance_cents,
  opening_source, source_reference
)
SELECT override.account_id, override.save_id, save.catalog_version_sha256,
       override.club_id, (override.field_overrides->>'balanceCents')::bigint,
       'legacy_catalog_override_transition',
       jsonb_build_object('worldModel', 2, 'transition', '0020_finance_ledger',
                          'catalogVersion', save.catalog_version_sha256,
                          'worldBaseVersion', save.world_base_version,
                          'field', 'balanceCents')
  FROM save_world_club_overrides AS override
  JOIN saves AS save ON save.account_id = override.account_id AND save.id = override.save_id
 WHERE save.world_model = 2 AND override.field_overrides ? 'balanceCents'
ON CONFLICT (account_id, save_id, club_id) DO NOTHING;

REVOKE UPDATE, DELETE, TRUNCATE ON save_finance_openings,
  save_finance_transactions, save_finance_entries FROM futebas_app;
GRANT SELECT, INSERT ON save_finance_openings,
  save_finance_transactions, save_finance_entries TO futebas_app;
REVOKE ALL ON FUNCTION validate_save_finance_transaction() FROM PUBLIC, futebas_app;
