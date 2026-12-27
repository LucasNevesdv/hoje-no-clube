SET LOCAL lock_timeout = '5s';

-- A resumed career can publish a past-due competence on its processing day.
-- Keep the original due date while recording the actual publication date.
DO $$
DECLARE old_constraint text;
BEGIN
  SELECT c.conname INTO old_constraint
    FROM pg_constraint c
   WHERE c.conrelid='save_finance_ai_journal_entries'::regclass
     AND c.contype='c'
     AND pg_get_constraintdef(c.oid) LIKE '%payment_date = due_date%';
  IF old_constraint IS NULL THEN
    RAISE EXCEPTION 'AI journal payment-date constraint is missing';
  END IF;
  EXECUTE format('ALTER TABLE save_finance_ai_journal_entries DROP CONSTRAINT %I',old_constraint);
END;
$$;
ALTER TABLE save_finance_ai_journal_entries
  ADD CONSTRAINT save_finance_ai_journal_payment_date_check
  CHECK ((source_kind='due' AND payment_date>=due_date) OR
    (source_kind='late' AND payment_date>due_date AND
      category IN ('salario_jogadores','salario_funcionarios')));
