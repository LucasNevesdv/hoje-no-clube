SET LOCAL lock_timeout = '5s';

-- A category may be settled on the due date, later by the AI, or manually
-- after takeover. All consumers use the same residual per original category.
CREATE VIEW save_finance_ai_payroll_residuals WITH (security_invoker = true) AS
SELECT p.account_id, p.save_id, p.club_id, p.competence, p.due_date, p.event_id, v.category,
       v.total_cents - v.paid_cents - COALESCE((
         SELECT sum(l.amount_cents) FROM save_finance_ai_late_settlements l
         WHERE l.account_id=p.account_id AND l.save_id=p.save_id AND l.club_id=p.club_id
           AND l.competence=p.competence AND l.due_date=p.due_date AND l.category=v.category
       ), 0) - COALESCE((
         SELECT sum(t.amount_cents) FROM save_finance_transactions t
         WHERE t.account_id=p.account_id AND t.save_id=p.save_id
           AND t.transaction_type='obligation_payment' AND t.source_type='finance.ai-summary-settlement'
           AND CASE WHEN t.source_id IS JSON ARRAY THEN t.source_id::jsonb END
               = jsonb_build_array(p.club_id,p.competence::text,p.due_date::text,v.category)
       ), 0) AS amount_cents
FROM save_finance_ai_daily_postings p
CROSS JOIN LATERAL (VALUES
  ('salario_jogadores', p.player_salary_cents, p.paid_player_salary_cents),
  ('salario_funcionarios', p.staff_salary_cents, p.paid_staff_salary_cents)
) v(category,total_cents,paid_cents)
WHERE (p.player_salary_cents>p.paid_player_salary_cents OR p.staff_salary_cents>p.paid_staff_salary_cents)
  AND v.total_cents>v.paid_cents;

GRANT SELECT ON save_finance_ai_payroll_residuals TO futebas_app;

CREATE OR REPLACE FUNCTION protect_settled_obligation_reversal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM save_finance_obligations
    WHERE account_id=NEW.account_id AND save_id=NEW.save_id
      AND settlement_transaction_id=NEW.original_transaction_id
  ) OR EXISTS (
    SELECT 1 FROM save_finance_transactions
    WHERE account_id=NEW.account_id AND save_id=NEW.save_id
      AND transaction_id=NEW.original_transaction_id AND transaction_type='obligation_payment'
      AND source_type='finance.ai-summary-settlement'
  ) THEN
    RAISE EXCEPTION 'settled obligation transactions cannot be reversed without reversing the obligation'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

-- Inspect the full statement, including an original inserted in the same batch.
DROP TRIGGER save_finance_obligation_reversal_guard ON save_finance_transactions;
CREATE TRIGGER save_finance_obligation_reversal_guard AFTER INSERT ON save_finance_transactions
  FOR EACH ROW WHEN (NEW.transaction_type='movement_reversal')
  EXECUTE FUNCTION protect_settled_obligation_reversal();
