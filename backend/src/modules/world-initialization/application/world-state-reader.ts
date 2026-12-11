import type { SaveContext } from "../../save-context/domain/model.js";

export class WorldQueryError extends Error {
  constructor(readonly code: string) { super(code); }
}

export interface WorldRosterPlayer {
  occurrenceId: string;
  personId: string;
  name: string;
  clubId: string | null;
  ageYears: number | null;
  ageBasis: string;
  overall: number;
  primaryPosition: string;
  secondaryPositions: string[];
  attributes: unknown;
  summaryAttributes: unknown;
  overallByPosition: unknown;
  potential: unknown;
  profile: unknown;
  initialState: unknown;
  financialData: unknown;
  contractData: unknown;
  contract: { yearsRemaining: number; monthlySalaryCents: string; assignmentKind: string } | null;
}

export interface WorldRosterResult {
  saveId: string;
  clubId: string | null;
  worldDate: string;
  catalogVersion: string;
  worldBaseVersion: number;
  rulesVersion: number;
  players: WorldRosterPlayer[];
}

export interface WorldStandingsResult {
  saveId: string;
  divisionId: string;
  worldDate: string;
  available: boolean;
  reason: "alignment_data_missing" | "calendar_unconfigured" | null;
  missing: string[];
  tables: Array<{ editionId: string; phaseId: string; groupId: string; rows: unknown[] }>;
}

export interface WorldStateReader {
  getRoster(context: SaveContext, clubId: string | null): Promise<WorldRosterResult>;
  getFreeAgents(context: SaveContext): Promise<WorldRosterResult>;
  getStandings(context: SaveContext, divisionId: string): Promise<WorldStandingsResult>;
}
