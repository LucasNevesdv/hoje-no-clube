SET LOCAL lock_timeout = '5s';

-- V2 uses the immutable category amounts and due/paid constraints from 0068.
ALTER TABLE save_finance_ai_daily_postings
  DROP CONSTRAINT save_finance_ai_daily_postings_journal_version_check,
  ADD CONSTRAINT save_finance_ai_daily_postings_journal_version_check CHECK (journal_version IN (0,1,2)),
  ALTER COLUMN journal_version SET DEFAULT 2;
ALTER TABLE save_finance_ai_late_settlements
  DROP CONSTRAINT save_finance_ai_late_settlements_journal_version_check,
  ADD CONSTRAINT save_finance_ai_late_settlements_journal_version_check CHECK (journal_version IN (0,1,2)),
  ALTER COLUMN journal_version SET DEFAULT 2;

-- Runtime only writes the source facts through its existing column grants.
-- The v1 validator still enforces exact physical entries during legacy restore.
REVOKE INSERT ON save_finance_ai_journal_entries FROM futebas_app;

CREATE VIEW save_finance_ai_effective_journal WITH (security_invoker=true) AS
WITH movements AS (
  SELECT p.account_id,p.save_id,p.club_id,p.competence,p.due_date,'due'::text AS source_kind,
    p.posted_game_date AS payment_date,v.category,p.event_id,p.recorded_at,v.offset_code,v.cash_cents
  FROM save_finance_ai_daily_postings p
  CROSS JOIN LATERAL (VALUES
    ('direitos_tv','operational_revenue',p.tv_cents),
    ('patrocinio','operational_revenue',p.sponsor_cents),
    ('salario_jogadores','operational_expense',-p.paid_player_salary_cents),
    ('salario_funcionarios','operational_expense',-p.paid_staff_salary_cents)
  ) v(category,offset_code,cash_cents)
  WHERE p.journal_version=2 AND v.cash_cents<>0
  UNION ALL
  SELECT l.account_id,l.save_id,l.club_id,l.competence,l.due_date,'late',l.payment_date,
    l.category,l.event_id,l.recorded_at,'operational_expense',-l.amount_cents
  FROM save_finance_ai_late_settlements l WHERE l.journal_version=2
)
SELECT account_id,save_id,club_id,competence,due_date,source_kind,payment_date,
       category,event_id,entry_number,account_code,amount_cents,recorded_at
FROM save_finance_ai_journal_entries
UNION ALL
SELECT m.account_id,m.save_id,m.club_id,m.competence,m.due_date,m.source_kind,m.payment_date,
       m.category,m.event_id,v.entry_number,v.account_code,v.amount_cents,m.recorded_at
FROM movements m
CROSS JOIN LATERAL (VALUES
  (1::smallint,'cash',m.cash_cents),(2::smallint,m.offset_code,-m.cash_cents)
) v(entry_number,account_code,amount_cents);
GRANT SELECT ON save_finance_ai_effective_journal TO futebas_app;
