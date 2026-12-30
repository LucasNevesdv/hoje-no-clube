import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { calculateStandings, prepareSchedule, PRE_ENTRY_SPORT_VERSION, type AlignmentDefinition } from "../../domain/pre-entry-sport.js";
import { divisionTemporalState, resolveSelectedWorldDate } from "../../domain/world-calendar.js";

export const WORLD_BASE_PROJECTION_VERSION = 1;
export const WORLD_RULES_VERSION = 3;

interface DivisionRow {
  id: string;
  competition_season: unknown;
  extra_fields: Record<string, unknown>;
}

interface EditionRow {
  division_id: string;
  season_label: string;
  definition: AlignmentDefinition;
}

export interface PreparedWorldBase {
  sourceSha256: string;
  projectionVersion: number;
  rulesVersion: number;
  reused: boolean;
  preparationMs: number;
  playerCount: number;
  clubCount: number;
  divisionCount: number;
  calendarRowCount: number;
  editionCount: number;
  matchCount: number;
  preparedBytes: number;
}

export class PostgresWorldBasePreparation {
  constructor(private readonly pool: Pool) {}

  async prepare(sourceSha256: string): Promise<PreparedWorldBase> {
    if (!/^[0-9a-f]{64}$/.test(sourceSha256)) throw new Error("CATALOG_HASH_INVALID");
    const startedAt = performance.now();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [sourceSha256]);
      const imported = await client.query<{ status: string; imported_counts: Record<string, number> | null }>(
        "SELECT status, imported_counts FROM catalog_import_versions WHERE source_sha256 = $1 FOR SHARE",
        [sourceSha256]
      );
      if (imported.rows[0]?.status !== "complete") throw new Error("CATALOG_VERSION_NOT_COMPLETE");
      const editionsResult = await client.query<EditionRow>(
        `SELECT division_id, season_label, definition FROM catalog_alignment_editions
         WHERE source_sha256 = $1 ORDER BY division_id, season_label`, [sourceSha256]
      );
      const identities = await client.query<{ occurrence_id: string; person_id: string }>(
        `SELECT occurrence_id,person_id::text FROM identity_occurrence_assignments
         WHERE source_sha256=$1 ORDER BY occurrence_id`, [sourceSha256]
      );
      const inputHash = createHash("sha256").update(JSON.stringify(editionsResult.rows));
      for (const identity of identities.rows) inputHash.update(`\n${identity.occurrence_id}\u0000${identity.person_id}`);
      const alignmentFingerprint = inputHash.digest("hex");
      const prior = await client.query<{
        projection_version: number; projection_schema_version: number; rules_version: number; is_current: boolean; alignment_fingerprint: string; player_count: number; club_count: number; division_count: number; calendar_row_count: number;
        edition_count: number; match_count: number; prepared_bytes: string; preparation_ms: number;
      }>(
        `SELECT projection_version, projection_schema_version, rules_version, is_current, alignment_fingerprint, player_count, club_count, division_count, calendar_row_count, edition_count, match_count,
           prepared_bytes::text, preparation_ms
         FROM catalog_world_base_versions WHERE source_sha256 = $1 ORDER BY projection_version DESC LIMIT 1`,
        [sourceSha256]
      );
      if (prior.rows[0]?.alignment_fingerprint === alignmentFingerprint &&
          prior.rows[0].projection_schema_version === WORLD_BASE_PROJECTION_VERSION &&
          prior.rows[0].rules_version === WORLD_RULES_VERSION && prior.rows[0].is_current) {
        const row = prior.rows[0];
        await client.query('SELECT refresh_catalog_monthly_payroll($1,$2::smallint)', [sourceSha256,row.projection_version]);
        await client.query("COMMIT");
        return {
          sourceSha256, projectionVersion: row.projection_version, rulesVersion: row.rules_version, reused: true,
          preparationMs: Math.round(performance.now() - startedAt),
          playerCount: row.player_count, clubCount: row.club_count, divisionCount: row.division_count,
          calendarRowCount: row.calendar_row_count, editionCount: row.edition_count,
          matchCount: row.match_count, preparedBytes: Number(row.prepared_bytes)
        };
      }
      const projectionVersion = prior.rows[0] ? prior.rows[0].projection_version + 1 : WORLD_BASE_PROJECTION_VERSION;
      if (projectionVersion > 32767) throw new Error("WORLD_BASE_VERSION_EXHAUSTED");

      const expected = imported.rows[0]!.imported_counts;
      if (!expected) throw new Error("CATALOG_COUNTS_MISSING");
      if (identities.rowCount !== expected.playerOccurrences) throw new Error("WORLD_BASE_IDENTITY_COUNT_MISMATCH");
      const invalidPlayer = await client.query<{ id: string }>(
        `SELECT p.id FROM catalog_players p
         WHERE p.source_sha256=$1 AND NOT p.is_free AND (
           p.club_id IS NULL OR p.financial_data->>'salario_mensal' IS NULL OR
           p.financial_data->>'salario_mensal' !~ '^\\d+(?:\\.\\d{1,2})?$' OR
           (p.financial_data->>'salario_mensal')::numeric > 92233720368547758.07
         ) LIMIT 1`, [sourceSha256]
      );
      if (invalidPlayer.rows[0]) throw new Error(`WORLD_BASE_PLAYER_CONTRACT_DATA_INVALID:${invalidPlayer.rows[0].id}`);
      await client.query(
        `INSERT INTO catalog_world_base_versions
          (source_sha256, projection_version, projection_schema_version, rules_version, alignment_fingerprint, player_count, club_count, division_count,
           calendar_row_count, edition_count, match_count, prepared_bytes, preparation_ms)
         VALUES ($1,$2,$3,$4,$5,0,0,0,0,0,0,0,0)`, [sourceSha256, projectionVersion, WORLD_BASE_PROJECTION_VERSION, WORLD_RULES_VERSION, alignmentFingerprint]
      );
      await this.clearUnpublishedRows(client, sourceSha256, projectionVersion);

      const players = await client.query(
        `INSERT INTO catalog_world_player_base(source_sha256, projection_version, occurrence_id, person_id, original_club_id)
         SELECT p.source_sha256, $2, p.id, i.person_id, CASE WHEN p.is_free THEN NULL ELSE p.club_id END
         FROM catalog_players p
         JOIN identity_occurrence_assignments i ON i.source_sha256 = p.source_sha256 AND i.occurrence_id = p.id
         WHERE p.source_sha256 = $1`, [sourceSha256, projectionVersion]
      );
      if (players.rowCount !== expected.playerOccurrences) throw new Error("WORLD_BASE_IDENTITY_COUNT_MISMATCH");

      const clubRows = await client.query<{ id: string; financial_data: Record<string, unknown> }>(
        "SELECT id, financial_data FROM catalog_clubs WHERE source_sha256 = $1 ORDER BY id", [sourceSha256]
      );
      const clubs = clubRows.rows.map((club) => ({
        club_id: club.id,
        balance_cents: moneyCents(club.financial_data?.caixa_inicial, `saldo inicial de ${club.id}`)
      }));
      await client.query(
        `INSERT INTO catalog_world_club_base(source_sha256, projection_version, club_id, balance_cents)
         SELECT $1, $2, club_id, balance_cents::bigint FROM jsonb_to_recordset($3::jsonb)
           AS row(club_id text, balance_cents text)`, [sourceSha256, projectionVersion, JSON.stringify(clubs)]
      );

      const divisionsResult = await client.query<DivisionRow>(
        "SELECT id, competition_season, extra_fields FROM catalog_divisions WHERE source_sha256 = $1 ORDER BY id", [sourceSha256]
      );
      const editionByKey = new Map(editionsResult.rows.map((row) => [`${row.division_id}:${row.season_label}`, row.definition]));
      const calendarRows: Array<Record<string, unknown>> = [];
      const editionRows: Array<Record<string, unknown>> = [];
      const matchRows: Array<Record<string, unknown>> = [];
      const startDates = Array.from({ length: 12 }, (_, index) => `2027-${String(index + 1).padStart(2, "0")}-01`);

      for (const division of divisionsResult.rows) {
        const reference = { competitionSeason: division.competition_season, extraFields: division.extra_fields };
        let defaultDate: string;
        try {
          defaultDate = resolveSelectedWorldDate(reference);
        } catch (error) {
          if (error instanceof Error && error.message === "CALENDAR_TYPE_UNSUPPORTED") defaultDate = "";
          else throw error;
        }
        for (const worldDate of startDates) {
          const state = divisionTemporalState(reference, worldDate);
          const label = state.calendar.seasonLabel;
          const source = label ? editionByKey.get(`${division.id}:${label}`) : undefined;
          const definition: AlignmentDefinition | undefined = source ? { ...source, sportRulesVersion: PRE_ENTRY_SPORT_VERSION } : undefined;
          const missing = label && !definition ? [`edition:${label}:regulation_and_calendar`] : [];
          calendarRows.push({
            world_date: worldDate, division_id: division.id,
            competition_season: String(division.competition_season).trim(), calendar_type: state.calendar.type,
            season_start_date: state.calendar.startDate, temporal_state: state.temporalState,
            active_season_label: label, season_end_date: state.calendar.endDate,
            start_month_origin: state.calendar.monthOrigin, alignment_missing: missing,
            is_default: worldDate === defaultDate
          });
          if (!definition || !label) continue;
          for (const phase of definition.edition.phases) {
            for (const group of phase.groups) calculateStandings(group.participantClubIds ?? [], [], phase.roundRobin!);
          }
          editionRows.push({ world_date: worldDate, division_id: division.id, edition_id: definition.edition.id, definition });
          for (const match of prepareSchedule(definition)) {
            matchRows.push({
              world_date: worldDate, match_id: match.id, edition_id: match.editionId,
              phase_id: match.phaseId, group_id: match.groupId, round_number: match.round,
              match_date: match.date, home_club_id: match.home, away_club_id: match.away
            });
          }
        }
      }

      if (divisionsResult.rowCount !== expected.divisions || clubRows.rowCount !== expected.clubs) {
        throw new Error("WORLD_BASE_CATALOG_COUNTS_MISMATCH");
      }
      await this.insertJsonRows(client, "catalog_world_calendar_templates", sourceSha256, projectionVersion, calendarRows,
        "world_date date, division_id text, competition_season text, calendar_type text, season_start_date date, temporal_state text, active_season_label text, season_end_date date, start_month_origin text, alignment_missing jsonb, is_default boolean");
      await this.insertJsonRows(client, "catalog_world_edition_templates", sourceSha256, projectionVersion, editionRows,
        "world_date date, division_id text, edition_id text, definition jsonb");
      await this.insertJsonRows(client, "catalog_world_match_templates", sourceSha256, projectionVersion, matchRows,
        "world_date date, match_id text, edition_id text, phase_id text, group_id text, round_number integer, match_date date, home_club_id text, away_club_id text");

      const counts = await client.query<{
        player_count: string; club_count: string; division_count: string; calendar_row_count: string;
        edition_count: string; match_count: string; prepared_bytes: string;
      }>(
        `SELECT
           (SELECT count(*)::text FROM catalog_world_player_base WHERE source_sha256 = $1 AND projection_version = $2) AS player_count,
           (SELECT count(*)::text FROM catalog_world_club_base WHERE source_sha256 = $1 AND projection_version = $2) AS club_count,
           (SELECT count(*)::text FROM catalog_divisions WHERE source_sha256 = $1) AS division_count,
           (SELECT count(*)::text FROM catalog_world_calendar_templates WHERE source_sha256 = $1 AND projection_version = $2) AS calendar_row_count,
           (SELECT count(*)::text FROM catalog_world_edition_templates WHERE source_sha256 = $1 AND projection_version = $2) AS edition_count,
           (SELECT count(*)::text FROM catalog_world_match_templates WHERE source_sha256 = $1 AND projection_version = $2) AS match_count,
           ((SELECT COALESCE(sum(pg_column_size(p)), 0) FROM catalog_world_player_base p WHERE source_sha256 = $1 AND projection_version = $2) +
            (SELECT COALESCE(sum(pg_column_size(c)), 0) FROM catalog_world_club_base c WHERE source_sha256 = $1 AND projection_version = $2) +
            (SELECT COALESCE(sum(pg_column_size(d)), 0) FROM catalog_world_calendar_templates d WHERE source_sha256 = $1 AND projection_version = $2) +
            (SELECT COALESCE(sum(pg_column_size(e)), 0) FROM catalog_world_edition_templates e WHERE source_sha256 = $1 AND projection_version = $2) +
            (SELECT COALESCE(sum(pg_column_size(m)), 0) FROM catalog_world_match_templates m WHERE source_sha256 = $1 AND projection_version = $2))::text AS prepared_bytes`, [sourceSha256, projectionVersion]
      );
      const measured = counts.rows[0]!;
      if (Number(measured.player_count) !== expected.playerOccurrences || Number(measured.club_count) !== expected.clubs ||
          Number(measured.division_count) !== expected.divisions || Number(measured.calendar_row_count) !== expected.divisions * 12) {
        throw new Error("WORLD_BASE_PUBLICATION_COUNT_MISMATCH");
      }
      await client.query('SELECT refresh_catalog_monthly_payroll($1,$2::smallint)', [sourceSha256,projectionVersion]);
      const preparationMs = Math.round(performance.now() - startedAt);
      await client.query(
        `UPDATE catalog_world_base_versions SET player_count=$3, club_count=$4, division_count=$5,
           calendar_row_count=$6, edition_count=$7, match_count=$8, prepared_bytes=$9, preparation_ms=$10
         WHERE source_sha256=$1 AND projection_version=$2`,
        [sourceSha256, projectionVersion, Number(measured.player_count), Number(measured.club_count),
          Number(measured.division_count), Number(measured.calendar_row_count), Number(measured.edition_count),
          Number(measured.match_count), measured.prepared_bytes, preparationMs]
      );
      await client.query("UPDATE catalog_world_base_versions SET is_current=false WHERE source_sha256=$1 AND is_current",[sourceSha256]);
      await client.query("UPDATE catalog_world_base_versions SET is_current=true WHERE source_sha256=$1 AND projection_version=$2",[sourceSha256,projectionVersion]);
      await client.query("COMMIT");
      return {
        sourceSha256, projectionVersion, rulesVersion: WORLD_RULES_VERSION, reused: false,
        preparationMs: Math.round(performance.now() - startedAt), playerCount: Number(measured.player_count),
        clubCount: Number(measured.club_count), divisionCount: Number(measured.division_count),
        calendarRowCount: Number(measured.calendar_row_count), editionCount: Number(measured.edition_count),
        matchCount: Number(measured.match_count), preparedBytes: Number(measured.prepared_bytes)
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private async clearUnpublishedRows(client: PoolClient, sourceSha256: string, projectionVersion: number): Promise<void> {
    for (const table of ["catalog_world_match_templates", "catalog_world_edition_templates", "catalog_world_calendar_templates", "catalog_world_club_base", "catalog_world_player_base"]) {
      await client.query(`DELETE FROM ${table} WHERE source_sha256 = $1 AND projection_version = $2`, [sourceSha256, projectionVersion]);
    }
  }

  private async insertJsonRows(client: PoolClient, table: string, sourceSha256: string, projectionVersion: number, rows: Array<Record<string, unknown>>, columns: string): Promise<void> {
    if (!rows.length) return;
    const projection = columns.split(", ").map((column) => column.split(" ")[0]).join(", ");
    const bindings = columns.split(", ").map((column) => column.trim()).join(", ");
    await client.query(
      `INSERT INTO ${table}(source_sha256, projection_version, ${projection})
       SELECT $1, $2, ${projection} FROM jsonb_to_recordset($3::jsonb) AS row(${bindings})`,
      [sourceSha256, projectionVersion, JSON.stringify(rows)]
    );
  }
}

function moneyCents(value: unknown, label: string): string {
  if (typeof value !== "string" && typeof value !== "number") throw new Error(`WORLD_BASE_MONEY_MISSING:${label}`);
  const text = String(value);
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(text) || text.startsWith("-")) throw new Error(`WORLD_BASE_MONEY_INVALID:${label}`);
  const [whole, fraction = ""] = text.split(".");
  return (BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
}
