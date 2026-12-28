import type { Pool, PoolClient } from "pg";
import { verifyDatabaseIdentity } from "../../src/modules/save-context/infrastructure/postgres/migration-runner.js";

interface FixtureRoster {
  accountId: string;
  saveId: string;
  catalogVersion: string;
  clubId: string;
  effectiveOn: string;
  remaining: number;
  selection: { releaseIds: readonly string[] } | { keepIds: readonly string[] };
}

interface PlayerState {
  occurrence_id: string;
  original_club_id: string | null;
  current_club_id: string | null;
  club_override: unknown;
  contract_override: unknown;
  release_recorded: boolean;
}

const state = (db: PoolClient, scope: FixtureRoster, version: number) => db.query<PlayerState>(
  `SELECT b.occurrence_id,b.original_club_id,
      CASE WHEN p.club_override_present THEN p.club_id ELSE b.original_club_id END AS current_club_id,
      to_jsonb(p) AS club_override,to_jsonb(c) AS contract_override,
      (p.club_override_present AND p.club_id IS NULL AND c.state='released' AND EXISTS (
        SELECT 1 FROM save_finance_salary_cuts cut
        WHERE cut.account_id=$1 AND cut.save_id=$2 AND cut.kind='player' AND cut.subject_id=b.occurrence_id
          AND cut.effective_on <= $5::date
      )) AS release_recorded
    FROM catalog_world_player_base b
    LEFT JOIN save_world_player_overrides p ON p.account_id=$1 AND p.save_id=$2 AND p.occurrence_id=b.occurrence_id
    LEFT JOIN save_world_player_contract_overrides c ON c.account_id=$1 AND c.save_id=$2 AND c.occurrence_id=b.occurrence_id
    WHERE b.source_sha256=$3 AND b.projection_version=$4 ORDER BY b.occurrence_id`,
  [scope.accountId, scope.saveId, scope.catalogVersion, version, scope.effectiveOn]
);

/** Creates an intentionally small roster in a disposable prepared-base test save. */
export async function releaseFixturePlayers(pool: Pool, scope: FixtureRoster): Promise<number> {
  await verifyDatabaseIdentity(pool, "test", "futebas_migrator");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await client.query<{ world_base_version: number; world_date: string }>(
      `SELECT w.world_base_version,w.world_date::text
       FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
       WHERE s.account_id=$1 AND s.id=$2 AND s.catalog_version_sha256=$3 AND s.club_id=$4
         AND s.lifecycle_state='ready' AND w.storage_model='catalog_base_v2' FOR UPDATE OF s`,
      [scope.accountId, scope.saveId, scope.catalogVersion, scope.clubId]
    );
    const world = target.rows[0];
    if (!world || world.world_date !== scope.effectiveOn) throw new Error("FIXTURE_RELEASE_SAVE_OR_DATE_MISMATCH");

    const before = (await state(client, scope, world.world_base_version)).rows;
    const original = new Map(before.filter(row => row.original_club_id === scope.clubId)
      .map(row => [row.occurrence_id, row]));
    const current = before.filter(row => row.current_club_id === scope.clubId);
    if (current.some(row => !original.has(row.occurrence_id))) throw new Error("FIXTURE_RELEASE_UNEXPECTED_INCOMING_PLAYER");
    const selectors = new Set("releaseIds" in scope.selection ? scope.selection.releaseIds : scope.selection.keepIds);
    if ([...selectors].some(id => !original.has(id))) throw new Error("FIXTURE_RELEASE_UNKNOWN_OR_FOREIGN_PLAYER");

    const release = "releaseIds" in scope.selection
      ? [...selectors].map(id => original.get(id)!).filter(row => {
        if (row.release_recorded) return false;
        if (row.current_club_id !== scope.clubId) throw new Error("FIXTURE_RELEASE_PLAYER_ALREADY_CHANGED");
        return true;
      })
      : current.filter(row => !selectors.has(row.occurrence_id));
    if (current.length - release.length !== scope.remaining ||
        ("keepIds" in scope.selection && ![...selectors].every(id => original.get(id)?.current_club_id === scope.clubId))) {
      throw new Error("FIXTURE_RELEASE_UNEXPECTED_ROSTER_SIZE");
    }
    const ids = release.map(row => row.occurrence_id);
    if (!ids.length) {
      await client.query("COMMIT");
      return 0;
    }
    const params = [scope.accountId, scope.saveId, ids];
    const clubWrites = await client.query(
      `INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
      SELECT $1,$2,occurrence_id,true,NULL FROM unnest($3::text[]) AS players(occurrence_id)
      ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET club_override_present=true,club_id=NULL`,
      params
    );
    const contractWrites = await client.query(
      `INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state)
      SELECT $1,$2,occurrence_id,'released' FROM unnest($3::text[]) AS players(occurrence_id)
      ON CONFLICT(account_id,save_id,occurrence_id) DO UPDATE SET state='released',club_id=NULL,
        years_remaining=NULL,monthly_salary_cents=NULL`, params
    );
    await client.query(
      `INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
      SELECT $1,$2,'player',occurrence_id,$4::date,'qa.fixture.roster-release',occurrence_id
      FROM unnest($3::text[]) AS players(occurrence_id)
      ON CONFLICT(account_id,save_id,kind,subject_id,effective_on) DO NOTHING`, [...params, scope.effectiveOn]
    );
    const after = (await state(client, scope, world.world_base_version)).rows;
    const changed = new Set(ids);
    const untouched = (rows: PlayerState[]) => rows.filter(row => !changed.has(row.occurrence_id));
    if (clubWrites.rowCount !== ids.length || contractWrites.rowCount !== ids.length ||
        after.filter(row => row.current_club_id === scope.clubId).length !== scope.remaining ||
        after.filter(row => changed.has(row.occurrence_id) && row.release_recorded).length !== ids.length ||
        JSON.stringify(untouched(before)) !== JSON.stringify(untouched(after))) {
      throw new Error("FIXTURE_RELEASE_STATE_DIVERGED");
    }
    await client.query("COMMIT");
    return ids.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
