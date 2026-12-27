SET LOCAL lock_timeout = '5s';

-- Existing version-zero facts stay readable. Runtime publications may only
-- omit journal_version, whose default is one; an explicit zero requires the
-- migrator and is reserved for a verified legacy recovery import.
REVOKE INSERT ON save_finance_ai_daily_postings,save_finance_ai_late_settlements
  FROM futebas_app;
GRANT INSERT (account_id,save_id,club_id,competence,due_date,posted_game_date,
  event_id,source_sha256,tv_cents,sponsor_cents,player_salary_cents,
  staff_salary_cents,paid_player_salary_cents,paid_staff_salary_cents,tv_count,
  sponsor_count,player_salary_count,staff_salary_count,cash_delta_cents)
  ON save_finance_ai_daily_postings TO futebas_app;
GRANT INSERT (account_id,save_id,club_id,competence,due_date,category,
  payment_date,event_id,amount_cents)
  ON save_finance_ai_late_settlements TO futebas_app;
