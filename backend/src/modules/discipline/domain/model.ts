/** Universal D01. Identity is the roster occurrence, competition AND edition. */
export interface DisciplineState {
  schemaVersion: 1;
  occurrenceId: string;
  competitionId: string;
  editionId: string;
  yellowBalance: number;
  remainingMatches: number;
  effectiveFrom: string;
  revision: number;
}

export type DisciplineCard = "yellow" | "second_yellow" | "red";

export class DisciplineError extends Error {
  constructor(readonly code: string) { super(code); }
}
function validDate(date: unknown): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}

export function validateDiscipline(state: DisciplineState): void {
  if (!state || state.schemaVersion !== 1 || ![state.occurrenceId, state.competitionId, state.editionId].every(id => typeof id === "string" && id.trim().length > 0) ||
      !Number.isInteger(state.yellowBalance) || state.yellowBalance < 0 || state.yellowBalance > 2 ||
      !Number.isInteger(state.remainingMatches) || state.remainingMatches < 0 || state.remainingMatches > 1 ||
      !Number.isSafeInteger(state.revision) || state.revision < 0 || state.revision > 2147483647 ||
      !validDate(state.effectiveFrom)) {
    throw new DisciplineError("discipline_state_invalid");
  }
}

/** Fold the WHOLE match: a second yellow never enters the intermatch balance. */
export function foldDisciplineMatch(before: DisciplineState, cards: readonly DisciplineCard[],
  date: string, played: boolean): DisciplineState {
  validateDiscipline(before);
  if (before.revision === 2147483647) throw new DisciplineError("discipline_revision_overflow");
  if (!validDate(date)) throw new DisciplineError("discipline_date_invalid");
  if (date < before.effectiveFrom) throw new DisciplineError("discipline_retroactive_match");
  if (!played) {
    if (cards.length) throw new DisciplineError("discipline_unplayed_cards");
    return { ...before };
  }
  let yellows = 0;
  let sentOff = false;
  let secondYellow = false;
  for (const card of cards) {
    if (sentOff) throw new DisciplineError("discipline_card_after_removal");
    if (card === "yellow") {
      if (++yellows > 1) throw new DisciplineError("discipline_second_yellow_required");
    } else if (card === "second_yellow") {
      if (yellows !== 1) throw new DisciplineError("discipline_second_yellow_without_first");
      secondYellow = true;
      sentOff = true;
    } else if (card === "red") sentOff = true;
    else throw new DisciplineError("discipline_card_invalid");
  }
  const serving = before.remainingMatches > 0 && date >= before.effectiveFrom;
  if (serving && cards.length) throw new DisciplineError("discipline_suspended_participant");
  const accumulated = before.yellowBalance + (secondYellow ? 0 : yellows);
  return {
    ...before,
    yellowBalance: accumulated >= 3 ? 0 : accumulated,
    remainingMatches: sentOff || accumulated >= 3 ? 1 : serving ? 0 : before.remainingMatches,
    effectiveFrom: sentOff || accumulated >= 3 ? date : before.effectiveFrom,
    revision: before.revision + 1
  };
}

/** New editions have their own identity; never mutate or reuse the previous edition. */
export function beginDisciplineEdition(occurrenceId: string, competitionId: string, editionId: string, date: string): DisciplineState {
  const state: DisciplineState = { schemaVersion: 1, occurrenceId, competitionId, editionId, yellowBalance: 0, remainingMatches: 0, effectiveFrom: date, revision: 0 };
  validateDiscipline(state);
  return state;
}
