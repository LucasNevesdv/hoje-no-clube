const worldIntegrityFailures = new Set([
  "WORLD_DATE_DIVERGED", "TARGET_ALREADY_PASSED", "JOB_LEASE_LOST", "DAY_ALREADY_CONFIRMED",
  "PROCESSING_DATE_MISSING", "MANUAL_MATCH_BARRIER",
  "FINANCE_OBLIGATION_ORIGIN_CONFLICT"
]);

const permanentRecurringReasons = new Set([
  "FINANCE_OBLIGATION_ORIGIN_CONFLICT",
  "FINANCE_RECURRING_CAREER_ORIGIN_MISSING",
  "FINANCE_RECURRING_WORLD_SEED_MISSING",
  "FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE",
  "FINANCE_RECURRING_INITIAL_CONTRACT_MISSING",
  "FINANCE_RECURRING_CONTRACT_DATES_MISSING",
  "FINANCE_RECURRING_PLAYER_TERM_OCCURRENCE_INVALID",
  "FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID"
]);

export function isDiagnosticWorldAdvanceFailure(code: string): boolean {
  if (worldIntegrityFailures.has(code)) return true;
  const wrapper = "FINANCE_RECURRING_BLOCKED:";
  if (!code.startsWith(wrapper)) return false;
  const reason = code.slice(wrapper.length);
  const subjectFailure = "FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID:";
  return permanentRecurringReasons.has(reason) ||
    (reason.startsWith(subjectFailure) && reason.length > subjectFailure.length);
}
