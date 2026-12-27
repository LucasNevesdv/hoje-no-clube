SET LOCAL lock_timeout = '5s';

-- Existing facts remain readable as legacy compact facts. New publications
-- must carry their two immutable accounting legs in the same transaction.
ALTER TABLE save_finance_ai_daily_postings
  ADD COLUMN journal_version smallint NOT NULL DEFAULT 0 CHECK (journal_version IN (0,1));
ALTER TABLE save_finance_ai_daily_postings ALTER COLUMN journal_version SET DEFAULT 1;
ALTER TABLE save_finance_ai_late_settlements
  ADD COLUMN journal_version smallint NOT NULL DEFAULT 0 CHECK (journal_version IN (0,1));
ALTER TABLE save_finance_ai_late_settlements ALTER COLUMN journal_version SET DEFAULT 1;

CREATE TABLE save_finance_ai_journal_entries (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  club_id text NOT NULL,
  competence date NOT NULL,
  due_date date NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('due','late')),
  payment_date date NOT NULL,
  category text NOT NULL CHECK (category IN (
    'direitos_tv','patrocinio','salario_jogadores','salario_funcionarios')),
  event_id uuid NOT NULL,
  entry_number smallint NOT NULL CHECK (entry_number IN (1,2)),
  account_code text NOT NULL CHECK (account_code IN (
    'cash','operational_revenue','operational_expense')),
  amount_cents bigint NOT NULL CHECK (amount_cents<>0),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id,save_id,club_id,competence,due_date,
    source_kind,payment_date,category,entry_number),
  FOREIGN KEY (account_id,save_id,club_id,competence,due_date)
    REFERENCES save_finance_ai_daily_postings(account_id,save_id,club_id,competence,due_date)
    ON DELETE CASCADE,
  FOREIGN KEY (account_id,save_id,event_id) REFERENCES events(account_id,save_id,event_id),
  CHECK ((source_kind='due' AND payment_date=due_date) OR
    (source_kind='late' AND payment_date>due_date AND
      category IN ('salario_jogadores','salario_funcionarios')))
);
CREATE INDEX save_finance_ai_journal_event_idx
  ON save_finance_ai_journal_entries(account_id,save_id,event_id);
GRANT SELECT,INSERT ON save_finance_ai_journal_entries TO futebas_app;
CREATE TRIGGER ai_journal_entries_immutable
  BEFORE UPDATE OR DELETE ON save_finance_ai_journal_entries
  FOR EACH ROW EXECUTE FUNCTION protect_ai_daily_finance_fact();

CREATE UNLOGGED TABLE ai_journal_validation_queue (
  xid xid8 NOT NULL,
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  event_id uuid NOT NULL,
  PRIMARY KEY (xid,account_id,save_id,event_id)
);
CREATE UNLOGGED TABLE ai_journal_validation_arm (xid xid8 PRIMARY KEY);
REVOKE ALL ON ai_journal_validation_queue,ai_journal_validation_arm FROM PUBLIC,futebas_app;

CREATE FUNCTION queue_ai_journal_validation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_TABLE_NAME='save_finance_ai_journal_entries' THEN
    INSERT INTO ai_journal_validation_queue(xid,account_id,save_id,event_id)
      SELECT pg_current_xact_id(),account_id,save_id,event_id FROM changed_rows
      ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO ai_journal_validation_queue(xid,account_id,save_id,event_id)
      SELECT pg_current_xact_id(),account_id,save_id,event_id FROM changed_rows
      WHERE journal_version=1 ON CONFLICT DO NOTHING;
  END IF;
  INSERT INTO ai_journal_validation_arm(xid)
    SELECT pg_current_xact_id() WHERE EXISTS
      (SELECT 1 FROM ai_journal_validation_queue WHERE xid=pg_current_xact_id())
    ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
CREATE TRIGGER ai_daily_posting_journal_queue AFTER INSERT ON save_finance_ai_daily_postings
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION queue_ai_journal_validation();
CREATE TRIGGER ai_late_settlement_journal_queue AFTER INSERT ON save_finance_ai_late_settlements
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION queue_ai_journal_validation();
CREATE TRIGGER ai_journal_entry_queue AFTER INSERT ON save_finance_ai_journal_entries
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION queue_ai_journal_validation();

CREATE FUNCTION validate_ai_journal_batch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET plan_cache_mode=force_custom_plan AS $$
DECLARE bad_key text;
BEGIN
  WITH q AS (
    SELECT account_id,save_id,event_id FROM ai_journal_validation_queue WHERE xid=NEW.xid
  ), expected AS (
    SELECT p.account_id,p.save_id,p.club_id,p.competence,p.due_date,
      'due'::text source_kind,p.posted_game_date payment_date,v.category,p.event_id,
      v.cash_cents AS cash_cents,
      CASE WHEN v.cash_cents>0 THEN 'operational_revenue' ELSE 'operational_expense' END offset_code
      FROM q JOIN save_finance_ai_daily_postings p USING(account_id,save_id,event_id)
      CROSS JOIN LATERAL (VALUES
        ('direitos_tv'::text,p.tv_cents),('patrocinio'::text,p.sponsor_cents),
        ('salario_jogadores'::text,-p.paid_player_salary_cents),
        ('salario_funcionarios'::text,-p.paid_staff_salary_cents)
      ) v(category,cash_cents)
      WHERE p.journal_version=1 AND v.cash_cents<>0
    UNION ALL
    SELECT l.account_id,l.save_id,l.club_id,l.competence,l.due_date,
      'late'::text,l.payment_date,l.category,l.event_id,-l.amount_cents,
      'operational_expense'::text
      FROM q JOIN save_finance_ai_late_settlements l USING(account_id,save_id,event_id)
      WHERE l.journal_version=1
  ), actual AS (
    SELECT j.account_id,j.save_id,j.club_id,j.competence,j.due_date,j.source_kind,
      j.payment_date,j.category,j.event_id,count(*) n,
      max(j.amount_cents) FILTER(WHERE j.entry_number=1) cash_cents,
      max(j.account_code) FILTER(WHERE j.entry_number=1) cash_code,
      max(j.amount_cents) FILTER(WHERE j.entry_number=2) offset_cents,
      max(j.account_code) FILTER(WHERE j.entry_number=2) offset_code
      FROM q JOIN save_finance_ai_journal_entries j USING(account_id,save_id,event_id)
      GROUP BY j.account_id,j.save_id,j.club_id,j.competence,j.due_date,
        j.source_kind,j.payment_date,j.category,j.event_id
  )
  SELECT concat_ws(':',coalesce(e.club_id,a.club_id),coalesce(e.competence,a.competence),
    coalesce(e.category,a.category)) INTO bad_key
    FROM expected e FULL JOIN actual a USING(account_id,save_id,club_id,competence,
      due_date,source_kind,payment_date,category,event_id)
   WHERE e.club_id IS NULL OR a.club_id IS NULL OR a.n<>2 OR
     a.cash_code IS DISTINCT FROM 'cash' OR
     a.cash_cents IS DISTINCT FROM e.cash_cents OR
     a.offset_code IS DISTINCT FROM e.offset_code OR
     a.offset_cents::numeric IS DISTINCT FROM -e.cash_cents::numeric
   LIMIT 1;
  IF bad_key IS NOT NULL THEN
    RAISE EXCEPTION 'AI aggregate journal must have two matching balanced entries'
      USING ERRCODE='23514',DETAIL='AI journal key=' || bad_key;
  END IF;
  DELETE FROM ai_journal_validation_queue WHERE xid=NEW.xid;
  DELETE FROM ai_journal_validation_arm WHERE xid=NEW.xid;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER ai_journal_validate_at_commit
  AFTER INSERT ON ai_journal_validation_arm DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_ai_journal_batch();
REVOKE ALL ON FUNCTION queue_ai_journal_validation(),validate_ai_journal_batch()
  FROM PUBLIC,futebas_app;
