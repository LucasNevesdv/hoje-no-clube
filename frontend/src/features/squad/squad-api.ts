import { request } from "../../api/saves-api.js";
export interface SquadPlayer {
  occurrenceId: string; name: string; clubId: string | null; ageYears: number | null; ageBasis: string;
  primaryPosition: string; secondaryPositions: string[]; overall: number;
  attributes: Record<string, number>; initialState: Record<string, unknown> | null;
  profile: Record<string, unknown> | null;
  contract: { yearsRemaining: number; monthlySalaryCents: string; remaining: {
    startsOn: string | null; endsOn: string | null; state: "active" | "future" | "expired" | "unknown";
    years: number | null; months: number | null; totalMonths: number | null; days: number | null;
    text: string; withinSixMonths: boolean
  }; precontractEligible: boolean } | null;
}
export interface PlayerProfile extends Omit<SquadPlayer, "profile" | "initialState" | "clubId"> {
  club: { id: string; name: string } | null;
  potential: { status: string; minimum: number | null; maximum: number | null; confidence: number | null };
  history: { preCareer: { status: string }; career: { status: string } };
}
export const getRoster = (saveId: string, clubId: string, signal: AbortSignal) => request<{ players: SquadPlayer[] }>(`/saves/${saveId}/world/roster?clubId=${encodeURIComponent(clubId)}`, { signal });
export const getPlayer = (saveId: string, id: string, signal: AbortSignal) => request<PlayerProfile>(`/saves/${saveId}/world/players/${encodeURIComponent(id)}`, { signal });
export const getSquadCount = (saveId: string, clubId: string, signal: AbortSignal) => request<{ total: number }>(`/saves/${saveId}/world/players?clubId=${encodeURIComponent(clubId)}&pageSize=1`, { signal });
