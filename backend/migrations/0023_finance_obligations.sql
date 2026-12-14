ALTER TABLE save_finance_transactions
  DROP CONSTRAINT save_finance_transactions_transaction_type_check;
ALTER TABLE save_finance_transactions
  ADD CONSTRAINT save_finance_transactions_transaction_type_check
  CHECK (transaction_type IN (
    'club_transfer', 'movement_reversal', 'infrastructure_financing',
    'obligation_payment', 'obligation_receipt'
  ));

ALTER TABLE save_finance_entries
  DROP CONSTRAINT save_finance_entries_account_code_check;
ALTER TABLE save_finance_entries
  ADD CONSTRAINT save_finance_entries_account_code_check
  CHECK (account_code IN (
    'cash', 'infrastructure_debt', 'operational_revenue', 'operational_expense'
  ));

CREATE OR REPLACE FUNCTION validate_save_finance_transaction() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  tx save_finance_transactions%ROWTYPE;
  entry_count integer;
  total_cents numeric;
  cash_count integer;
  positive_cash_count integer;
  negative_cash_count integer;
  expense_count integer;
  revenue_count integer;
  counterpart_count integer;
  mismatch_count integer;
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
      INTO cash_count, positive_cash_count, negative_cash_count, counterpart_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF entry_count <> 2 OR cash_count <> 2 OR positive_cash_count <> 1 OR negative_cash_count <> 1
       OR counterpart_count <> 2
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
                 AND credit.amount_cents = -debit.amount_cents
            )
       ) THEN
      RAISE EXCEPTION 'club transfer postings do not match both clubs and the transfer amount' USING ERRCODE = '23514';
    END IF;
  ELSIF tx.transaction_type = 'infrastructure_financing' THEN
    SELECT count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'infrastructure_debt' AND amount_cents = -tx.amount_cents)
      INTO positive_cash_count, negative_cash_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF entry_count <> 2 OR positive_cash_count <> 1 OR negative_cash_count <> 1
       OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
            WHERE account_id = tx.account_id AND save_id = tx.save_id
              AND transaction_id = tx.transaction_id) <> 1
       OR EXISTS (SELECT 1 FROM save_finance_entries WHERE account_id = tx.account_id
                   AND save_id = tx.save_id AND transaction_id = tx.transaction_id
                   AND (counterparty_club_id IS NOT NULL OR account_code NOT IN ('cash','infrastructure_debt'))) THEN
      RAISE EXCEPTION 'infrastructure financing must pair cash with debt for one club' USING ERRCODE = '23514';
    END IF;
  ELSIF tx.transaction_type = 'obligation_payment' THEN
    SELECT count(*) FILTER (WHERE account_code = 'cash'),
           count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = -tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'operational_expense' AND amount_cents = tx.amount_cents),
           count(*) FILTER (WHERE counterparty_club_id IS NOT NULL)
      INTO cash_count, negative_cash_count, expense_count, counterpart_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF counterpart_count = 2 THEN
      SELECT count(*) INTO mismatch_count
        FROM save_finance_entries debit
       WHERE debit.account_id = tx.account_id AND debit.save_id = tx.save_id
         AND debit.transaction_id = tx.transaction_id
         AND (debit.account_code <> 'cash' OR debit.amount_cents <> -tx.amount_cents
           OR NOT EXISTS (SELECT 1 FROM save_finance_entries credit
                           WHERE credit.account_id = debit.account_id AND credit.save_id = debit.save_id
                             AND credit.transaction_id = debit.transaction_id
                             AND credit.club_id = debit.counterparty_club_id
                             AND credit.counterparty_club_id = debit.club_id
                             AND credit.account_code = 'cash' AND credit.amount_cents = tx.amount_cents));
      IF entry_count <> 2 OR cash_count <> 2 OR negative_cash_count <> 1 OR mismatch_count <> 0
         OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
              WHERE account_id = tx.account_id AND save_id = tx.save_id
                AND transaction_id = tx.transaction_id) <> 2 THEN
        RAISE EXCEPTION 'club obligation payment postings must transfer cash between both clubs' USING ERRCODE = '23514';
      END IF;
    ELSIF entry_count <> 2 OR cash_count <> 1 OR negative_cash_count <> 1 OR expense_count <> 1
       OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
            WHERE account_id = tx.account_id AND save_id = tx.save_id
              AND transaction_id = tx.transaction_id) <> 1
       OR EXISTS (SELECT 1 FROM save_finance_entries WHERE account_id = tx.account_id
                   AND save_id = tx.save_id AND transaction_id = tx.transaction_id
                   AND counterparty_club_id IS NOT NULL) THEN
      RAISE EXCEPTION 'external obligation payment must pair cash with an operating expense' USING ERRCODE = '23514';
    END IF;
  ELSIF tx.transaction_type = 'obligation_receipt' THEN
    SELECT count(*) FILTER (WHERE account_code = 'cash'),
           count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'operational_revenue' AND amount_cents = -tx.amount_cents),
           count(*) FILTER (WHERE counterparty_club_id IS NOT NULL)
      INTO cash_count, positive_cash_count, revenue_count, counterpart_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF counterpart_count = 2 THEN
      SELECT count(*) INTO mismatch_count
        FROM save_finance_entries credit
       WHERE credit.account_id = tx.account_id AND credit.save_id = tx.save_id
         AND credit.transaction_id = tx.transaction_id
         AND (credit.account_code <> 'cash' OR credit.amount_cents <> tx.amount_cents
           OR NOT EXISTS (SELECT 1 FROM save_finance_entries debit
                           WHERE debit.account_id = credit.account_id AND debit.save_id = credit.save_id
                             AND debit.transaction_id = credit.transaction_id
                             AND debit.club_id = credit.counterparty_club_id
                             AND debit.counterparty_club_id = credit.club_id
                             AND debit.account_code = 'cash' AND debit.amount_cents = -tx.amount_cents));
      IF entry_count <> 2 OR cash_count <> 2 OR positive_cash_count <> 1 OR mismatch_count <> 0
         OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
              WHERE account_id = tx.account_id AND save_id = tx.save_id
                AND transaction_id = tx.transaction_id) <> 2 THEN
        RAISE EXCEPTION 'club obligation receipt postings must transfer cash between both clubs' USING ERRCODE = '23514';
      END IF;
    ELSIF entry_count <> 2 OR cash_count <> 1 OR positive_cash_count <> 1 OR revenue_count <> 1
       OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
            WHERE account_id = tx.account_id AND save_id = tx.save_id
              AND transaction_id = tx.transaction_id) <> 1
       OR EXISTS (SELECT 1 FROM save_finance_entries WHERE account_id = tx.account_id
                   AND save_id = tx.save_id AND transaction_id = tx.transaction_id
                   AND counterparty_club_id IS NOT NULL) THEN
      RAISE EXCEPTION 'external obligation receipt must pair cash with earned operating revenue' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT count(*) INTO mismatch_count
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
       OR mismatch_count <> 0 THEN
      RAISE EXCEPTION 'reversal postings must exactly negate the original transaction' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TABLE save_finance_obligations (
  obligation_id uuid PRIMARY KEY,
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  club_id text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('payable','receivable')),
  counterparty_type text NOT NULL CHECK (counterparty_type IN ('club','person','organization')),
  counterparty_id text,
  counterparty_name text NOT NULL CHECK (length(btrim(counterparty_name)) BETWEEN 1 AND 200),
  beneficiary_id text NOT NULL CHECK (length(btrim(beneficiary_id)) BETWEEN 1 AND 200),
  beneficiary_name text NOT NULL CHECK (length(btrim(beneficiary_name)) BETWEEN 1 AND 200),
  beneficiary_sort_key text NOT NULL,
  category text NOT NULL CHECK (length(btrim(category)) BETWEEN 1 AND 100),
  source_type text NOT NULL CHECK (length(btrim(source_type)) BETWEEN 1 AND 100),
  source_id text NOT NULL CHECK (length(btrim(source_id)) BETWEEN 1 AND 200),
  installment_number smallint NOT NULL CHECK (installment_number BETWEEN 1 AND 32767),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
  due_date date NOT NULL,
  origin_fingerprint text NOT NULL CHECK (origin_fingerprint ~ '^[0-9a-f]{64}$'),
  state text NOT NULL DEFAULT 'scheduled' CHECK (state IN ('scheduled','overdue','settled')),
  created_game_date date NOT NULL,
  created_by_type text NOT NULL CHECK (created_by_type IN ('account','system')),
  created_by_id text NOT NULL CHECK (length(btrim(created_by_id)) BETWEEN 1 AND 200),
  created_event_id uuid NOT NULL,
  settled_game_date date,
  settled_by_type text CHECK (settled_by_type IN ('account','system')),
  settled_by_id text,
  settlement_transaction_id uuid,
  settlement_event_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  settled_at timestamptz,
  UNIQUE (account_id, save_id, obligation_id, source_sha256),
  UNIQUE (account_id, save_id, source_type, source_id, installment_number),
  UNIQUE (account_id, save_id, settlement_transaction_id),
  UNIQUE (account_id, save_id, settlement_event_id),
  FOREIGN KEY (account_id, save_id) REFERENCES saves (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256) REFERENCES catalog_import_versions (source_sha256) ON DELETE RESTRICT,
  FOREIGN KEY (source_sha256, club_id) REFERENCES catalog_clubs (source_sha256, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, save_id, club_id) REFERENCES save_finance_openings (account_id, save_id, club_id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, counterparty_id) REFERENCES catalog_clubs (source_sha256, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, save_id, counterparty_id) REFERENCES save_finance_openings (account_id, save_id, club_id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, save_id, created_event_id) REFERENCES events (account_id, save_id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, save_id, settlement_transaction_id, source_sha256)
    REFERENCES save_finance_transactions (account_id, save_id, transaction_id, source_sha256) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, save_id, settlement_event_id) REFERENCES events (account_id, save_id, event_id) ON DELETE RESTRICT,
  CHECK ((counterparty_type = 'club') = (counterparty_id IS NOT NULL)),
  CHECK (
    (state = 'settled' AND settled_game_date IS NOT NULL AND settled_by_type IS NOT NULL
      AND settled_by_id IS NOT NULL AND settlement_transaction_id IS NOT NULL
      AND settlement_event_id IS NOT NULL AND settled_at IS NOT NULL)
    OR (state <> 'settled' AND settled_game_date IS NULL AND settled_by_type IS NULL
      AND settled_by_id IS NULL AND settlement_transaction_id IS NULL
      AND settlement_event_id IS NULL AND settled_at IS NULL)
  )
);

CREATE INDEX save_finance_obligations_agenda_idx
  ON save_finance_obligations (account_id, save_id, club_id, due_date, state, category);
CREATE INDEX save_finance_obligations_due_idx
  ON save_finance_obligations (account_id, save_id, due_date, obligation_id)
  WHERE state = 'scheduled';
CREATE INDEX save_finance_obligations_counterparty_idx
  ON save_finance_obligations (account_id, save_id, counterparty_id, due_date, state)
  WHERE counterparty_type = 'club';

CREATE TABLE save_finance_obligation_alerts (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  club_id text NOT NULL,
  game_date date NOT NULL,
  due_cents bigint NOT NULL CHECK (due_cents >= 0),
  cash_cents bigint NOT NULL CHECK (cash_cents >= 0),
  shortfall_cents bigint NOT NULL CHECK (shortfall_cents >= 0),
  state text NOT NULL CHECK (state IN ('open','cleared')),
  event_id uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, save_id, club_id, game_date),
  FOREIGN KEY (account_id, save_id) REFERENCES saves (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, save_id, club_id) REFERENCES save_finance_openings (account_id, save_id, club_id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, save_id, event_id) REFERENCES events (account_id, save_id, event_id) ON DELETE RESTRICT,
  CHECK ((state = 'open' AND due_cents > 0) OR (state = 'cleared' AND due_cents = 0 AND shortfall_cents = 0))
);

CREATE FUNCTION protect_save_finance_obligation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'finance obligations are retained for audit' USING ERRCODE = '55000';
  END IF;
  IF ROW(NEW.obligation_id, NEW.account_id, NEW.save_id, NEW.source_sha256, NEW.club_id,
         NEW.direction, NEW.counterparty_type, NEW.counterparty_id, NEW.counterparty_name,
         NEW.beneficiary_id, NEW.beneficiary_name, NEW.beneficiary_sort_key, NEW.category,
         NEW.source_type, NEW.source_id, NEW.installment_number, NEW.amount_cents, NEW.currency,
         NEW.due_date, NEW.origin_fingerprint, NEW.created_game_date, NEW.created_by_type,
         NEW.created_by_id, NEW.created_event_id, NEW.recorded_at)
     IS DISTINCT FROM
     ROW(OLD.obligation_id, OLD.account_id, OLD.save_id, OLD.source_sha256, OLD.club_id,
         OLD.direction, OLD.counterparty_type, OLD.counterparty_id, OLD.counterparty_name,
         OLD.beneficiary_id, OLD.beneficiary_name, OLD.beneficiary_sort_key, OLD.category,
         OLD.source_type, OLD.source_id, OLD.installment_number, OLD.amount_cents, OLD.currency,
         OLD.due_date, OLD.origin_fingerprint, OLD.created_game_date, OLD.created_by_type,
         OLD.created_by_id, OLD.created_event_id, OLD.recorded_at) THEN
    RAISE EXCEPTION 'finance obligation terms and origin are immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.state = 'settled' OR (OLD.state = 'overdue' AND NEW.state <> 'settled')
     OR (OLD.state = 'scheduled' AND NEW.state NOT IN ('overdue','settled')) THEN
    RAISE EXCEPTION 'finance obligation state transition is invalid' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER save_finance_obligation_immutable
  BEFORE UPDATE OR DELETE ON save_finance_obligations
  FOR EACH ROW EXECUTE FUNCTION protect_save_finance_obligation();

CREATE FUNCTION validate_settled_finance_obligation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  obligation save_finance_obligations%ROWTYPE;
  tx save_finance_transactions%ROWTYPE;
  recorded_event_type text;
  event_payload jsonb;
  expected_type text;
  expected_payer text;
  expected_recipient text;
  posting_count integer;
BEGIN
  SELECT * INTO obligation FROM save_finance_obligations
   WHERE account_id = NEW.account_id AND save_id = NEW.save_id AND obligation_id = NEW.obligation_id;
  SELECT e.event_type, e.payload INTO recorded_event_type, event_payload
    FROM events e
   WHERE e.account_id = obligation.account_id AND e.save_id = obligation.save_id
     AND e.event_id = obligation.created_event_id;
  IF NOT FOUND OR recorded_event_type <> 'finance.obligation-recorded'
     OR event_payload->>'obligationId' <> obligation.obligation_id::text
     OR event_payload->>'sourceType' <> obligation.source_type
     OR event_payload->>'sourceId' <> obligation.source_id
     OR event_payload->>'installmentNumber' <> obligation.installment_number::text
     OR event_payload->>'amountCents' <> obligation.amount_cents::text
     OR NOT EXISTS (SELECT 1 FROM event_outbox o WHERE o.account_id=obligation.account_id
                      AND o.save_id=obligation.save_id AND o.event_id=obligation.created_event_id) THEN
    RAISE EXCEPTION 'finance obligation does not match its recorded event and outbox' USING ERRCODE = '23514';
  END IF;
  IF obligation.state <> 'settled' THEN RETURN NULL; END IF;
  SELECT * INTO tx FROM save_finance_transactions
   WHERE account_id = obligation.account_id AND save_id = obligation.save_id
     AND transaction_id = obligation.settlement_transaction_id;
  expected_type := CASE WHEN obligation.direction = 'payable' THEN 'obligation_payment' ELSE 'obligation_receipt' END;
  IF NOT FOUND OR tx.transaction_type <> expected_type OR tx.amount_cents <> obligation.amount_cents
     OR tx.game_date <> obligation.settled_game_date OR tx.source_type <> 'finance.obligation-settlement'
     OR tx.source_id <> obligation.obligation_id::text OR tx.event_id <> obligation.settlement_event_id THEN
    RAISE EXCEPTION 'settled finance obligation does not match its ledger transaction' USING ERRCODE = '23514';
  END IF;
  expected_payer := CASE WHEN obligation.direction='payable' THEN obligation.club_id ELSE obligation.counterparty_id END;
  expected_recipient := CASE WHEN obligation.direction='payable' THEN obligation.counterparty_id ELSE obligation.club_id END;
  IF obligation.counterparty_type='club' THEN
    SELECT count(*) INTO posting_count FROM save_finance_entries e
     WHERE e.account_id=obligation.account_id AND e.save_id=obligation.save_id
       AND e.transaction_id=obligation.settlement_transaction_id AND e.account_code='cash'
       AND ((e.club_id=expected_payer AND e.amount_cents=-obligation.amount_cents
              AND e.counterparty_club_id=expected_recipient)
         OR (e.club_id=expected_recipient AND e.amount_cents=obligation.amount_cents
              AND e.counterparty_club_id=expected_payer));
    IF posting_count <> 2 THEN
      RAISE EXCEPTION 'club obligation settlement does not match its payer and recipient' USING ERRCODE = '23514';
    END IF;
  ELSIF obligation.direction='payable' THEN
    SELECT count(*) INTO posting_count FROM save_finance_entries e
     WHERE e.account_id=obligation.account_id AND e.save_id=obligation.save_id
       AND e.transaction_id=obligation.settlement_transaction_id AND e.club_id=obligation.club_id
       AND e.counterparty_club_id IS NULL
       AND ((e.account_code='cash' AND e.amount_cents=-obligation.amount_cents)
         OR (e.account_code='operational_expense' AND e.amount_cents=obligation.amount_cents));
    IF posting_count <> 2 THEN
      RAISE EXCEPTION 'external obligation payment does not match its cash and expense legs' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT count(*) INTO posting_count FROM save_finance_entries e
     WHERE e.account_id=obligation.account_id AND e.save_id=obligation.save_id
       AND e.transaction_id=obligation.settlement_transaction_id AND e.club_id=obligation.club_id
       AND e.counterparty_club_id IS NULL
       AND ((e.account_code='cash' AND e.amount_cents=obligation.amount_cents)
         OR (e.account_code='operational_revenue' AND e.amount_cents=-obligation.amount_cents));
    IF posting_count <> 2 THEN
      RAISE EXCEPTION 'external obligation receipt does not match its cash and revenue legs' USING ERRCODE = '23514';
    END IF;
  END IF;
  SELECT e.event_type, e.payload INTO recorded_event_type, event_payload FROM events e
   WHERE account_id = obligation.account_id AND save_id = obligation.save_id
     AND event_id = obligation.settlement_event_id;
  IF NOT FOUND OR recorded_event_type <> 'finance.obligation-settled'
     OR event_payload->>'obligationId' <> obligation.obligation_id::text
     OR event_payload->>'transactionId' <> obligation.settlement_transaction_id::text
     OR event_payload->>'amountCents' <> obligation.amount_cents::text
     OR event_payload->>'direction' <> obligation.direction
     OR event_payload->>'settledGameDate' <> obligation.settled_game_date::text
     OR event_payload->>'payerClubId' IS DISTINCT FROM expected_payer
     OR event_payload->>'recipientClubId' IS DISTINCT FROM expected_recipient
     OR NOT EXISTS (SELECT 1 FROM event_outbox o WHERE o.account_id=obligation.account_id
                      AND o.save_id=obligation.save_id AND o.event_id=obligation.settlement_event_id) THEN
    RAISE EXCEPTION 'settled finance obligation does not match its event' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER save_finance_obligation_settlement_consistent
  AFTER INSERT OR UPDATE ON save_finance_obligations
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_settled_finance_obligation();

CREATE FUNCTION protect_settled_obligation_reversal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.transaction_type='movement_reversal' AND EXISTS (
    SELECT 1 FROM save_finance_obligations
     WHERE account_id=NEW.account_id AND save_id=NEW.save_id
       AND settlement_transaction_id=NEW.original_transaction_id
  ) THEN
    RAISE EXCEPTION 'settled obligation transactions cannot be reversed without reversing the obligation' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER save_finance_obligation_reversal_guard
  BEFORE INSERT ON save_finance_transactions
  FOR EACH ROW EXECUTE FUNCTION protect_settled_obligation_reversal();

CREATE FUNCTION validate_finance_obligation_alert() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  alert_event_type text;
  alert_payload jsonb;
BEGIN
  SELECT e.event_type, e.payload INTO alert_event_type, alert_payload FROM events e
   WHERE e.account_id=NEW.account_id AND e.save_id=NEW.save_id AND e.event_id=NEW.event_id;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM event_outbox o WHERE o.account_id=NEW.account_id
                                AND o.save_id=NEW.save_id AND o.event_id=NEW.event_id) THEN
    RAISE EXCEPTION 'finance obligation alert event is missing or not queued' USING ERRCODE = '23514';
  END IF;
  IF NEW.state='open' THEN
    IF alert_event_type NOT IN ('finance.obligation-insufficient-funds','finance.obligation-shortfall-updated')
       OR alert_payload->>'clubId' <> NEW.club_id
       OR alert_payload->>'gameDate' <> NEW.game_date::text
       OR alert_payload->>'dueCents' <> NEW.due_cents::text
       OR alert_payload->>'cashCents' <> NEW.cash_cents::text
       OR alert_payload->>'shortfallCents' <> NEW.shortfall_cents::text THEN
      RAISE EXCEPTION 'open finance obligation alert does not match its event' USING ERRCODE = '23514';
    END IF;
  ELSIF alert_event_type <> 'finance.obligation-alert-cleared'
     OR alert_payload->>'clubId' <> NEW.club_id THEN
    RAISE EXCEPTION 'cleared finance obligation alert does not match its event' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER save_finance_obligation_alert_consistent
  AFTER INSERT OR UPDATE ON save_finance_obligation_alerts
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_finance_obligation_alert();

REVOKE UPDATE, DELETE, TRUNCATE ON save_finance_obligations FROM futebas_app;
GRANT SELECT, INSERT ON save_finance_obligations TO futebas_app;
GRANT UPDATE (state, settled_game_date, settled_by_type, settled_by_id,
              settlement_transaction_id, settlement_event_id, settled_at)
  ON save_finance_obligations TO futebas_app;
REVOKE UPDATE, DELETE, TRUNCATE ON save_finance_obligation_alerts FROM futebas_app;
GRANT SELECT, INSERT ON save_finance_obligation_alerts TO futebas_app;
GRANT UPDATE (due_cents, cash_cents, shortfall_cents, state, event_id, updated_at)
  ON save_finance_obligation_alerts TO futebas_app;
REVOKE ALL ON FUNCTION protect_save_finance_obligation() FROM PUBLIC, futebas_app;
REVOKE ALL ON FUNCTION validate_settled_finance_obligation() FROM PUBLIC, futebas_app;
REVOKE ALL ON FUNCTION protect_settled_obligation_reversal() FROM PUBLIC, futebas_app;
REVOKE ALL ON FUNCTION validate_finance_obligation_alert() FROM PUBLIC, futebas_app;
REVOKE ALL ON FUNCTION validate_save_finance_transaction() FROM PUBLIC, futebas_app;
