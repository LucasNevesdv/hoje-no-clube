import { drawOtherClubContractYears, type ChosenClubContractAssignment } from "./initial-contracts.js";

export type WorldPlayerMarketStatus = "free" | "contracted" | "listed_for_transfer" | "listed_for_loan";

export interface PlayerStateOverride {
  clubOverridePresent: boolean;
  clubId: string | null;
  stateOverrides: Record<string, unknown>;
}

export interface PlayerContractOverride {
  state: "active" | "released";
  clubId: string | null;
  yearsRemaining: number | null;
  monthlySalaryCents: string | null;
}

export interface EffectiveContract {
  clubId: string;
  yearsRemaining: number;
  monthlySalaryCents: string;
  assignmentKind: "chosen-club-even-split" | "chosen-club-odd-split" | "other-club-draw" | "career-change";
}

const explicitMarketStatuses = new Set<WorldPlayerMarketStatus>(["listed_for_transfer", "listed_for_loan"]);

export function resolvePlayerMarketStatus(
  currentClubId: string | null,
  explicitStatus: unknown
): WorldPlayerMarketStatus {
  if (currentClubId === null) {
    if (explicitStatus !== undefined && explicitStatus !== null && explicitStatus !== "free") {
      throw new Error("PLAYER_MARKET_STATUS_INVALID");
    }
    return "free";
  }
  if (explicitStatus === undefined || explicitStatus === null || explicitStatus === "contracted") return "contracted";
  if (typeof explicitStatus === "string" && explicitMarketStatuses.has(explicitStatus as WorldPlayerMarketStatus)) {
    return explicitStatus as WorldPlayerMarketStatus;
  }
  throw new Error("PLAYER_MARKET_STATUS_INVALID");
}

export function resolvePlayerState<T extends Record<string, unknown>>(
  baseState: T,
  originalClubId: string | null,
  override?: PlayerStateOverride | null
): T & Record<string, unknown> {
  const clubId = override?.clubOverridePresent ? override.clubId : originalClubId;
  const changes = override?.stateOverrides ?? {};
  const initial = baseState.initialState;
  const patch = changes.initialState;
  const initialState = Object.hasOwn(changes, "initialState") && initial && patch && typeof initial === "object" && typeof patch === "object" && !Array.isArray(initial) && !Array.isArray(patch)
    ? { ...initial, ...patch } : Object.hasOwn(changes, "initialState") ? patch : initial;
  return { ...baseState, ...changes, ...(Object.hasOwn(baseState, "initialState") || Object.hasOwn(changes, "initialState") ? { initialState } : {}), clubId };
}

export function resolvePlayerContract(input: {
  seed: string;
  selectedClubId: string;
  occurrenceId: string;
  originalClubId: string | null;
  currentClubId: string | null;
  initialMonthlySalaryCents: string;
  selectedClubAssignment?: ChosenClubContractAssignment;
  override?: PlayerContractOverride | null;
}): EffectiveContract | null {
  const change = input.override;
  if (change?.state === "released") {
    if (input.currentClubId !== null || change.clubId !== null || change.yearsRemaining !== null || change.monthlySalaryCents !== null) {
      throw new Error("PLAYER_RELEASE_OVERRIDE_INVALID");
    }
    return null;
  }
  if (change?.state === "active") {
    if (!change.clubId || change.clubId !== input.currentClubId || !change.yearsRemaining || !change.monthlySalaryCents || !/^\d+$/.test(change.monthlySalaryCents)) {
      throw new Error("PLAYER_ACTIVE_CONTRACT_OVERRIDE_INVALID");
    }
    return {
      clubId: change.clubId,
      yearsRemaining: change.yearsRemaining,
      monthlySalaryCents: change.monthlySalaryCents,
      assignmentKind: "career-change"
    };
  }
  if (input.currentClubId === null) {
    if (input.originalClubId !== null) throw new Error("PLAYER_RELEASE_OVERRIDE_MISSING");
    return null;
  }
  if (input.originalClubId === null || input.originalClubId !== input.currentClubId) {
    throw new Error("PLAYER_TRANSFER_OVERRIDE_MISSING");
  }
  if (input.originalClubId === input.selectedClubId) {
    const assignment = input.selectedClubAssignment;
    if (!assignment || assignment.occurrenceId !== input.occurrenceId) throw new Error("CHOSEN_CLUB_ASSIGNMENT_MISSING");
    return {
      clubId: input.currentClubId,
      yearsRemaining: assignment.yearsRemaining,
      monthlySalaryCents: input.initialMonthlySalaryCents,
      assignmentKind: assignment.assignmentKind
    };
  }
  return {
    clubId: input.currentClubId,
    yearsRemaining: drawOtherClubContractYears(input.seed, input.originalClubId, input.occurrenceId),
    monthlySalaryCents: input.initialMonthlySalaryCents,
    assignmentKind: "other-club-draw"
  };
}

export function resolveClubBalance(baseBalanceCents: string, overrides?: Record<string, unknown> | null): string {
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, "balanceCents")) {
    const value = overrides.balanceCents;
    if (typeof value !== "string" || !/^-?\d+$/.test(value)) throw new Error("CLUB_BALANCE_OVERRIDE_INVALID");
    return value;
  }
  if (!/^-?\d+$/.test(baseBalanceCents)) throw new Error("BASE_CLUB_BALANCE_INVALID");
  return baseBalanceCents;
}
