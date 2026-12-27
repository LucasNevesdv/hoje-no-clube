SET LOCAL lock_timeout = '5s';

-- The migration runner opens one transaction. Keep the old amounts until the
-- rewritten heap, both views and their permissions have been verified.
LOCK TABLE save_finance_ai_daily_postings IN ACCESS EXCLUSIVE MODE;
CREATE TEMP TABLE ai_posting_amounts_before ON COMMIT DROP AS
SELECT account_id,save_id,club_id,competence,due_date,
       paid_player_salary_cents,paid_staff_salary_cents,cash_delta_cents
FROM save_finance_ai_daily_postings;

DO $migration$
DECLARE
  residual_sql text := pg_get_viewdef('save_finance_ai_payroll_residuals'::regclass);
  journal_sql text := pg_get_viewdef('save_finance_ai_effective_journal'::regclass);
  old_check record;
BEGIN
  DROP VIEW save_finance_ai_payroll_residuals,save_finance_ai_effective_journal;
  DROP INDEX save_finance_ai_daily_postings_outstanding_idx;

  -- Replace only the 0068 checks involving the three retired physical
  -- amounts. All other constraints, immutable triggers and FKs stay active.
  FOR old_check IN
    SELECT c.conname FROM pg_constraint c
    WHERE c.conrelid='save_finance_ai_daily_postings'::regclass AND c.contype='c'
      AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.conrelid
        AND a.attnum=ANY(c.conkey)
        AND a.attname IN ('paid_player_salary_cents','paid_staff_salary_cents','cash_delta_cents'))
  LOOP
    EXECUTE format('ALTER TABLE save_finance_ai_daily_postings DROP CONSTRAINT %I',old_check.conname);
  END LOOP;

  ALTER TABLE save_finance_ai_daily_postings
    ALTER COLUMN paid_player_salary_cents DROP DEFAULT,
    ALTER COLUMN paid_staff_salary_cents DROP DEFAULT,
    ALTER COLUMN paid_player_salary_cents DROP NOT NULL,
    ALTER COLUMN paid_staff_salary_cents DROP NOT NULL;
  -- Rewrite both sparse values together. An unpaid positive salary retains
  -- zero, a partially paid one retains its exact amount, and full becomes NULL.
  ALTER TABLE save_finance_ai_daily_postings
    ALTER COLUMN paid_player_salary_cents TYPE bigint USING nullif(paid_player_salary_cents,player_salary_cents),
    ALTER COLUMN paid_staff_salary_cents TYPE bigint USING nullif(paid_staff_salary_cents,staff_salary_cents),
    DROP COLUMN cash_delta_cents;
  ALTER TABLE save_finance_ai_daily_postings RENAME COLUMN paid_player_salary_cents TO player_paid_override_cents;
  ALTER TABLE save_finance_ai_daily_postings RENAME COLUMN paid_staff_salary_cents TO staff_paid_override_cents;

  ALTER TABLE save_finance_ai_daily_postings
    ADD CONSTRAINT ai_player_paid_override_range CHECK (
      player_paid_override_cents>=0 AND player_paid_override_cents<player_salary_cents),
    ADD CONSTRAINT ai_staff_paid_override_range CHECK (
      staff_paid_override_cents>=0 AND staff_paid_override_cents<staff_salary_cents),
    ADD CONSTRAINT ai_daily_cash_bigint_range CHECK (
      tv_cents::numeric+sponsor_cents-coalesce(player_paid_override_cents,player_salary_cents)
        -coalesce(staff_paid_override_cents,staff_salary_cents)
        BETWEEN '-9223372036854775808'::numeric AND '9223372036854775807'::numeric),
    ADD COLUMN paid_player_salary_cents bigint GENERATED ALWAYS AS
      (coalesce(player_paid_override_cents,player_salary_cents)) VIRTUAL,
    ADD COLUMN paid_staff_salary_cents bigint GENERATED ALWAYS AS
      (coalesce(staff_paid_override_cents,staff_salary_cents)) VIRTUAL,
    ADD COLUMN cash_delta_cents bigint GENERATED ALWAYS AS
      ((tv_cents::numeric+sponsor_cents-coalesce(player_paid_override_cents,player_salary_cents)
        -coalesce(staff_paid_override_cents,staff_salary_cents))::bigint) VIRTUAL;

  -- Use the physical expansion of the residual view's predicate in the
  -- partial index. The indexed keys are the save and due date.
  CREATE INDEX save_finance_ai_daily_postings_outstanding_idx
    ON save_finance_ai_daily_postings(account_id,save_id,due_date)
    WHERE player_salary_cents>coalesce(player_paid_override_cents,player_salary_cents)
       OR staff_salary_cents>coalesce(staff_paid_override_cents,staff_salary_cents);
  EXECUTE 'CREATE VIEW save_finance_ai_payroll_residuals WITH (security_invoker=true) AS ' || residual_sql;
  EXECUTE 'CREATE VIEW save_finance_ai_effective_journal WITH (security_invoker=true) AS ' || journal_sql;
  GRANT SELECT ON save_finance_ai_payroll_residuals,save_finance_ai_effective_journal TO futebas_app;
  GRANT INSERT (player_paid_override_cents,staff_paid_override_cents) ON save_finance_ai_daily_postings TO futebas_app;

  IF EXISTS (
    SELECT 1 FROM ai_posting_amounts_before b FULL JOIN save_finance_ai_daily_postings p
      USING (account_id,save_id,club_id,competence,due_date)
    WHERE b.account_id IS NULL OR p.account_id IS NULL OR
      ROW(b.paid_player_salary_cents,b.paid_staff_salary_cents,b.cash_delta_cents) IS DISTINCT FROM
      ROW(p.paid_player_salary_cents,p.paid_staff_salary_cents,p.cash_delta_cents)
  ) THEN
    RAISE EXCEPTION 'AI posting amounts changed during migration 0080' USING ERRCODE='23514';
  END IF;
END;
$migration$;
