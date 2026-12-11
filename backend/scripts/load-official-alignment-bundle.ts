import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { prepareSchedule, type AlignmentDefinition } from "../src/modules/world-initialization/domain/pre-entry-sport.js";

const bundlePath = resolve("data/catalog/alignments/official-2027-v1.json");

interface OfficialAlignmentBundle {
  schemaVersion: "futebas-official-alignment-bundle-v1";
  sourceCatalogSha256: string;
  editions: Array<{
    divisionId: string;
    seasonLabel: string;
    definition: AlignmentDefinition;
  }>;
}

export async function loadOfficialAlignmentBundle(pool: Pool, sourceCatalogSha256: string): Promise<{ applied: number; matched: boolean }> {
  let bundle: OfficialAlignmentBundle;
  try {
    bundle = JSON.parse(await readFile(bundlePath, "utf8")) as OfficialAlignmentBundle;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return { applied: 0, matched: false };
    throw error;
  }
  if (bundle.schemaVersion !== "futebas-official-alignment-bundle-v1" || !/^[0-9a-f]{64}$/.test(bundle.sourceCatalogSha256)) {
    throw new Error("BUNDLE_ALIGNMENT_INVALID_HEADER");
  }
  if (bundle.sourceCatalogSha256 !== sourceCatalogSha256) return { applied: 0, matched: false };
  if (bundle.editions.length !== 3) throw new Error("BUNDLE_ALIGNMENT_EXPECTED_THREE_EDITIONS");

  const client = await pool.connect();
  let applied = 0;
  try {
    await client.query("BEGIN");
    for (const entry of bundle.editions) {
      const definition = entry.definition;
      const group = definition.edition.phases[0]?.groups[0];
      if (definition.edition.seasonLabel !== entry.seasonLabel || !group || !group.participantClubIds?.length) {
        throw new Error(`BUNDLE_ALIGNMENT_EDITION_INVALID:${entry.divisionId}:${entry.seasonLabel}`);
      }
      const division = await client.query<{ club_ids: string[] }>(
        `SELECT COALESCE(array_agg(c.id ORDER BY c.id), ARRAY[]::text[]) AS club_ids
         FROM catalog_divisions d JOIN catalog_clubs c
           ON c.source_sha256=d.source_sha256 AND c.division_id=d.id
         WHERE d.source_sha256=$1 AND d.id=$2 GROUP BY d.id`,
        [sourceCatalogSha256, entry.divisionId]
      );
      const expectedIds = division.rows[0]?.club_ids;
      const participants = [...group.participantClubIds].sort();
      if (!expectedIds || JSON.stringify(participants) !== JSON.stringify(expectedIds)) {
        throw new Error(`BUNDLE_ALIGNMENT_PARTICIPANTS_DIVERGE:${entry.divisionId}:${entry.seasonLabel}`);
      }
      const matches = prepareSchedule(definition);
      const expectedMatchCount = participants.length * (participants.length - 1) * definition.edition.phases[0]!.roundRobin!.legsPerPairing / 2;
      if (matches.length !== expectedMatchCount || definition.datedMatches?.length !== expectedMatchCount) {
        throw new Error(`BUNDLE_ALIGNMENT_MATCH_COUNT_DIVERGE:${entry.divisionId}:${entry.seasonLabel}`);
      }
      const result = await client.query(
        `INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition)
         VALUES($1,$2,$3,$4::jsonb)
         ON CONFLICT(source_sha256,division_id,season_label) DO UPDATE
           SET definition=excluded.definition
           WHERE catalog_alignment_editions.definition IS DISTINCT FROM excluded.definition`,
        [sourceCatalogSha256, entry.divisionId, entry.seasonLabel, JSON.stringify(definition)]
      );
      applied += result.rowCount ?? 0;
    }
    await client.query("COMMIT");
    return { applied, matched: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
