import { validateHealth, type HealthState } from "../../player-health/domain/model.js";
import { validateDiscipline, type DisciplineState } from "../../discipline/domain/model.js";
import type { RecoverySnapshot } from "./recovery-snapshot.js";

export const playerConsequenceRecoveryTables = ["save_player_health", "save_player_discipline", "save_player_effect_batches"] as const;
/** Optional tables preserve old copies. New rows are never silently discarded on recovery. */
export function diagnosePlayerConsequenceRecovery(snapshot: RecoverySnapshot): string[] {
  const issues: string[] = [];
  const rows = (name: string) => snapshot.tables[name] ?? [];
  const prepared = rows("save_worlds")[0]?.storage_model === "catalog_base_v2";
  if (prepared && (rows("save_player_health").length || rows("save_player_discipline").length) && snapshot.sharedWorldBase?.invalidPlayerConsequences !== 0) issues.push("PLAYER_CONSEQUENCE_CATALOG_REFERENCE_INVALID");
  const people = new Set(rows("save_world_players").map(row => row.person_id));
  const occurrences = new Set(rows("save_world_players").map(row => row.occurrence_id));
  const commands = new Set(rows("command_receipts").map(row => row.command_id));
  const events = new Map(rows("events").flatMap(event => {
    const p = event.payload;
    return event.event_type === "player-consequences.applied" && typeof p === "object" && p !== null && !Array.isArray(p)
      ? [[JSON.stringify([event.command_id, p.competitionId, p.editionId, p.matchId]), event] as const] : [];
  }));
  for (const table of playerConsequenceRecoveryTables) for (const row of rows(table)) {
    if (row.account_id !== snapshot.save.account_id || row.save_id !== snapshot.save.id) issues.push(`CROSS_SAVE_REFERENCE:${table}`);
    try {
      if (table === "save_player_health") {
        const state = row.state as unknown as HealthState;
        validateHealth(state);
        if (state.personId !== row.person_id || state.revision !== row.revision || (!prepared && !people.has(row.person_id))) issues.push("PLAYER_HEALTH_REFERENCE_INVALID");
      } else if (table === "save_player_discipline") {
        const state = row.state as unknown as DisciplineState;
        validateDiscipline(state);
        if (state.occurrenceId !== row.occurrence_id || state.competitionId !== row.competition_id || state.editionId !== row.edition_id ||
            state.revision !== row.revision || (!prepared && !occurrences.has(row.occurrence_id))) issues.push("PLAYER_DISCIPLINE_REFERENCE_INVALID");
      } else {
        const event = events.get(JSON.stringify([row.command_id, row.competition_id, row.edition_id, row.match_id]));
        if (!commands.has(row.command_id) || !event || typeof row.payload_hash !== "string" || !/^[a-f0-9]{64}$/.test(row.payload_hash)) issues.push("PLAYER_EFFECT_BATCH_ORIGIN_INVALID");
        else if ((event.payload as Record<string, unknown>).payloadHash !== row.payload_hash || String(event.aggregate_revision) !== String(row.applied_revision)) issues.push("PLAYER_EFFECT_BATCH_ORIGIN_INVALID");
      }
    } catch { issues.push(`PLAYER_CONSEQUENCE_STATE_INVALID:${table}`); }
  }
  return issues;
}
