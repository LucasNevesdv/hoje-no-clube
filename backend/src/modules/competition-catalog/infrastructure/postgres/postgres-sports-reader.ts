import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { formatDivisionDisplayName } from "../../../catalog/domain/display-names.js";
import type { SaveContext } from "../../../save-context/domain/model.js";
import type { PostgresQueryExecutor } from "../../../save-context/infrastructure/postgres/postgres-transaction.js";
import { SportsQueryError, type CalendarQuery, type CompetitionAvailability, type CompetitionsQuery, type EditionQuery,
  type SportsClub, type SportsCompetition, type SportsContext, type SportsMatch, type SportsPhase, type SportsReader,
  type SportsStanding, type SportsTable } from "../../application/sports-reader.js";
import type { CalendarFixture } from "../../domain/calendar/model.js";
import { applyScore, emptyStats, rankLeague, type LeagueStats } from "../../domain/league/standings.js";
import { LEAGUE_TIEBREAKERS, type CompetitionPhase, type CompetitionScope } from "../../domain/model.js";
import { isDateOnly } from "../../domain/validate.js";
import { createSportsTies } from "./sports-ties.js";
import { findPublishedEdition, overlayConfirmedCupMatches, readChangeReasons, readClubAgenda, readPublicationDetails, readSportsMatches, sportsHashSql,
  type SportsMatchSlice, type StoredSportsMatch } from "./postgres-sports-matches.js";

interface SportsHeader {
  revision: string;
  calendarRevision: number;
  worldDate: string;
  catalogVersion: string;
  clubId: string;
  clubName: string;
  divisionId: string;
  state: string;
  ready: boolean;
  compatible: boolean;
  processing: boolean;
  planDate: string | null;
}

interface CompetitionMetadata {
  competitionId: string;
  name: string;
  editionId: string | null;
  editionName: string | null;
  scope: CompetitionScope | null;
  countryId: string | null;
  region: string | null;
  kind: "league" | "cup" | null;
  phases: CompetitionPhase[];
  availability: CompetitionAvailability;
  transitions?: Array<{ from: string; to: string; entrants: number }>;
  neutralMatchIds: string[];
}

interface CatalogSport { entries: CompetitionMetadata[]; neutral: Set<string> }
interface StoredStanding extends Pick<LeagueStats, "clubId" | "played" | "wins" | "draws" | "losses" |
  "goalsFor" | "goalsAgainst" | "goalDifference" | "points"> { position: number }
interface StoredTable { phaseId: string; groupId: string; rows: StoredStanding[] }

const byName = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
const sportsHash = (value: string) => createHash("sha256").update(value).digest("hex");
const sportsMatchKey = (editionId: string, matchId: string) => sportsHash(sportsHash(editionId) + sportsHash(matchId));
const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
const validText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 200;
const scopes = new Set(["national", "continental", "intercontinental"]);

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function nullableText(value: unknown) { return validText(value) ? value : null; }

function parsePhases(value: unknown): CompetitionPhase[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    const p = record(item);
    if (!validText(p.id) || !validText(p.name) || (p.format !== "round_robin" && p.format !== "knockout") || !Array.isArray(p.groups)) return [];
    const groups = p.groups.flatMap(item => {
      const g = record(item);
      if (!validText(g.id) || !validText(g.name)) return [];
      const participantClubIds = Array.isArray(g.participantClubIds) && g.participantClubIds.every(validText)
        ? [...new Set(g.participantClubIds as string[])] : undefined;
      return [{ id: g.id, name: g.name, ...(participantClubIds ? { participantClubIds } : {}) }];
    });
    const r = record(p.roundRobin);
    const natural = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 20;
    const validLeague = natural(r.legsPerPairing) && Number(r.legsPerPairing) > 0 &&
      natural(r.pointsForWin) && natural(r.pointsForDraw) && natural(r.pointsForLoss) && Array.isArray(r.tiebreakers) &&
      r.tiebreakers.every(value => LEAGUE_TIEBREAKERS.includes(value));
    const k = record(p.knockout);
    return [{ id: p.id, name: p.name, format: p.format, groups,
      ...(validLeague ? { roundRobin: r as unknown as NonNullable<CompetitionPhase["roundRobin"]> } : {}),
      ...(k.legsPerTie === 1 || k.legsPerTie === 2 ? { knockout: k as unknown as NonNullable<CompetitionPhase["knockout"]> } : {}) }];
  });
}

function parseTransitions(value: unknown): NonNullable<CompetitionMetadata["transitions"]> {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    const t = record(item);
    return validText(t.fromPhaseId) && validText(t.toPhaseId) && typeof t.advancingEntrants === "number" &&
      Number.isSafeInteger(t.advancingEntrants) && t.advancingEntrants > 0
      ? [{ from: t.fromPhaseId, to: t.toPhaseId, entrants: t.advancingEntrants }] : [];
  });
}

function parseNavigation(value: unknown): CompetitionMetadata[] {
  const source = record(value).competitions;
  if (!Array.isArray(source)) return [];
  return source.flatMap(item => {
    const row = record(item);
    if (!validText(row.competitionId) || !validText(row.name) || typeof row.scope !== "string" || !scopes.has(row.scope)) return [];
    const countryId = nullableText(row.countryId);
    if (row.scope === "national" && !countryId) return [];
    return [{ competitionId: row.competitionId, name: row.name, scope: row.scope as CompetitionScope,
      editionId: nullableText(row.editionId), editionName: nullableText(row.editionName), countryId,
      region: nullableText(row.region), kind: row.kind === "league" || row.kind === "cup" ? row.kind : null,
      phases: parsePhases(row.phases), transitions: parseTransitions(row.transitions), availability: "calendar_unconfigured" as const,
      neutralMatchIds: Array.isArray(row.neutralMatchIds) ? row.neutralMatchIds.filter(validText) : [] }];
  });
}

function competitionDto(entry: CompetitionMetadata): SportsCompetition {
  return { competitionId: sportsHash(entry.competitionId), editionId: entry.editionId ? sportsHash(entry.editionId) : null,
    name: entry.name, editionName: entry.editionName, scope: entry.scope, countryId: entry.countryId,
    region: entry.region, kind: entry.kind, availability: entry.availability };
}

function matchCompetition(catalog: CatalogSport, row: StoredSportsMatch): CompetitionMetadata {
  return catalog.entries.find(entry => entry.editionId === row.editionId) ??
    { competitionId: row.competitionId ?? row.editionId, editionId: row.editionId, name: "Competição da agenda",
      editionName: null, scope: null, countryId: null, region: null, kind: null, phases: [],
      availability: "partial", neutralMatchIds: [] };
}

function club(id: string, names: Map<string, string>): SportsClub {
  return { id, name: names.get(id) ?? null };
}

function matchLegKind(phase: CompetitionPhase | undefined, leg: number | null): SportsMatch["legKind"] {
  if (phase?.format === "knockout" && phase.knockout?.legsPerTie === 1) return "single";
  const legs = phase?.format === "knockout" ? phase.knockout?.legsPerTie : phase?.roundRobin?.legsPerPairing;
  if (legs !== 2) return null;
  return leg === 1 ? "first" : leg === 2 ? "second" : null;
}

function matchDto(row: StoredSportsMatch, competition: CompetitionMetadata, context: SportsContext,
  clubId: string, names: Map<string, string>, previous?: { previousDate: string | null; reason: string | null }): SportsMatch {
  const status = !row.date ? (row.diagnostic === "DEPENDENCY_PENDING" || !row.homeClubId || !row.awayClubId
    ? "awaiting-opponent" : "postponed") : row.result ? "confirmed"
    : row.date < context.worldDate ? "overdue" : row.date === context.worldDate ? "today" : "upcoming";
  const previousDate = previous?.previousDate ?? (row.date !== row.originalDate ? row.originalDate : null);
  const reason = previous?.reason ??
    (row.diagnostic === "POSTPONED" ? "Adiamento registrado" : row.diagnostic === "DEPENDENCY_PENDING" ? "Aguardando definição da fase anterior" : null);
  const phase = competition.phases.find(p => p.id === row.phaseId);
  const leg = row.fixture?.leg ?? null;
  return {
    id: sportsMatchKey(row.editionId, row.matchId), editionId: sportsHash(row.editionId),
    competitionId: sportsHash(competition.competitionId), competitionName: competition.name,
    phaseId: row.phaseId ?? "", phaseName: phase?.name ?? null, groupId: row.groupId, round: row.round,
    leg, legKind: matchLegKind(phase, leg), date: row.date, previousDate, reason, status,
    rescheduled: Boolean(row.date && previousDate && previousDate !== row.date),
    venue: competition.neutralMatchIds.includes(row.matchId) ? "neutral"
      : row.homeClubId === clubId ? "home" : row.awayClubId === clubId ? "away" : null,
    home: row.homeClubId ? club(row.homeClubId, names) : null,
    away: row.awayClubId ? club(row.awayClubId, names) : null,
    result: row.result ? { homeGoals: row.result.homeGoals, awayGoals: row.result.awayGoals,
      ...(row.result.penalties ? { penalties: row.result.penalties } : {}), ...(row.result.extraTime ? { extraTime: row.result.extraTime } : {}) } : null
  };
}

function fromFixture(fixture: CalendarFixture, date: string | null, diagnostic: string | null = null): StoredSportsMatch {
  return { editionId: fixture.editionId, matchId: fixture.matchId, competitionId: fixture.competitionId, phaseId: fixture.phaseId,
    groupId: fixture.groupId ?? null, round: fixture.round, date, originalDate: fixture.plannedDate,
    homeClubId: fixture.homeClubId || null, awayClubId: fixture.awayClubId || null, result: fixture.result ?? null,
    fixture, diagnostic };
}

function toStanding(row: StoredStanding, names: Map<string, string>): SportsStanding {
  const { clubId, position, played, wins, draws, losses, goalsFor, goalsAgainst, goalDifference, points } = row;
  return { club: club(clubId, names), position, played, wins, draws, losses, goalsFor, goalsAgainst, goalDifference, points };
}

function toTable(table: StoredTable, names: Map<string, string>, competition: CompetitionMetadata): SportsTable {
  const group = competition.phases.find(phase => phase.id === table.phaseId)?.groups.find(group => group.id === table.groupId);
  return { phaseId: table.phaseId, groupId: table.groupId, groupName: group?.name ?? null,
    rows: table.rows.map(row => toStanding(row, names)) };
}

const emptySlice: SportsMatchSlice = { items: [], pending: [], total: 0, pendingTotal: 0, competitions: [] };

export class PostgresSportsReader implements SportsReader {
  constructor(private readonly pool: Pool) {}

  private async read<T>(scope: SaveContext, token: string | undefined, run: (view: SportsView) => Promise<T>) {
    const db = await this.pool.connect();
    try {
      await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const keys = [scope.accountId, scope.saveId];
      const result = await db.query<SportsHeader>(`
        SELECT s.revision::text,COALESCE(p.revision,0) AS "calendarRevision",s.world_date::text AS "worldDate",
          s.catalog_version_sha256 AS "catalogVersion",COALESCE(s.current_club_id,s.club_id) AS "clubId",c.division_id AS "divisionId",c.name AS "clubName",
          s.lifecycle_state AS state,COALESCE(w.status='ready',false) AS ready,
          COALESCE(c.name IS NOT NULL AND w.source_sha256=s.catalog_version_sha256 AND w.world_date=s.world_date AND w.selected_club_id=s.club_id
            AND w.random_seed=s.random_seed AND (w.storage_model='snapshot_v1' OR
              (w.storage_model='catalog_base_v2' AND w.world_base_version=s.world_base_version AND w.rules_version=s.rules_version))
            AND (p.revision IS NULL OR (p.format_version=1 AND p.plan->>'catalogVersion'=s.catalog_version_sha256
              AND p.plan#>>'{scope,accountId}'=s.account_id::text AND p.plan#>>'{scope,saveId}'=s.id::text
              AND jsonb_typeof(p.plan->'scheduled')='array' AND jsonb_typeof(p.plan->'pending')='array'
              AND jsonb_typeof(p.plan->'waitingPhases')='array')),false) AS compatible,
          p.plan->>'worldDate' AS "planDate",
          EXISTS(SELECT 1 FROM save_world_advance_jobs j WHERE j.account_id=s.account_id AND j.save_id=s.id
            AND j.processing_date IS NOT NULL AND j.status IN ('accepted','running','recoverable','diagnostic')) AS processing
        FROM saves s LEFT JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
        LEFT JOIN save_calendar_publications p ON p.account_id=s.account_id AND p.save_id=s.id
        LEFT JOIN catalog_clubs c ON c.source_sha256=s.catalog_version_sha256 AND c.id=COALESCE(s.current_club_id,s.club_id)
        WHERE s.account_id=$1 AND s.id=$2 AND s.deleted_at IS NULL
      `, keys);
      const header = result.rows[0];
      if (!header) throw new SportsQueryError("save_not_found");
      if (header.state !== "ready" || !header.ready) throw new SportsQueryError("career_world_not_ready");
      if (header.processing) throw new SportsQueryError("career_calendar_processing");
      if (!header.compatible || !isDateOnly(header.worldDate) || (header.calendarRevision > 0 &&
          (!header.planDate || !isDateOnly(header.planDate) || header.planDate > header.worldDate))) {
        throw new SportsQueryError("career_world_reference_mismatch");
      }
      const snapshot = sportsHash(JSON.stringify([scope.saveId, header.worldDate, header.revision, header.calendarRevision, header.catalogVersion]));
      if (token && token !== snapshot) throw new SportsQueryError("sports_snapshot_changed");
      const context = { saveId: scope.saveId, worldDate: header.worldDate, saveRevision: header.revision,
        calendarRevision: header.calendarRevision, catalogVersion: header.catalogVersion, snapshot, club: { id: header.clubId, name: header.clubName } };
      const response = await run(new SportsView(db, keys, context, header));
      await db.query("COMMIT");
      return response;
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally { db.release(); }
  }

  summary(scope: SaveContext) { return this.read(scope, undefined, view => view.summary()); }
  calendar(scope: SaveContext, query: CalendarQuery) { return this.read(scope, query.snapshot, view => view.calendar(query)); }
  competitions(scope: SaveContext, query: CompetitionsQuery) { return this.read(scope, query.snapshot, view => view.competitions(query)); }
  edition(scope: SaveContext, editionId: string, query: EditionQuery) {
    return this.read(scope, query.snapshot, view => view.edition(editionId, query));
  }
  match(scope: SaveContext, editionId: string, matchId: string, snapshot?: string) {
    return this.read(scope, snapshot, view => view.match(editionId, matchId));
  }
}

class SportsView {
  constructor(private readonly db: PostgresQueryExecutor, private readonly keys: string[],
    private readonly context: SportsContext, private readonly header: SportsHeader) {}

  private async names(ids: Array<string | null>) {
    const distinct = [...new Set(ids.filter((id): id is string => Boolean(id)))];
    if (!distinct.length) return new Map<string, string>();
    const result = await this.db.query<{ id: string; name: string }>(
      "SELECT id,name FROM catalog_clubs WHERE source_sha256=$1 AND id=ANY($2::text[])", [this.context.catalogVersion, distinct]);
    return new Map(result.rows.map(row => [row.id, row.name]));
  }

  private async catalog(options: { editionId?: string; nativeEditions?: string[]; divisionId?: string } = {}): Promise<CatalogSport> {
    const reference = await this.db.query<{ data_value: unknown }>(
      "SELECT data_value FROM catalog_root_data WHERE source_sha256=$1 AND data_key='sports_navigation_v1'", [this.context.catalogVersion]);
    const entries = parseNavigation(reference.rows[0]?.data_value);
    const result = await this.db.query<{
      id: string; name: string; countryId: string; editionId: string | null; competitionId: string | null;
      editionName: string | null; phases: unknown; transitions: unknown; temporalState: string | null; calendarCreated: boolean;
    }>(`
      SELECT d.id,d.name,d.country_id AS "countryId",e.edition_id AS "editionId",
        e.definition#>>'{edition,competitionId}' AS "competitionId",
        COALESCE(e.definition#>>'{edition,seasonLabel}',v.active_season_label) AS "editionName",
        e.definition#>'{edition,phases}' AS phases,e.definition#>'{edition,transitions}' AS transitions,
        v.temporal_state AS "temporalState",EXISTS(SELECT 1 FROM save_world_matches m
          WHERE m.account_id=$1 AND m.save_id=$2 AND m.edition_id=e.edition_id) AS "calendarCreated"
      FROM catalog_divisions d
      LEFT JOIN save_world_division_states v ON v.account_id=$1 AND v.save_id=$2 AND v.division_id=d.id
      LEFT JOIN save_world_editions e ON e.account_id=$1 AND e.save_id=$2 AND e.division_id=d.id
      WHERE d.source_sha256=$3 AND ($4::text IS NULL OR d.id=(
        SELECT own.division_id FROM save_world_editions own
        WHERE own.account_id=$1 AND own.save_id=$2 AND ${sportsHashSql("own.edition_id")}=$4 LIMIT 1))
        AND ($5::text[] IS NULL OR e.edition_id=ANY($5) OR d.id=$6)
    `, [...this.keys, this.context.catalogVersion, options.editionId ?? null, options.nativeEditions ?? null, options.divisionId ?? null]);
    for (const row of result.rows) {
      const explicit = row.editionId ? entries.find(entry => entry.editionId === row.editionId) : undefined;
      const fromNative: CompetitionMetadata = {
        competitionId: row.competitionId ?? row.id, name: formatDivisionDisplayName(row.name),
        editionId: row.editionId, editionName: row.editionName, scope: "national", countryId: row.countryId,
        region: null, kind: "league", phases: parsePhases(row.phases), transitions: parseTransitions(row.transitions), neutralMatchIds: [],
        availability: row.editionId ? (row.calendarCreated ? "available" : "calendar_unconfigured") : row.temporalState === "unconfigured" || !row.temporalState
          ? "calendar_unconfigured" : "alignment_data_missing"
      };
      if (explicit) Object.assign(explicit, { phases: fromNative.phases.length ? fromNative.phases : explicit.phases,
        transitions: fromNative.transitions?.length ? fromNative.transitions : explicit.transitions, availability: fromNative.availability });
      else entries.push(fromNative);
    }
    const external = entries.filter(entry => entry.editionId && entry.availability !== "available" &&
      (!options.editionId || sportsHash(entry.editionId) === options.editionId) &&
      (!options.nativeEditions || options.nativeEditions.includes(entry.editionId)));
    if (external.length) {
      const result = await this.db.query<{ id: string; dated: boolean }>(`
        SELECT id,bool_or(dated) AS dated FROM (
          SELECT a.edition_id AS id,a.match_date IS NOT NULL AS dated FROM save_world_calendar_matches a
          WHERE a.account_id=$1 AND a.save_id=$2 AND a.edition_id=ANY($3::text[])
          UNION ALL
          SELECT a#>>'{fixture,editionId}',dated
          FROM save_calendar_publications p
          CROSS JOIN LATERAL (SELECT a,true AS dated FROM jsonb_array_elements(p.plan->'scheduled') a
            UNION ALL SELECT a,false FROM jsonb_array_elements(p.plan->'pending') a) f
          WHERE p.account_id=$1 AND p.save_id=$2 AND a#>>'{fixture,editionId}'=ANY($3::text[])
          UNION ALL
          SELECT a->>'editionId',false FROM save_calendar_publications p
          CROSS JOIN LATERAL jsonb_array_elements(p.plan->'waitingPhases') a
          WHERE p.account_id=$1 AND p.save_id=$2 AND a->>'editionId'=ANY($3::text[])
        ) visible GROUP BY id
      `, [...this.keys, external.map(entry => entry.editionId)]);
      const byEdition = new Map(result.rows.map(row => [row.id, row.dated]));
      for (const entry of external) {
        const dated = byEdition.get(entry.editionId!);
        if (dated !== undefined) entry.availability = dated ? "available" : "partial";
      }
    }
    return { entries, neutral: new Set(entries.flatMap(entry => entry.neutralMatchIds.map(id => entry.editionId + "\u001f" + id))) };
  }

  private async project(rows: StoredSportsMatch[], catalog: CatalogSport, extraNames: string[] = [], clubId = this.header.clubId) {
    const names = await this.names([...extraNames, ...rows.flatMap(row => [row.homeClubId, row.awayClubId])]);
    const changes = await readChangeReasons(this.db, this.keys, rows);
    const toMatch = (row: StoredSportsMatch) => matchDto(row, matchCompetition(catalog, row),
      this.context, clubId, names, changes.get(JSON.stringify([row.editionId, row.matchId])));
    return { names, toMatch };
  }

  async summary() {
    const clubId = this.header.clubId;
    const agenda = await readClubAgenda(this.db, this.keys, clubId, this.context.worldDate);
    const known = [agenda.next, agenda.overdue].filter((item): item is StoredSportsMatch => Boolean(item));
    const published = await readPublicationDetails(this.db, this.keys, undefined, clubId, known.map(row => row.matchId));
    for (const row of known) {
      const source = published.scheduled.find(item => item.fixture.editionId === row.editionId && item.fixture.matchId === row.matchId);
      if (!source) continue;
      row.fixture = source.fixture;
      row.phaseId ??= source.fixture.phaseId;
      row.groupId ??= source.fixture.groupId ?? null;
      row.round ??= source.fixture.round;
      row.originalDate = source.fixture.plannedDate ?? row.originalDate;
    }
    const pending = published.pending[0];
    const pendingRow = pending ? fromFixture(pending.fixture, null, pending.diagnostic.code) : null;
    const rows = pendingRow ? [...known, pendingRow] : known;
    const catalog = await this.catalog({ nativeEditions: rows.map(row => row.editionId), divisionId: this.header.divisionId });
    const primary = agenda.overdue ?? agenda.next ?? pendingRow;
    const activeCompetition = primary ? matchCompetition(catalog, primary) : undefined;
    const division = await this.activeLeague(catalog) ?? catalog.entries.find(entry => entry.editionId && entry.kind === "league" &&
      entry.editionId === activeCompetition?.editionId);
    const table = division?.editionId
      ? (await this.tables(division.editionId, undefined, undefined, clubId))[0] : undefined;
    const index = table?.rows.findIndex(row => row.clubId === clubId) ?? -1;
    const start = table ? Math.max(0, Math.min(index - 2, table.rows.length - 5)) : 0;
    const surrounding = table && index >= 0 ? table.rows.slice(start, start + 5) : [];
    const { names, toMatch } = await this.project(rows, catalog, [clubId, ...surrounding.map(row => row.clubId)]);
    const preview = !surrounding.length && primary && activeCompetition?.kind === "cup"
      ? { kind: "tie" as const, competition: competitionDto(activeCompetition), match: toMatch(primary) }
      : table && division && surrounding.length ? { kind: "table" as const, competition: competitionDto(division),
        phaseId: table.phaseId, groupId: table.groupId, rows: surrounding.map(row => toStanding(row, names)) }
      : { kind: "unavailable" as const };
    return { context: this.context, club: club(clubId, names), nextMatch: agenda.next ? toMatch(agenda.next) : null,
      overdueMatch: agenda.overdue ? toMatch(agenda.overdue) : null, pendingMatch: pendingRow ? toMatch(pendingRow) : null, preview };
  }

  private async activeLeague(catalog: CatalogSport) {
    const result = await this.db.query<{ edition_id: string }>(`
      SELECT e.edition_id FROM save_world_editions e JOIN save_world_division_states v USING(account_id,save_id,division_id)
      WHERE e.account_id=$1 AND e.save_id=$2 AND e.division_id=$3
        AND e.definition#>>'{edition,seasonLabel}'=v.active_season_label ORDER BY e.edition_id LIMIT 1
    `, [...this.keys, this.header.divisionId]);
    return catalog.entries.find(entry => entry.editionId === result.rows[0]?.edition_id);
  }

  async calendar(query: CalendarQuery) {
    const clubId = query.clubId ?? this.header.clubId;
    const catalog = await this.catalog();
    const year = query.year ?? Number(this.context.worldDate.slice(0, 4));
    const month = query.month;
    const date = (y: number, m: number) => y + "-" + String(m).padStart(2, "0") + "-01";
    const start = date(year, month ?? 1);
    const end = month && month < 12 ? date(year, month + 1) : date(year + 1, 1);
    const page = query.page ?? 1;
    const pendingPage = query.pendingPage ?? 1;
    const pageSize = query.pageSize ?? 25;
    const slice = await readSportsMatches(this.db, this.keys, this.context,
      { ...query, clubId, start, end, page, pendingPage, pageSize }, catalog.neutral);
    const { toMatch } = await this.project([...slice.items, ...slice.pending], catalog, [], clubId);
    const competitions = slice.competitions.map(competitionId => ({
      id: sportsHash(competitionId), name: catalog.entries.find(entry => entry.competitionId === competitionId)?.name ?? "Competição da agenda"
    }));
    return { context: this.context, items: slice.items.map(toMatch), pending: slice.pending.map(toMatch),
      total: slice.total, pendingTotal: slice.pendingTotal, page, pendingPage, pageSize,
      competitions: [...new Map(competitions.map(item => [item.id, item])).values()].sort((a, b) => byName.compare(a.name, b.name)) };
  }

  async competitions(query: CompetitionsQuery) {
    const catalog = await this.catalog();
    const countries = await this.db.query<{ id: string; name: string }>(
      "SELECT id,name FROM catalog_countries WHERE source_sha256=$1", [this.context.catalogVersion]);
    const knownCountries = new Set(countries.rows.map(row => row.id));
    const entries = catalog.entries.filter(entry => !entry.countryId || knownCountries.has(entry.countryId));
    const regions = [...new Set(entries.filter(entry => entry.scope === "continental" && entry.region).map(entry => entry.region!))]
      .sort(byName.compare);
    const search = query.q ? fold(query.q.trim()) : null;
    const items = entries.filter(entry => (!query.scope || query.scope === entry.scope)
      && (!query.countryId || entry.countryId === query.countryId) && (!query.region || entry.region === query.region)
      && (!search || fold(entry.name + " " + (entry.editionName ?? "")).includes(search)))
      .sort((a, b) => byName.compare(a.name,b.name) || byName.compare(b.editionName ?? "",a.editionName ?? "")
        || byName.compare(a.editionId ?? a.competitionId,b.editionId ?? b.competitionId));
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    return { context: this.context, countries: countries.rows.sort((a,b) => byName.compare(a.name,b.name)), regions,
      items: items.slice((page - 1) * pageSize, page * pageSize).map(competitionDto), total: items.length, page, pageSize };
  }

  private async tables(editionId: string, phaseId?: string, groupId?: string, clubId?: string) {
    const result = await this.db.query<StoredTable>(`
      SELECT phase_id AS "phaseId",group_id AS "groupId",table_rows AS rows FROM save_world_standings s
      WHERE s.account_id=$1 AND s.save_id=$2 AND s.edition_id=$3 AND ($4::text IS NULL OR s.phase_id=$4)
        AND ($5::text IS NULL OR s.group_id=$5)
        AND ($6::text IS NULL OR EXISTS(SELECT 1 FROM jsonb_array_elements(s.table_rows) r WHERE r->>'clubId'=$6))
      ORDER BY phase_id,group_id
    `, [...this.keys, editionId, phaseId ?? null, groupId ?? null, clubId ?? null]);
    return result.rows;
  }

private derivedTables(competition: CompetitionMetadata, phaseId: string | undefined, groupId: string | undefined,
    fixtures: Awaited<ReturnType<typeof readPublicationDetails>>["scheduled"]): StoredTable[] {
    return competition.phases.filter(phase => phase.format === "round_robin" && phase.roundRobin &&
      (!phaseId || phase.id === phaseId)).flatMap(phase => phase.groups.filter(group => group.participantClubIds?.length &&
      (!groupId || group.id === groupId)).map(group => {
      const rules = phase.roundRobin!;
      const stats = new Map(group.participantClubIds!.map(id => [id,emptyStats(id)]));
      const scores = fixtures.filter(({ fixture: f }) => f.phaseId === phase.id && f.groupId === group.id &&
        f.status === "confirmed" && f.result && stats.has(f.homeClubId) && stats.has(f.awayClubId)).map(({ fixture: f }) =>
        ({ home: f.homeClubId, away: f.awayClubId, homeGoals: f.result!.homeGoals, awayGoals: f.result!.awayGoals }));
      for (const score of scores) {
        const [home,away] = applyScore(stats.get(score.home)!,stats.get(score.away)!,score,rules);
        stats.set(score.home,home);
        stats.set(score.away,away);
      }
      return { phaseId: phase.id, groupId: group.id, rows: rankLeague([...stats.values()],scores,rules).rows };
    }));
  }

  private async phases(competition: CompetitionMetadata, editionId: string, publication: Awaited<ReturnType<typeof readPublicationDetails>>) {
    const observed = await this.db.query<{ phaseId: string; groupId: string; rounds: number[] }>(`
      SELECT phase_id AS "phaseId",group_id AS "groupId",array_agg(DISTINCT round_number ORDER BY round_number) AS rounds
      FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND edition_id=$3 GROUP BY phase_id,group_id
    `, [...this.keys, editionId]);
    const phases = new Map<string, SportsPhase>();
    const get = (id: string) => {
      let phase = phases.get(id);
      if (!phase) {
        const definition = competition.phases.find(p => p.id === id);
        phase = { id, name: definition?.name ?? null, kind: definition?.format ??
          (competition.kind === "league" ? "round_robin" : null),
          groups: definition?.groups.map(group => ({ id: group.id, name: group.name })) ?? [], rounds: [], waitingFor: [], advancesTo: [] };
        phases.set(id,phase);
      }
      return phase;
    };
    const add = (id: string, groupId: string | null, rounds: number[]) => {
      const phase = get(id);
      if (groupId && !phase.groups.some(group => group.id === groupId)) phase.groups.push({ id: groupId, name: null });
      phase.rounds.push(...rounds);
    };
    for (const phase of competition.phases) get(phase.id);
    for (const row of observed.rows) add(row.phaseId,row.groupId,row.rounds);
    for (const { fixture: f } of [...publication.scheduled,...publication.pending]) add(f.phaseId,f.groupId ?? null,[f.round]);
    for (const waiting of publication.waiting) get(waiting.phaseId).waitingFor = [...waiting.predecessorPhaseIds];
    for (const transition of competition.transitions ?? []) {
      const origin = phases.get(transition.from);
      if (origin && phases.has(transition.to)) origin.advancesTo.push({ phaseId: transition.to, entrants: transition.entrants });
    }
    return [...phases.values()].map(phase => ({ ...phase, rounds: [...new Set(phase.rounds)].sort((a,b) => a-b) }));
  }

  async edition(editionId: string, query: EditionQuery) {
    const catalog = await this.catalog({ editionId });
    let competition = catalog.entries.find(entry => entry.editionId && sportsHash(entry.editionId) === editionId);
    if (!competition?.editionId) {
      const published = await findPublishedEdition(this.db,this.keys,editionId);
      if (!published) throw new SportsQueryError("sports_edition_not_found");
      competition = { competitionId: published.competitionId ?? published.editionId, editionId: published.editionId,
        name: "Competição da agenda", editionName: null, scope: null, countryId: null, region: null, kind: null, phases: [],
        availability: "partial", neutralMatchIds: [] };
      catalog.entries.push(competition);
    }
    const raw = competition.editionId!;
    const publication = await readPublicationDetails(this.db, this.keys, raw);
    const phases = await this.phases(competition,raw,publication);
    const selected = query.phaseId ? phases.find(phase => phase.id === query.phaseId) : phases[0];
    if ((query.phaseId && !selected) || (query.groupId && !selected?.groups.some(group => group.id === query.groupId)) ||
        (query.round && !selected?.rounds.includes(query.round))) throw new SportsQueryError("invalid_sports_filter");
    const page = query.page ?? 1;
    const pendingPage = query.pendingPage ?? 1;
    const pageSize = query.pageSize ?? 25;
    const slice = competition.availability === "calendar_unconfigured" ? emptySlice :
      await readSportsMatches(this.db,this.keys,this.context,{ ...query, editionId, phaseId: selected?.id, page,pendingPage,pageSize },catalog.neutral);
    const stored = await this.tables(raw, selected?.id, query.groupId);
    const tables = stored.length ? stored : this.derivedTables(competition, selected?.id, query.groupId, publication.scheduled);
    const publishedCup = selected?.kind === "round_robin" ? [] : [...publication.scheduled.map(item => fromFixture(item.fixture,item.date)),
      ...publication.pending.map(item => fromFixture(item.fixture,null,item.diagnostic.code))].filter(row => row.phaseId === selected?.id);
    const pageRows = [...slice.items,...slice.pending];
    const cupRows = await overlayConfirmedCupMatches(this.db,this.keys,raw,publishedCup);
    const { names,toMatch } = await this.project([...pageRows,...cupRows], catalog, tables.flatMap(table => table.rows.map(row => row.clubId)));
    const ties = createSportsTies(cupRows, pageRows, toMatch, competition.phases.find(phase => phase.id === selected?.id)?.knockout);
    const relatedEditions = catalog.entries.filter(entry => entry.editionId && entry.competitionId === competition.competitionId)
      .sort((a,b) => byName.compare(b.editionName ?? "", a.editionName ?? "")).map(competitionDto);
    return { context: this.context, competition: competitionDto(competition), relatedEditions, phases, selectedPhaseId: selected?.id ?? null,
      tables: tables.map(table => toTable(table,names,competition)), ties,
      items: slice.items.map(toMatch), pending: slice.pending.map(toMatch), total: slice.total, pendingTotal: slice.pendingTotal,
      page, pendingPage, pageSize };
  }

  async match(editionId: string, matchId: string) {
    const catalog = await this.catalog({ editionId });
    const slice = await readSportsMatches(this.db,this.keys,this.context,{ editionId,matchId,page:1,pendingPage:1,pageSize:1 },catalog.neutral);
    const row = slice.items[0] ?? slice.pending[0];
    if (!row) throw new SportsQueryError("sports_match_not_found");
    const competition = matchCompetition(catalog,row);
    const phase = competition.phases.find(p => p.id === row.phaseId);
    const publication = phase?.format === "round_robin" || competition.kind !== "cup" ? null :
      await readPublicationDetails(this.db, this.keys, row.editionId);
    const publishedCup = publication ? [...publication.scheduled.map(item => fromFixture(item.fixture,item.date)),
      ...publication.pending.map(item => fromFixture(item.fixture,null,item.diagnostic.code))]
      .filter(item => item.phaseId === row.phaseId && item.matchId !== row.matchId) : [];
    const all = await overlayConfirmedCupMatches(this.db,this.keys,row.editionId,publishedCup);
    const { toMatch } = await this.project([row,...all],catalog);
    const tie = publication ? createSportsTies([row,...all],[row],toMatch,phase?.knockout)[0] ?? null : null;
    return { context: this.context, competition: competitionDto(competition), match: toMatch(row), tie };
  }
}
