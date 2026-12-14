-- Limit obligation pairing checks to the debit/credit side they validate.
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
         AND debit.amount_cents < 0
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
         AND credit.amount_cents > 0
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
