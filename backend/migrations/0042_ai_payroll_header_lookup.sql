-- Detail FK and statement validator probe a newly inserted group by ID.
-- A leading group_obligation_id index prevents repeated scans of the business
-- key index while preserving group ID scope to (account_id, save_id).
CREATE INDEX save_finance_ai_payroll_groups_group_lookup_idx
  ON save_finance_ai_payroll_groups(group_obligation_id, account_id, save_id);
