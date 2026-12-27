SET LOCAL lock_timeout = '5s';

-- Immutable compact facts for AI-managed clubs. One row represents all daily
-- TV/sponsor income and payroll due/paid for one club and competence/date.
CREATE TABLE save_finance_ai_daily_postings (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  club_id text NOT NULL,
  competence date NOT NULL CHECK (extract(day FROM competence)=1),
  due_date date NOT NULL,
  event_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  tv_cents bigint NOT NULL DEFAULT 0 CHECK (tv_cents>=0),
  sponsor_cents bigint NOT NULL DEFAULT 0 CHECK (sponsor_cents>=0),
  player_salary_cents bigint NOT NULL DEFAULT 0 CHECK (player_salary_cents>=0),
  staff_salary_cents bigint NOT NULL DEFAULT 0 CHECK (staff_salary_cents>=0),
  paid_player_salary_cents bigint NOT NULL DEFAULT 0 CHECK (paid_player_salary_cents>=0),
  paid_staff_salary_cents bigint NOT NULL DEFAULT 0 CHECK (paid_staff_salary_cents>=0),
  tv_count integer NOT NULL DEFAULT 0 CHECK (tv_count>=0),
  sponsor_count integer NOT NULL DEFAULT 0 CHECK (sponsor_count>=0),
  player_salary_count integer NOT NULL DEFAULT 0 CHECK (player_salary_count>=0),
  staff_salary_count integer NOT NULL DEFAULT 0 CHECK (staff_salary_count>=0),
  cash_delta_cents bigint NOT NULL,
  PRIMARY KEY (account_id,save_id,club_id,competence,due_date),
  FOREIGN KEY (account_id,save_id) REFERENCES saves(account_id,id) ON DELETE CASCADE,
  FOREIGN KEY (account_id,save_id,event_id) REFERENCES events(account_id,save_id,event_id),
  CHECK (due_date>=competence AND due_date<(competence+interval '1 month')::date),
  CHECK (paid_player_salary_cents<=player_salary_cents AND paid_staff_salary_cents<=staff_salary_cents),
  CHECK (cash_delta_cents::numeric = tv_cents::numeric+sponsor_cents::numeric-
    paid_player_salary_cents::numeric-paid_staff_salary_cents::numeric)
);
CREATE INDEX save_finance_ai_daily_postings_event_idx
  ON save_finance_ai_daily_postings(account_id,save_id,event_id);

CREATE TABLE save_finance_ai_late_settlements (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  club_id text NOT NULL,
  competence date NOT NULL,
  due_date date NOT NULL,
  category text NOT NULL CHECK (category IN ('salario_jogadores','salario_funcionarios')),
  payment_date date NOT NULL,
  event_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  amount_cents bigint NOT NULL CHECK (amount_cents>0),
  PRIMARY KEY (account_id,save_id,club_id,competence,due_date,category,payment_date),
  FOREIGN KEY (account_id,save_id,club_id,competence,due_date)
    REFERENCES save_finance_ai_daily_postings(account_id,save_id,club_id,competence,due_date) ON DELETE CASCADE,
  FOREIGN KEY (account_id,save_id,event_id) REFERENCES events(account_id,save_id,event_id)
);
CREATE INDEX save_finance_ai_late_settlements_event_idx
  ON save_finance_ai_late_settlements(account_id,save_id,event_id);

CREATE FUNCTION guard_ai_daily_posting_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI posting save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM changed_rows p LEFT JOIN events e
      ON e.account_id=p.account_id AND e.save_id=p.save_id AND e.event_id=p.event_id
     WHERE e.event_id IS NULL OR e.event_type<>'finance.ai-monthly-posted'
       OR e.effective_game_date IS DISTINCT FROM p.due_date) THEN
    RAISE EXCEPTION 'AI posting event must record this posting date' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM changed_rows p JOIN saves s ON s.account_id=p.account_id AND s.id=p.save_id
      LEFT JOIN LATERAL (SELECT h.club_id FROM save_controlled_club_history h
        WHERE h.account_id=p.account_id AND h.save_id=p.save_id AND h.effective_game_date<=p.due_date
        ORDER BY h.effective_game_date DESC,h.epoch DESC LIMIT 1) history ON true
     WHERE COALESCE(history.club_id,s.club_id)=p.club_id OR p.club_id=s.current_club_id) THEN
    RAISE EXCEPTION 'AI posting must belong to a club not controlled on its posting date' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM changed_rows p JOIN save_finance_obligations o
       ON o.account_id=p.account_id AND o.save_id=p.save_id AND o.club_id=p.club_id
      AND date_trunc('month',o.due_date)::date=p.competence
      AND ((o.source_type IN ('salary.player','salary.staff') AND
            ((o.source_type='salary.player' AND p.player_salary_count>0) OR
             (o.source_type='salary.staff' AND p.staff_salary_count>0))) OR
           (o.source_type IN ('tv.initial-catalog','sponsor.initial-catalog') AND
            ((o.source_type='tv.initial-catalog' AND p.tv_count>0) OR
             (o.source_type='sponsor.initial-catalog' AND p.sponsor_count>0))))) THEN
    RAISE EXCEPTION 'AI aggregate posting duplicates individual obligation origins' USING ERRCODE='23505';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER ai_daily_posting_insert_guard AFTER INSERT ON save_finance_ai_daily_postings
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_ai_daily_posting_insert();

CREATE FUNCTION guard_ai_late_settlement_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
DECLARE posting_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI settlement save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  FOR posting_key IN SELECT DISTINCT account_id,save_id,club_id,competence,due_date FROM changed_rows
    ORDER BY account_id,save_id,club_id,competence,due_date LOOP
    PERFORM 1 FROM save_finance_ai_daily_postings p WHERE p.account_id=posting_key.account_id
      AND p.save_id=posting_key.save_id AND p.club_id=posting_key.club_id
      AND p.competence=posting_key.competence AND p.due_date=posting_key.due_date FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'AI settlement posting is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM changed_rows s LEFT JOIN events e
      ON e.account_id=s.account_id AND e.save_id=s.save_id AND e.event_id=s.event_id
     WHERE e.event_id IS NULL OR e.event_type<>'finance.ai-late-settled'
       OR e.effective_game_date IS DISTINCT FROM s.payment_date OR s.payment_date<=s.due_date) THEN
    RAISE EXCEPTION 'AI late settlement event must match its payment date' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM (
       SELECT account_id,save_id,club_id,competence,due_date,category,sum(amount_cents)::numeric inserted_cents
         FROM changed_rows GROUP BY account_id,save_id,club_id,competence,due_date,category
     ) incoming JOIN save_finance_ai_daily_postings p USING(account_id,save_id,club_id,competence,due_date)
     WHERE incoming.inserted_cents + COALESCE((SELECT sum(old.amount_cents)::numeric
       FROM save_finance_ai_late_settlements old WHERE old.account_id=incoming.account_id
         AND old.save_id=incoming.save_id AND old.club_id=incoming.club_id
         AND old.competence=incoming.competence AND old.due_date=incoming.due_date
         AND old.category=incoming.category),0) +
       CASE incoming.category WHEN 'salario_jogadores' THEN p.paid_player_salary_cents ELSE p.paid_staff_salary_cents END::numeric >
       CASE incoming.category WHEN 'salario_jogadores' THEN p.player_salary_cents ELSE p.staff_salary_cents END::numeric) THEN
    RAISE EXCEPTION 'AI late settlement exceeds outstanding category amount' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER ai_late_settlement_insert_guard AFTER INSERT ON save_finance_ai_late_settlements
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_ai_late_settlement_insert();

CREATE FUNCTION protect_ai_daily_finance_fact() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' OR EXISTS(SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
    RAISE EXCEPTION 'AI financial facts are immutable' USING ERRCODE='55000';
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER ai_daily_posting_immutable BEFORE UPDATE OR DELETE ON save_finance_ai_daily_postings
  FOR EACH ROW EXECUTE FUNCTION protect_ai_daily_finance_fact();
CREATE TRIGGER ai_late_settlement_immutable BEFORE UPDATE OR DELETE ON save_finance_ai_late_settlements
  FOR EACH ROW EXECUTE FUNCTION protect_ai_daily_finance_fact();

GRANT SELECT,INSERT ON save_finance_ai_daily_postings,save_finance_ai_late_settlements TO futebas_app;
CREATE FUNCTION guard_individual_obligation_against_ai_posting() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE save_key record;
BEGIN
  FOR save_key IN SELECT DISTINCT account_id,save_id FROM changed_rows
    WHERE source_type IN ('salary.player','salary.staff','tv.initial-catalog','sponsor.initial-catalog')
    ORDER BY account_id,save_id LOOP
    PERFORM 1 FROM saves WHERE account_id=save_key.account_id AND id=save_key.save_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Individual obligation save is missing' USING ERRCODE='23503'; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM changed_rows o JOIN save_finance_ai_daily_postings p
       ON p.account_id=o.account_id AND p.save_id=o.save_id AND p.club_id=o.club_id
      AND p.competence=date_trunc('month',o.due_date)::date
      AND ((o.source_type='salary.player' AND p.player_salary_count>0) OR
           (o.source_type='salary.staff' AND p.staff_salary_count>0) OR
           (o.source_type='tv.initial-catalog' AND p.tv_count>0) OR
           (o.source_type='sponsor.initial-catalog' AND p.sponsor_count>0))
     WHERE o.source_type IN ('salary.player','salary.staff','tv.initial-catalog','sponsor.initial-catalog')) THEN
    RAISE EXCEPTION 'Individual obligation duplicates an AI aggregate posting' USING ERRCODE='23505';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER individual_obligation_ai_posting_guard AFTER INSERT ON save_finance_obligations
  REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION guard_individual_obligation_against_ai_posting();

REVOKE ALL ON FUNCTION guard_ai_daily_posting_insert(),guard_ai_late_settlement_insert(),
  guard_individual_obligation_against_ai_posting(),protect_ai_daily_finance_fact() FROM PUBLIC,futebas_app;
