-- Close the pre-existing NULL loophole in recorded/settled event payload checks.
-- Preserve the deferred trigger, SQLSTATE, writer coverage and state transitions.
-- Legacy recorded events include clubId; sourceSha256 is absent and is not required here.
CREATE OR REPLACE FUNCTION validate_settled_finance_obligation() RETURNS trigger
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
   WHERE obligation_id = NEW.obligation_id;
  IF NOT FOUND OR obligation.account_id IS DISTINCT FROM NEW.account_id
     OR obligation.save_id IS DISTINCT FROM NEW.save_id THEN
    RAISE EXCEPTION 'finance obligation identity mismatch' USING ERRCODE = '23514';
  END IF;
  SELECT e.event_type, e.payload INTO recorded_event_type, event_payload
    FROM events e
   WHERE e.account_id = obligation.account_id AND e.save_id = obligation.save_id
     AND e.event_id = obligation.created_event_id;
  IF NOT FOUND OR recorded_event_type <> 'finance.obligation-recorded'
     OR event_payload->>'obligationId' IS DISTINCT FROM obligation.obligation_id::text
     OR event_payload->>'sourceType' IS DISTINCT FROM obligation.source_type
     OR event_payload->>'sourceId' IS DISTINCT FROM obligation.source_id
     OR event_payload->>'installmentNumber' IS DISTINCT FROM obligation.installment_number::text
     OR event_payload->>'amountCents' IS DISTINCT FROM obligation.amount_cents::text
     OR event_payload->>'clubId' IS DISTINCT FROM obligation.club_id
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
     OR event_payload->>'obligationId' IS DISTINCT FROM obligation.obligation_id::text
     OR event_payload->>'transactionId' IS DISTINCT FROM obligation.settlement_transaction_id::text
     OR event_payload->>'amountCents' IS DISTINCT FROM obligation.amount_cents::text
     OR event_payload->>'direction' IS DISTINCT FROM obligation.direction
     OR event_payload->>'settledGameDate' IS DISTINCT FROM obligation.settled_game_date::text
     OR NOT (event_payload ? 'payerClubId')
     OR NOT (event_payload ? 'recipientClubId')
     OR event_payload->>'payerClubId' IS DISTINCT FROM expected_payer
     OR event_payload->>'recipientClubId' IS DISTINCT FROM expected_recipient
     OR NOT EXISTS (SELECT 1 FROM event_outbox o WHERE o.account_id=obligation.account_id
                      AND o.save_id=obligation.save_id AND o.event_id=obligation.settlement_event_id) THEN
    RAISE EXCEPTION 'settled finance obligation does not match its event' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
