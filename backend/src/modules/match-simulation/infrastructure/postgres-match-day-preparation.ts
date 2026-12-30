import type { Pool } from "pg";
import { calendarMatchKey, type CalendarAppointment, type CalendarDependency, type CalendarMatchRef }
  from "../../competition-catalog/domain/calendar/model.js";
import type { CompetitionPhase } from "../../competition-catalog/domain/model.js";
import { assertSaveContext, type SaveContext } from "../../save-context/domain/model.js";
import { PostgresUnitOfWork } from "../../save-context/infrastructure/postgres/postgres-unit-of-work.js";
import type { PostgresTransaction } from "../../save-context/infrastructure/postgres/postgres-transaction.js";
import { calendarDate } from "../../tactics/domain/contract-dates.js";
import { PostgresTacticsStore } from "../../tactics/infrastructure/postgres-tactics-store.js";
import { PostgresWorldStateReader } from "../../world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { readMatchRosterSnapshot } from "../application/load-tactics-match-input.js";
import type { MatchDayIdentity, MatchDayPreparationOptions, MatchDayRequest, PendingDayMatch, PreparedMatchDay }
  from "../application/match-day-preparation.js";
import { MatchSimulationError, type MatchFixture, type MatchRules } from "../domain/model.js";
import { validateMatchFixture } from "../domain/validate-input.js";

interface DayHeader {
  save_revision: string;
  calendar_revision: number;
  club_id: string;
  world_date: string;
  format_version: number | null;
  plan_scope: SaveContext | null;
  plan_catalog: string | null;
  plan_date: string | null;
  catalog_version: string;
}

interface DueMatch {
  editionId: string;
  matchId: string;
  competitionId: string;
  homeClubId: string;
  awayClubId: string;
  nativePhase: string | null;
  nativeGroup: string | null;
  nativeRound: number | null;
  nativeDate: string | null;
}

interface DependencyFact extends CalendarMatchRef {
  date: string;
  status: "confirmed" | "scheduled";
  homeClubId: string;
  awayClubId: string;
  homeGoals: number | null;
  awayGoals: number | null;
  leg: number | null;
  phaseId: string;
  competitionId: string;
}

interface EditionRules {
  editionId: string;
  competitionId: string;
  phases: CompetitionPhase[];
  neutralMatchIds?: string[];
}

const snapshot = { isolationLevel: "REPEATABLE READ", readOnly: true } as const;

function inconsistent(details?: unknown): never {
  throw new MatchSimulationError("match_day_calendar_invalid", "A agenda publicada contém dados inconsistentes para a simulação.", details);
}

function stale(): never {
  throw new MatchSimulationError("match_day_revision_conflict", "A revisão do save ou da agenda mudou durante a preparação.");
}

function scopeParams(scope: SaveContext) { return [scope.accountId, scope.saveId]; }

function validateRequest(request: MatchDayRequest): void {
  assertSaveContext(request.scope);
  if (!calendarDate(request.date) || typeof request.expectedSaveRevision !== "bigint" || request.expectedSaveRevision < 0n ||
      !Number.isSafeInteger(request.expectedCalendarRevision) || request.expectedCalendarRevision < 0) {
    throw new MatchSimulationError("match_day_request_invalid", "Data ou revisão do pedido de simulação inválida.");
  }
}

async function readIdentity(db: PostgresTransaction, request: MatchDayRequest): Promise<MatchDayIdentity> {
  const { scope, date, expectedSaveRevision, expectedCalendarRevision } = request;
  const { rows: [row] } = await db.query<DayHeader>(`SELECT s.revision::text AS save_revision,
    COALESCE(p.revision,0) AS calendar_revision,w.selected_club_id AS club_id,w.world_date::text,
    p.format_version,p.plan->'scope' AS plan_scope,p.plan->>'catalogVersion' AS plan_catalog,
    p.plan->>'worldDate' AS plan_date,s.catalog_version_sha256 AS catalog_version
    FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
    LEFT JOIN save_calendar_publications p ON p.account_id=s.account_id AND p.save_id=s.id
    WHERE s.account_id=$1 AND s.id=$2 AND s.lifecycle_state='ready' AND w.status='ready'
      AND s.world_date=w.world_date AND s.catalog_version_sha256=w.source_sha256 AND s.random_seed=w.random_seed
      AND (w.storage_model='snapshot_v1' OR (w.world_base_version=s.world_base_version AND w.rules_version=s.rules_version))`, scopeParams(scope));
  if (!row) throw new MatchSimulationError("match_day_save_unavailable", "Carreira indisponível para simular a agenda.");
  if (BigInt(row.save_revision) !== expectedSaveRevision || row.calendar_revision !== expectedCalendarRevision) stale();
  if (row.format_version !== null && (row.format_version !== 1 || row.plan_scope?.accountId !== scope.accountId ||
      row.plan_scope?.saveId !== scope.saveId || row.plan_catalog !== row.catalog_version ||
      !calendarDate(row.plan_date) || row.plan_date! > row.world_date)) inconsistent();
  if (date < row.world_date || daysBetween(row.world_date, date) > 1) {
    throw new MatchSimulationError("match_day_date_unavailable", "Só a data atual ou o dia imediatamente seguinte pode ser preparado.");
  }
  if (await db.saves.isWorldAdvanceProcessing(scope)) {
    throw new MatchSimulationError("match_day_calendar_processing", "O calendário da carreira está processando uma transição.");
  }
  return { scope, date, worldDate: row.world_date, catalogVersion: row.catalog_version, managerClubId: row.club_id,
    saveRevision: expectedSaveRevision, calendarRevision: expectedCalendarRevision };
}

function daysBetween(first: string, last: string): number {
  return (Date.parse(last) - Date.parse(first)) / 86_400_000;
}

async function readDue(db: PostgresTransaction, day: MatchDayIdentity) {
  return (await db.query<DueMatch>(`SELECT v.edition_id AS "editionId",v.match_id AS "matchId",v.competition_id AS "competitionId",
    v.home_club_id AS "homeClubId",v.away_club_id AS "awayClubId",m.phase_id AS "nativePhase",m.group_id AS "nativeGroup",
    m.round_number AS "nativeRound",m.match_date::text AS "nativeDate"
    FROM save_world_calendar_matches v LEFT JOIN save_world_matches m USING(account_id,save_id,edition_id,match_id)
    WHERE v.account_id=$1 AND v.save_id=$2 AND v.state='scheduled' AND v.match_date=$3::date
    ORDER BY v.edition_id COLLATE "C",v.match_id COLLATE "C"`, [...scopeParams(day.scope), day.date])).rows;
}

async function readAppointments(db: PostgresTransaction, day: MatchDayIdentity, date: string | null,
  references: readonly CalendarMatchRef[]): Promise<Map<string, CalendarAppointment>> {
  if (!day.calendarRevision) return new Map();
  const { rows } = await db.query<{ appointment: CalendarAppointment }>(`WITH refs AS MATERIALIZED (
    SELECT * FROM jsonb_to_recordset($4::jsonb) AS r("editionId" text,"matchId" text)
  ) SELECT item.appointment FROM save_calendar_publications p
    CROSS JOIN LATERAL jsonb_array_elements(p.plan->'scheduled') AS item(appointment)
    WHERE p.account_id=$1 AND p.save_id=$2 AND ($3::text IS NULL OR item.appointment->>'date'=$3)
      AND EXISTS (SELECT 1 FROM refs r WHERE r."editionId"=item.appointment#>>'{fixture,editionId}'
        AND r."matchId"=item.appointment#>>'{fixture,matchId}')`, [...scopeParams(day.scope), date, JSON.stringify(references)]);
  const appointments = new Map<string, CalendarAppointment>();
  for (const { appointment } of rows) {
    const key = calendarMatchKey(appointment.fixture);
    if (appointments.has(key)) inconsistent(key);
    appointments.set(key, appointment);
  }
  return appointments;
}

async function readDependencies(db: PostgresTransaction, day: MatchDayIdentity, refs: readonly CalendarDependency[]) {
  if (!refs.length) return new Map<string, DependencyFact>();
  const unique = new Map(refs.map(ref => [calendarMatchKey(ref), { editionId: ref.editionId, matchId: ref.matchId }]));
  const requested = [...unique.values()];
  const published = await readAppointments(db, day, null, requested);
  const { rows } = await db.query<DependencyFact>(`WITH refs AS MATERIALIZED (
    SELECT * FROM jsonb_to_recordset($3::jsonb) AS r("editionId" text,"matchId" text)
  ) SELECT v.edition_id AS "editionId",v.match_id AS "matchId",v.match_date::text AS date,v.state AS status,
      v.home_club_id AS "homeClubId",v.away_club_id AS "awayClubId",v.competition_id AS "competitionId",
      m.phase_id AS "phaseId",m.home_goals AS "homeGoals",m.away_goals AS "awayGoals",NULL::integer AS leg
    FROM refs r JOIN save_world_calendar_matches v ON v.account_id=$1 AND v.save_id=$2
      AND v.edition_id=r."editionId" AND v.match_id=r."matchId"
    LEFT JOIN save_world_matches m USING(account_id,save_id,edition_id,match_id)
    WHERE v.match_date IS NOT NULL`, [...scopeParams(day.scope), JSON.stringify(requested)]);
  const facts = new Map(rows.map(row => [calendarMatchKey(row), row]));
  for (const [key, { date, fixture }] of published) {
    const indexed = facts.get(key);
    if (indexed && (fixture.homeClubId !== indexed.homeClubId || fixture.awayClubId !== indexed.awayClubId ||
        (indexed.phaseId !== null && indexed.phaseId !== fixture.phaseId))) inconsistent(key);
    if (indexed?.status === "confirmed") {
      facts.set(key, { ...indexed, leg: fixture.leg });
    } else if (fixture.status === "confirmed") {
      if (!fixture.result || fixture.effectiveDate !== date) inconsistent(key);
      facts.set(key, { ...fixture, ...fixture.result, date, status: "confirmed" });
    } else if (indexed) {
      facts.set(key, { ...indexed, leg: fixture.leg, phaseId: fixture.phaseId });
    }
  }
  return facts;
}

async function readEditionRules(db: PostgresTransaction, day: MatchDayIdentity, candidates: readonly DueMatch[]) {
  const editions = [...new Set(candidates.map(match => match.editionId))];
  const { rows } = await db.query<EditionRules>(`SELECT edition_id AS "editionId",
      definition#>>'{edition,competitionId}' AS "competitionId",definition#>'{edition,phases}' AS phases
    FROM save_world_editions WHERE account_id=$1 AND save_id=$2 AND edition_id=ANY($3::text[])`, [...scopeParams(day.scope), editions]);
  const definitions = new Map(rows.map(row => [row.editionId, row]));
  if (day.calendarRevision === 0) return definitions;
  const { rows: navigation } = await db.query<EditionRules>(`SELECT item->>'editionId' AS "editionId",
      item->>'competitionId' AS "competitionId",item->'phases' AS phases,
      ARRAY(SELECT jsonb_array_elements_text(item->'neutralMatchIds')) AS "neutralMatchIds"
    FROM catalog_root_data CROSS JOIN LATERAL jsonb_array_elements(data_value->'competitions') item
    WHERE source_sha256=$1 AND data_key='sports_navigation_v1' AND item->>'editionId'=ANY($2::text[])`, [day.catalogVersion, editions]);
  for (const row of navigation) {
    const native = definitions.get(row.editionId);
    if (native && native.competitionId !== row.competitionId) inconsistent(row.editionId);
    definitions.set(row.editionId, { ...row, ...(native && { phases: native.phases }) });
  }
  return definitions;
}

function matchRules(phase: CompetitionPhase | undefined, appointment: CalendarAppointment | undefined,
  facts: ReadonlyMap<string, DependencyFact>): MatchRules | undefined {
  if (!phase) return undefined;
  if (phase.format === "round_robin") return { kind: "league" };
  const format = phase.knockout;
  if (!format) return undefined;
  if (format.legsPerTie === 1 && appointment?.fixture.leg === 1) return { kind: "cup-single", format };
  if (format.legsPerTie !== 2 || !appointment) return undefined;
  const { leg, dependencies, editionId, phaseId, homeClubId, awayClubId } = appointment.fixture;
  if (leg === 1) return { kind: "cup-first-leg", format };
  if (leg !== 2) return undefined;
  const first = dependencies?.filter(ref => ref.required === "confirmed" && ref.editionId === editionId)
    .map(ref => facts.get(calendarMatchKey(ref)))
    .filter(row => row?.status === "confirmed" && row.leg === 1 && row.phaseId === phaseId &&
      row.homeClubId === awayClubId && row.awayClubId === homeClubId && row.homeGoals !== null && row.awayGoals !== null);
  if (first?.length !== 1) return undefined;
  const awayGoalsAfterExtraTime = (format as typeof format & { awayGoalsAfterExtraTime?: boolean }).awayGoalsAfterExtraTime;
  return { kind: "cup-second-leg", format, ...(awayGoalsAfterExtraTime !== undefined && { awayGoalsAfterExtraTime }),
    firstLeg: { leg: 1, homeClubId: first[0]!.homeClubId, awayClubId: first[0]!.awayClubId,
      homeGoals: first[0]!.homeGoals!, awayGoals: first[0]!.awayGoals! } };
}

export async function readScheduledMatchDay(db: PostgresTransaction, request: MatchDayRequest) {
  const day = await readIdentity(db, request);
  const candidates = await readDue(db, day);
  const fixtures: MatchFixture[] = [], pending: PendingDayMatch[] = [];
  if (candidates.length === 0) return { ...day, fixtures, pending };
  const appointments = await readAppointments(db, day, day.date, candidates.map(({ editionId, matchId }) => ({ editionId, matchId })));
  const facts = await readDependencies(db, day, [...appointments.values()].flatMap(row => row.fixture.dependencies ?? []));
  const editions = await readEditionRules(db, day, candidates);
  for (const row of candidates) {
    const { editionId, matchId, competitionId, homeClubId, awayClubId } = row;
    const appointment = appointments.get(calendarMatchKey(row));
    const fixture = appointment?.fixture;
    if (fixture ? (appointment.date !== day.date || fixture.status === "confirmed" || fixture.status === "unconfirmed" ||
        fixture.homeClubId !== homeClubId || fixture.awayClubId !== awayClubId || fixture.competitionId !== competitionId ||
        (row.nativePhase !== null && (fixture.phaseId !== row.nativePhase || fixture.groupId !== row.nativeGroup || fixture.round !== row.nativeRound))) :
      (row.nativeDate !== day.date || !row.nativePhase)) inconsistent(calendarMatchKey(row));
    if (fixture?.dependencies?.some(dep => {
      const prior = facts.get(calendarMatchKey(dep));
      return !prior || (dep.required === "confirmed" && prior.status !== "confirmed") || daysBetween(prior.date, day.date) < (dep.minDays ?? 1);
    })) {
      pending.push({ editionId, matchId, reason: "dependency_pending" });
      continue;
    }
    const phaseId = fixture?.phaseId ?? row.nativePhase!;
    const edition = editions.get(editionId);
    if (edition && edition.competitionId !== competitionId) inconsistent(editionId);
    const rules = matchRules(edition?.phases?.find(phase => phase.id === phaseId), appointment, facts);
    if (!rules) {
      pending.push({ editionId, matchId, reason: "rules_pending" });
      continue;
    }
    const due: MatchFixture = { editionId, matchId, competitionId, phaseId, homeClubId, awayClubId,
      date: day.date, venue: edition?.neutralMatchIds?.includes(matchId) ? "neutral" : "home", rules };
    validateMatchFixture(due);
    fixtures.push(due);
  }
  return { ...day, fixtures, pending };
}

/** A publisher calls this within the same transaction that guards and applies the save revision. */
export async function revalidateScheduledMatchDay(transaction: PostgresTransaction, day: PreparedMatchDay): Promise<void> {
  const request = { scope: { ...day.scope }, date: day.date, expectedSaveRevision: day.saveRevision,
    expectedCalendarRevision: day.calendarRevision };
  validateRequest(request);
  const current = await readScheduledMatchDay(transaction, request);
  if (day.worldDate !== current.worldDate || day.catalogVersion !== current.catalogVersion || day.managerClubId !== current.managerClubId ||
      JSON.stringify(day.fixtures) !== JSON.stringify(current.fixtures) || JSON.stringify(day.pending) !== JSON.stringify(current.pending)) stale();
}

export function createPostgresMatchDayPreparation(pool: Pool) {
  const unit = new PostgresUnitOfWork(pool);
  return {
    async prepare(request: MatchDayRequest, options: MatchDayPreparationOptions = {}): Promise<PreparedMatchDay> {
      validateRequest(request);
      options.signal?.throwIfAborted();
      const expected = { ...request, scope: { ...request.scope } };
      return unit.execute(async transaction => {
        const day = await readScheduledMatchDay(transaction, expected);
        const world = new PostgresWorldStateReader(transaction);
        const tactics = new PostgresTacticsStore(transaction);
        const reader = {
          getMatchPreparationData: world.getMatchPreparationData.bind(world), readMany: tactics.readMany.bind(tactics)
        };
        let subject: MatchFixture | undefined;
        let priority: PreparedMatchDay["roster"] = null;
        if (options.onManagerPrepared) {
          const managed = day.fixtures.filter(fixture => fixture.homeClubId === day.managerClubId || fixture.awayClubId === day.managerClubId);
          if (managed.length > 1) throw new MatchSimulationError("match_day_manager_conflict", "Mais de um confronto do gestor está liberado para a data.");
          subject = managed[0];
          if (subject) {
            priority = await readMatchRosterSnapshot(reader, day.scope, [subject]);
            options.signal?.throwIfAborted();
            options.onManagerPrepared({ ...day, roster: priority, fixtures: [subject], pending: [] }, day.fixtures);
          }
        }
        const other = await readMatchRosterSnapshot(reader, day.scope, subject ? day.fixtures.filter(fixture => fixture !== subject) : day.fixtures);
        const roster = priority && other ? {
          ...other, clubs: new Map([...priority.clubs, ...other.clubs]), confirmed: new Map([...priority.confirmed, ...other.confirmed]),
          consequenceSourceMap: new Map([...priority.consequenceSourceMap ?? [], ...other.consequenceSourceMap ?? []])
        } : other ?? priority;
        options.signal?.throwIfAborted();
        if (roster && roster.worldDate !== day.worldDate) stale();
        return { ...day, roster };
      }, snapshot);
    },
    async revalidate(day: PreparedMatchDay): Promise<void> {
      await unit.execute(transaction => revalidateScheduledMatchDay(transaction, day), snapshot);
    }
  };
}
