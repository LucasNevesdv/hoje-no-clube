import { validateDiscipline, type DisciplineState } from "../domain/model.js";
import type { PostgresQueryExecutor } from "../../save-context/infrastructure/postgres/postgres-transaction.js";
import type { SaveContext } from "../../save-context/domain/model.js";
import type { PlayerConsequenceRead } from "../../player-health/application/player-consequences.js";
/** Edition-scoped batch lookup; membership includes suspended athletes outside the match sheet. */
export async function readDisciplineRecords(tx: PostgresQueryExecutor, scope: SaveContext, request: PlayerConsequenceRead): Promise<DisciplineState[]> {
  const result = await tx.query<{ state: DisciplineState }>(`SELECT d.state FROM save_player_discipline d
    WHERE d.account_id=$1 AND d.save_id=$2
    AND ($3::text IS NULL OR d.competition_id=$3) AND ($4::text IS NULL OR d.edition_id=$4)
    AND (d.occurrence_id=ANY($5::text[]) OR EXISTS(SELECT 1 FROM save_effective_player_identities p
      WHERE p.account_id=d.account_id AND p.save_id=d.save_id AND p.occurrence_id=d.occurrence_id AND p.club_id=ANY($6::text[])))`,
  [scope.accountId, scope.saveId, request.competitionId ?? null, request.editionId ?? null, request.occurrenceIds ?? [], request.clubIds ?? []]);
  for (const row of result.rows) validateDiscipline(row.state);
  return result.rows.map(row => row.state);
}
