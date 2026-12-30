import type { SaveContext } from "../../save-context/domain/model.js";
import type { PostgresQueryExecutor } from "../../save-context/infrastructure/postgres/postgres-transaction.js";
import { disciplineEditionContext, type DisciplineEditionContext } from "../domain/edition-context.js";

export type DisciplineEditionRequest = Pick<DisciplineEditionContext, "competitionId" | "editionId">;
/** No LIMIT or next-match heuristic: unfinished fixtures/phases/conflicts prevent declaring an edition closed. */
export async function readDisciplineEditionContexts(db: PostgresQueryExecutor, scope: SaveContext,
  requests: readonly DisciplineEditionRequest[], on: string): Promise<DisciplineEditionContext[]> {
  if (!requests.length) return [];
  const unique = new Map(requests.map(request => [JSON.stringify([request.competitionId, request.editionId]), request]));
  const rows = await db.query<{ competitionId: string; editionId: string; definition: unknown; unresolved: boolean }>(`SELECT wanted."competitionId",wanted."editionId",e.definition,
    EXISTS(SELECT 1 FROM save_world_calendar_matches m WHERE m.account_id=$1 AND m.save_id=$2
      AND m.edition_id=wanted."editionId" AND m.competition_id=wanted."competitionId" AND m.state<>'confirmed') AS unresolved
    FROM jsonb_to_recordset($3::jsonb) AS wanted("competitionId" text,"editionId" text)
    LEFT JOIN save_world_editions e ON e.account_id=$1 AND e.save_id=$2 AND e.edition_id=wanted."editionId"`,
  [scope.accountId, scope.saveId, JSON.stringify([...unique.values()])]);
  const potential = rows.rows.filter(row => disciplineEditionContext(row.competitionId, row.editionId, on, row.definition, row.unresolved).status === "closed");
  const blocked = new Set<string>();
  if (potential.length) {
    const plans = await db.query<{ pending: unknown[]; waiting: unknown[]; conflicts: unknown[] }>(`SELECT
      jsonb_path_query_array(plan,'$.pending[*].fixture.editionId') AS pending,
      jsonb_path_query_array(plan,'$.waitingPhases[*].editionId') AS waiting,
      jsonb_path_query_array(plan,'$.diagnostics[*].matchKeys[*]') AS conflicts
      FROM save_calendar_publications WHERE account_id=$1 AND save_id=$2`, [scope.accountId, scope.saveId]);
    for (const plan of plans.rows) {
      for (const id of [...plan.pending, ...plan.waiting]) if (typeof id === "string") blocked.add(id);
      for (const encoded of plan.conflicts) {
        try { const match = typeof encoded === "string" ? JSON.parse(encoded) as unknown : undefined;
          if (!Array.isArray(match) || typeof match[0] !== "string") { for (const row of potential) blocked.add(row.editionId); }
          else blocked.add(match[0]);
        } catch { for (const row of potential) blocked.add(row.editionId); }
      }
    }
  }
  return rows.rows.map(row => disciplineEditionContext(row.competitionId, row.editionId, on, row.definition, row.unresolved || blocked.has(row.editionId)));
}
