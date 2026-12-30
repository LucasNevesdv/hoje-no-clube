import { calendarDate } from "../../tactics/domain/contract-dates.js";
import { readEvidenceValue } from "../../competition-catalog/domain/cup/tie-resolution.js";
import type { EvidenceClaim } from "../../competition-catalog/domain/model.js";

export interface DisciplineEditionContext {
  competitionId: string;
  editionId: string;
  status: "active" | "closed" | "unknown";
}
export function disciplineEditionContext(competitionId: string, editionId: string, on: string,
  definition: unknown, unresolved: boolean): DisciplineEditionContext {
  const result = (status: DisciplineEditionContext["status"]) => ({ competitionId, editionId, status });
  if (!definition || typeof definition !== "object" || Array.isArray(definition)) return result("unknown");
  const edition = (definition as Record<string, unknown>).edition;
  if (!edition || typeof edition !== "object" || Array.isArray(edition)) return result("unknown");
  const fields = edition as Record<string, unknown>, calendar = fields.calendar;
  if (fields.competitionId !== competitionId || fields.id !== editionId || !calendar || typeof calendar !== "object" || Array.isArray(calendar)) return result("unknown");
  const claims = calendar as Record<string, unknown>;
  const start = calendarDate(readEvidenceValue(claims.officialStart as EvidenceClaim<string> | undefined));
  const end = calendarDate(readEvidenceValue(claims.officialEnd as EvidenceClaim<string> | undefined));
  if (!calendarDate(on) || start === null || end === null || start > end) return result("unknown");
  // The edition's own approved window crosses civil years. Phase windows never reset discipline.
  if (on <= end) return result("active");
  return result(unresolved ? "unknown" : "closed");
}
