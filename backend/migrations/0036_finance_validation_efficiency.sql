SET LOCAL lock_timeout = '5s';

-- The queue is transaction-scoped and must be empty while its shape changes.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM finance_validation_queue)
     OR EXISTS (SELECT 1 FROM finance_validation_arm) THEN
    RAISE EXCEPTION 'finance validation queue is not empty';
  END IF;
END $$;

ALTER TABLE finance_validation_queue
  DROP CONSTRAINT finance_validation_queue_kind_check;
ALTER TABLE finance_validation_queue
  ADD CONSTRAINT finance_validation_queue_kind_check
  CHECK (kind IN ('tx','obligation_insert','obligation_update','alert'));
ALTER TABLE finance_validation_queue
  ADD COLUMN alert_club_id text,
  ADD COLUMN alert_game_date date;
ALTER TABLE finance_validation_queue
  ADD CONSTRAINT finance_validation_alert_key_check CHECK (
    (kind='alert' AND alert_club_id IS NOT NULL AND alert_game_date IS NOT NULL)
    OR (kind<>'alert' AND alert_club_id IS NULL AND alert_game_date IS NULL)
  );

CREATE OR REPLACE FUNCTION queue_finance_obligation_validation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO finance_validation_queue(xid,kind,account_id,save_id,key)
    SELECT pg_current_xact_id(),
           CASE WHEN TG_OP='INSERT' THEN 'obligation_insert' ELSE 'obligation_update' END,
           account_id,save_id,obligation_id::text FROM changed_rows
    ON CONFLICT DO NOTHING;
  INSERT INTO finance_validation_arm(xid)
    SELECT pg_current_xact_id() FROM changed_rows LIMIT 1 ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION queue_finance_alert_validation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO finance_validation_queue(xid,kind,account_id,save_id,key,alert_club_id,alert_game_date)
    SELECT pg_current_xact_id(),'alert',account_id,save_id,
           club_id || '|' || game_date::text,club_id,game_date FROM changed_rows
    ON CONFLICT DO NOTHING;
  INSERT INTO finance_validation_arm(xid)
    SELECT pg_current_xact_id() FROM changed_rows LIMIT 1 ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;

-- The dispatcher updates only these delivery columns. Identity remains immutable
-- even to the table owner, so insert-only creation validation remains durable.
CREATE FUNCTION protect_event_outbox_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF ROW(NEW.event_id,NEW.account_id,NEW.save_id)
       IS DISTINCT FROM ROW(OLD.event_id,OLD.account_id,OLD.save_id) THEN
    RAISE EXCEPTION 'event outbox identity is immutable' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER event_outbox_identity_immutable
  BEFORE UPDATE OF event_id,account_id,save_id ON event_outbox
  FOR EACH ROW EXECUTE FUNCTION protect_event_outbox_identity();
REVOKE UPDATE ON event_outbox FROM futebas_app;
GRANT UPDATE (dispatched_at,attempts) ON event_outbox TO futebas_app;
REVOKE ALL ON FUNCTION protect_event_outbox_identity() FROM PUBLIC, futebas_app;

CREATE OR REPLACE FUNCTION validate_finance_batch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp SET plan_cache_mode = force_custom_plan AS $$
DECLARE
  bad_message text;
  bad_key text;
  tx_keys uuid[];
  obligation_keys uuid[];
  alert_keys text[];
BEGIN
  -- A two-slot pivot is exact because 0032 validated the CHECK and prevents
  -- UPDATE/DELETE of existing headers and entries while the save exists.
  SELECT array_agg(key::uuid) INTO tx_keys FROM finance_validation_queue
    WHERE xid=NEW.xid AND kind='tx';
  WITH queued AS (
    SELECT q.account_id,q.save_id,q.key,k.id transaction_id
      FROM unnest(tx_keys) AS k(id)
      JOIN finance_validation_queue q ON q.xid=NEW.xid AND q.kind='tx' AND q.key=k.id::text
     WHERE NOT EXISTS (
       SELECT 1 FROM save_finance_obligations o
       JOIN finance_validation_queue oq ON oq.xid=q.xid AND oq.kind='obligation_update'
         AND oq.account_id=o.account_id AND oq.save_id=o.save_id AND oq.key=o.obligation_id::text
       WHERE o.account_id=q.account_id AND o.save_id=q.save_id
         AND o.settlement_transaction_id=k.id AND o.state='settled'
     )
  ), rows_to_check AS (
    SELECT q.key,t.transaction_type,t.amount_cents,t.original_transaction_id,
      e1.entry_number n1,e1.club_id c1,e1.account_code a1,e1.amount_cents v1,e1.counterparty_club_id p1,
      e2.entry_number n2,e2.club_id c2,e2.account_code a2,e2.amount_cents v2,e2.counterparty_club_id p2,
      original.amount_cents original_amount,
      o1.entry_number on1,o1.club_id oc1,o1.account_code oa1,o1.amount_cents ov1,o1.counterparty_club_id op1,
      o2.entry_number on2,o2.club_id oc2,o2.account_code oa2,o2.amount_cents ov2,o2.counterparty_club_id op2
    FROM queued q
    LEFT JOIN save_finance_transactions t ON t.account_id=q.account_id AND t.save_id=q.save_id
      AND t.transaction_id=q.transaction_id
    LEFT JOIN save_finance_entries e1 ON e1.account_id=q.account_id AND e1.save_id=q.save_id
      AND e1.transaction_id=q.transaction_id AND e1.entry_number=1
    LEFT JOIN save_finance_entries e2 ON e2.account_id=q.account_id AND e2.save_id=q.save_id
      AND e2.transaction_id=q.transaction_id AND e2.entry_number=2
    LEFT JOIN save_finance_transactions original ON original.account_id=q.account_id AND original.save_id=q.save_id
      AND original.transaction_id=t.original_transaction_id
    LEFT JOIN save_finance_entries o1 ON o1.account_id=q.account_id AND o1.save_id=q.save_id
      AND o1.transaction_id=t.original_transaction_id AND o1.entry_number=1
    LEFT JOIN save_finance_entries o2 ON o2.account_id=q.account_id AND o2.save_id=q.save_id
      AND o2.transaction_id=t.original_transaction_id AND o2.entry_number=2
  ), errors AS (
    SELECT key,CASE
      WHEN transaction_type IS NULL THEN 'finance transaction header is missing'
      WHEN n1 IS NULL OR n2 IS NULL OR v1::numeric+v2::numeric<>0
        THEN 'finance transaction postings must balance to zero'
      WHEN transaction_type='club_transfer' AND (
        a1='cash' AND a2='cash' AND c1<>c2 AND p1=c2 AND p2=c1
        AND ((v1=amount_cents AND v2=-amount_cents) OR (v2=amount_cents AND v1=-amount_cents))
      ) IS NOT TRUE THEN 'club transfer postings do not match both clubs and the transfer amount'
      WHEN transaction_type='infrastructure_financing' AND (
        c1=c2 AND p1 IS NULL AND p2 IS NULL AND
        ((a1='cash' AND v1=amount_cents AND a2='infrastructure_debt' AND v2=-amount_cents)
         OR (a2='cash' AND v2=amount_cents AND a1='infrastructure_debt' AND v1=-amount_cents))
      ) IS NOT TRUE THEN 'infrastructure financing must pair cash with debt for one club'
      WHEN transaction_type='obligation_payment' AND p1 IS NOT NULL AND p2 IS NOT NULL AND (
        a1='cash' AND a2='cash' AND c1<>c2 AND p1=c2 AND p2=c1
        AND ((v1=-amount_cents AND v2=amount_cents) OR (v2=-amount_cents AND v1=amount_cents))
      ) IS NOT TRUE THEN 'club obligation payment postings must transfer cash between both clubs'
      WHEN transaction_type='obligation_payment' AND (p1 IS NULL OR p2 IS NULL) AND (
        p1 IS NULL AND p2 IS NULL AND c1=c2 AND
        ((a1='cash' AND v1=-amount_cents AND a2='operational_expense' AND v2=amount_cents)
         OR (a2='cash' AND v2=-amount_cents AND a1='operational_expense' AND v1=amount_cents))
      ) IS NOT TRUE THEN 'external obligation payment must pair cash with an operating expense'
      WHEN transaction_type='obligation_receipt' AND p1 IS NOT NULL AND p2 IS NOT NULL AND (
        a1='cash' AND a2='cash' AND c1<>c2 AND p1=c2 AND p2=c1
        AND ((v1=amount_cents AND v2=-amount_cents) OR (v2=amount_cents AND v1=-amount_cents))
      ) IS NOT TRUE THEN 'club obligation receipt postings must transfer cash between both clubs'
      WHEN transaction_type='obligation_receipt' AND (p1 IS NULL OR p2 IS NULL) AND (
        p1 IS NULL AND p2 IS NULL AND c1=c2 AND
        ((a1='cash' AND v1=amount_cents AND a2='operational_revenue' AND v2=-amount_cents)
         OR (a2='cash' AND v2=amount_cents AND a1='operational_revenue' AND v1=-amount_cents))
      ) IS NOT TRUE THEN 'external obligation receipt must pair cash with earned operating revenue'
      WHEN transaction_type='movement_reversal' AND (
        original_transaction_id IS NOT NULL AND amount_cents=original_amount
        AND on1 IS NOT NULL AND on2 IS NOT NULL
        AND c1=oc1 AND c2=oc2 AND a1=oa1 AND a2=oa2
        AND p1 IS NOT DISTINCT FROM op1 AND p2 IS NOT DISTINCT FROM op2
        AND v1=-ov1 AND v2=-ov2
      ) IS NOT TRUE THEN 'reversal postings must exactly negate the original transaction'
      ELSE NULL END message
    FROM rows_to_check
  )
  SELECT message,key INTO bad_message,bad_key FROM errors WHERE message IS NOT NULL LIMIT 1;
  IF bad_message IS NOT NULL THEN
    RAISE EXCEPTION '%',bad_message USING ERRCODE='23514',DETAIL='finance key=' || bad_key;
  END IF;

  -- Creation is checked on INSERT; settlement is checked on either operation.
  SELECT array_agg(DISTINCT key::uuid) INTO obligation_keys FROM finance_validation_queue
    WHERE xid=NEW.xid AND kind IN ('obligation_insert','obligation_update');
  WITH queued AS (
    SELECT DISTINCT ON (q.account_id,q.save_id,k.id) q.account_id,q.save_id,q.key,q.kind,k.id obligation_id
      FROM unnest(obligation_keys) AS k(id)
      JOIN finance_validation_queue q ON q.xid=NEW.xid AND q.key=k.id::text
        AND q.kind IN ('obligation_insert','obligation_update')
      ORDER BY q.account_id,q.save_id,k.id,CASE WHEN q.kind='obligation_insert' THEN 0 ELSE 1 END
  ), facts AS (
    SELECT q.key,q.kind,o.*,re.event_type recorded_type,re.payload recorded_payload,
      ro.event_id recorded_outbox,t.transaction_type settled_type,t.amount_cents settled_amount,
      t.game_date settled_date,t.source_type settled_source_type,t.source_id settled_source_id,
      t.event_id settled_tx_event,
      e1.entry_number n1,e1.club_id c1,e1.account_code a1,e1.amount_cents v1,e1.counterparty_club_id p1,
      e2.entry_number n2,e2.club_id c2,e2.account_code a2,e2.amount_cents v2,e2.counterparty_club_id p2,
      se.event_type settlement_type,se.payload settlement_payload,so.event_id settlement_outbox
    FROM queued q LEFT JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
      AND o.obligation_id=q.obligation_id
    LEFT JOIN events re ON q.kind='obligation_insert' AND re.account_id=o.account_id AND re.save_id=o.save_id AND re.event_id=o.created_event_id
    LEFT JOIN event_outbox ro ON q.kind='obligation_insert' AND ro.account_id=o.account_id AND ro.save_id=o.save_id AND ro.event_id=o.created_event_id
    LEFT JOIN save_finance_transactions t ON t.account_id=o.account_id AND t.save_id=o.save_id
      AND t.transaction_id=o.settlement_transaction_id
    LEFT JOIN save_finance_entries e1 ON e1.account_id=o.account_id AND e1.save_id=o.save_id
      AND e1.transaction_id=o.settlement_transaction_id AND e1.entry_number=1
    LEFT JOIN save_finance_entries e2 ON e2.account_id=o.account_id AND e2.save_id=o.save_id
      AND e2.transaction_id=o.settlement_transaction_id AND e2.entry_number=2
    LEFT JOIN events se ON se.account_id=o.account_id AND se.save_id=o.save_id AND se.event_id=o.settlement_event_id
    LEFT JOIN event_outbox so ON so.account_id=o.account_id AND so.save_id=o.save_id AND so.event_id=o.settlement_event_id
  ), errors AS (
    SELECT key,CASE
      WHEN obligation_id IS NULL THEN 'finance obligation identity mismatch'
      WHEN kind='obligation_insert' AND (recorded_type IS DISTINCT FROM 'finance.obligation-recorded'
        OR recorded_payload->>'obligationId' IS DISTINCT FROM obligation_id::text
        OR recorded_payload->>'sourceType' IS DISTINCT FROM source_type
        OR recorded_payload->>'sourceId' IS DISTINCT FROM source_id
        OR recorded_payload->>'installmentNumber' IS DISTINCT FROM installment_number::text
        OR recorded_payload->>'amountCents' IS DISTINCT FROM amount_cents::text
        OR recorded_payload->>'clubId' IS DISTINCT FROM club_id
        OR recorded_outbox IS NULL)
        THEN 'finance obligation does not match its recorded event and outbox'
      WHEN state='settled' AND (
        settled_type IS DISTINCT FROM CASE WHEN direction='payable' THEN 'obligation_payment' ELSE 'obligation_receipt' END
        OR settled_amount IS DISTINCT FROM amount_cents OR settled_date IS DISTINCT FROM settled_game_date
        OR settled_source_type IS DISTINCT FROM 'finance.obligation-settlement'
        OR settled_source_id IS DISTINCT FROM obligation_id::text
        OR settled_tx_event IS DISTINCT FROM settlement_event_id
      ) THEN 'settled finance obligation does not match its ledger transaction'
      WHEN state='settled' AND counterparty_type='club' AND (
        n1 IS NOT NULL AND n2 IS NOT NULL AND a1='cash' AND a2='cash'
        AND club_id IS DISTINCT FROM counterparty_id
        AND ((c1=CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END
              AND v1=-amount_cents AND p1=CASE WHEN direction='payable' THEN counterparty_id ELSE club_id END
              AND c2=CASE WHEN direction='payable' THEN counterparty_id ELSE club_id END
              AND v2=amount_cents AND p2=CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END)
          OR (c2=CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END
              AND v2=-amount_cents AND p2=CASE WHEN direction='payable' THEN counterparty_id ELSE club_id END
              AND c1=CASE WHEN direction='payable' THEN counterparty_id ELSE club_id END
              AND v1=amount_cents AND p1=CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END))
      ) IS NOT TRUE THEN 'club obligation settlement does not match its payer and recipient'
      WHEN state='settled' AND counterparty_type<>'club' AND direction='payable' AND (
        n1 IS NOT NULL AND n2 IS NOT NULL AND c1=club_id AND c2=club_id AND p1 IS NULL AND p2 IS NULL
        AND ((a1='cash' AND v1=-amount_cents AND a2='operational_expense' AND v2=amount_cents)
          OR (a2='cash' AND v2=-amount_cents AND a1='operational_expense' AND v1=amount_cents))
      ) IS NOT TRUE THEN 'external obligation payment does not match its cash and expense legs'
      WHEN state='settled' AND counterparty_type<>'club' AND direction='receivable' AND (
        n1 IS NOT NULL AND n2 IS NOT NULL AND c1=club_id AND c2=club_id AND p1 IS NULL AND p2 IS NULL
        AND ((a1='cash' AND v1=amount_cents AND a2='operational_revenue' AND v2=-amount_cents)
          OR (a2='cash' AND v2=amount_cents AND a1='operational_revenue' AND v1=-amount_cents))
      ) IS NOT TRUE THEN 'external obligation receipt does not match its cash and revenue legs'
      WHEN state='settled' AND (
        settlement_type IS DISTINCT FROM 'finance.obligation-settled'
        OR settlement_payload->>'obligationId' IS DISTINCT FROM obligation_id::text
        OR settlement_payload->>'transactionId' IS DISTINCT FROM settlement_transaction_id::text
        OR settlement_payload->>'amountCents' IS DISTINCT FROM amount_cents::text
        OR settlement_payload->>'direction' IS DISTINCT FROM direction
        OR settlement_payload->>'settledGameDate' IS DISTINCT FROM settled_game_date::text
        OR NOT (settlement_payload ? 'payerClubId') OR NOT (settlement_payload ? 'recipientClubId')
        OR settlement_payload->>'payerClubId' IS DISTINCT FROM
          CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END
        OR settlement_payload->>'recipientClubId' IS DISTINCT FROM
          CASE WHEN direction='payable' THEN counterparty_id ELSE club_id END
        OR settlement_outbox IS NULL
      ) THEN 'settled finance obligation does not match its event'
      ELSE NULL END message FROM facts
  )
  SELECT message,key INTO bad_message,bad_key FROM errors WHERE message IS NOT NULL LIMIT 1;
  IF bad_message IS NOT NULL THEN
    RAISE EXCEPTION '%',bad_message USING ERRCODE='23514',DETAIL='finance key=' || bad_key;
  END IF;

  SELECT array_agg(DISTINCT key) INTO alert_keys FROM finance_validation_queue
    WHERE xid=NEW.xid AND kind='alert';
  WITH queued AS (
    SELECT DISTINCT q.account_id,q.save_id,q.key,q.alert_club_id,q.alert_game_date
      FROM unnest(alert_keys) AS k(key)
      JOIN finance_validation_queue q ON q.xid=NEW.xid AND q.kind='alert' AND q.key=k.key
  ), facts AS (
    SELECT q.key,a.*,e.event_type,e.payload,ob.event_id outbox_event
    FROM queued q LEFT JOIN save_finance_obligation_alerts a ON a.account_id=q.account_id
      AND a.save_id=q.save_id AND a.club_id=q.alert_club_id AND a.game_date=q.alert_game_date
    LEFT JOIN events e ON e.account_id=a.account_id AND e.save_id=a.save_id AND e.event_id=a.event_id
    LEFT JOIN event_outbox ob ON ob.account_id=a.account_id AND ob.save_id=a.save_id AND ob.event_id=a.event_id
  ), errors AS (
    SELECT key,CASE
      WHEN club_id IS NULL OR event_type IS NULL OR outbox_event IS NULL
        THEN 'finance obligation alert event is missing or not queued'
      WHEN state='open' AND (
        event_type NOT IN ('finance.obligation-insufficient-funds','finance.obligation-shortfall-updated')
        OR payload->>'clubId' <> club_id OR payload->>'gameDate' <> game_date::text
        OR payload->>'dueCents' <> due_cents::text OR payload->>'cashCents' <> cash_cents::text
        OR payload->>'shortfallCents' <> shortfall_cents::text
      ) IS TRUE THEN 'open finance obligation alert does not match its event'
      WHEN state='cleared' AND (
        event_type <> 'finance.obligation-alert-cleared' OR payload->>'clubId' <> club_id
      ) IS TRUE THEN 'cleared finance obligation alert does not match its event'
      ELSE NULL END message FROM facts
  )
  SELECT message,key INTO bad_message,bad_key FROM errors WHERE message IS NOT NULL LIMIT 1;
  IF bad_message IS NOT NULL THEN
    RAISE EXCEPTION '%',bad_message USING ERRCODE='23514',DETAIL='finance key=' || bad_key;
  END IF;

  DELETE FROM finance_validation_queue WHERE xid=NEW.xid;
  DELETE FROM finance_validation_arm WHERE xid=NEW.xid;
  RETURN NULL;
END;
$$;
