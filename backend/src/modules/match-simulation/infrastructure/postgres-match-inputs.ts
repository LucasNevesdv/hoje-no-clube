import type { Pool } from "pg";
import { SaveLifecycleConflictError } from "../../save-context/application/errors.js";
import { assertSaveContext, type SaveContext } from "../../save-context/domain/model.js";
import { PostgresUnitOfWork } from "../../save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { PostgresTacticsStore } from "../../tactics/infrastructure/postgres-tactics-store.js";
import { PostgresWorldStateReader } from "../../world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { buildMatchTeams, createMatchEligibility, readMatchRosterSnapshot } from "../application/load-tactics-match-input.js";
import type { MatchFixture } from "../domain/model.js";

/** Prepares the teams for a batch of trusted fixtures without creating or writing match attempts. */
export function createPostgresMatchInputLoader(pool: Pool) {
  const unit = new PostgresUnitOfWork(pool);
  return (context: SaveContext, fixtures: readonly MatchFixture[]) => {
    assertSaveContext(context);
    if (!fixtures.length) return Promise.resolve([]);
    const scope = { ...context };
    const requested = structuredClone(fixtures);
    return unit.execute(async transaction => {
      if (await transaction.saves.isWorldAdvanceProcessing(scope)) {
        throw new SaveLifecycleConflictError("Aguarde o calendário concluir os efeitos deste dia.");
      }
      const world = new PostgresWorldStateReader(transaction);
      const tactics = new PostgresTacticsStore(transaction);
      return readMatchRosterSnapshot({
        getMatchPreparationData: world.getMatchPreparationData.bind(world), readMany: tactics.readMany.bind(tactics)
      }, scope, requested);
    }, { isolationLevel: "REPEATABLE READ", readOnly: true })
      .then(snapshot => {
        if (!snapshot) return [];
        const evaluate = createMatchEligibility(snapshot.origin);
        return requested.map(fixture => buildMatchTeams(snapshot, fixture, undefined, evaluate));
      });
  };
}
