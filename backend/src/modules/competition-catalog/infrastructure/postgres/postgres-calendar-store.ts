import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { SaveContext } from "../../../save-context/domain/model.js";
import type { PostgresQueryExecutor } from "../../../save-context/infrastructure/postgres/postgres-transaction.js";
import { PostgresUnitOfWork } from "../../../save-context/infrastructure/postgres/postgres-unit-of-work.js";
import type {
  CalendarChange, CalendarCommandResult, CalendarPublication, CalendarPublicationPort
} from "../../application/competition-calendar.js";
import type { CalendarOverride } from "../../domain/calendar/constraints.js";
import {
  calendarMatchKey, compareCalendarId, type CalendarAppointment, type CalendarFixture, type CalendarInput, type CalendarPlan
} from "../../domain/calendar/model.js";
import {
  previousCalendarPlanDelta, undoCalendarPlanDelta, type CalendarReverseDelta
} from "../../domain/calendar/revision-delta.js";
import { isDateOnly } from "../../domain/validate.js";

interface CalendarSave {
  world_date: string | null;
  recorded_world_date: string | null;
  world_status: string | null;
  lifecycle_state: string;
  catalog_version: string | null;
}
interface CalendarRow extends CalendarSave {
  revision: number | null;
  format_version: number | null;
  source: CalendarInput | null;
  overrides: CalendarOverride[] | null;
  plan: CalendarPlan | null;
}
interface SportingMatch {
  edition_id: string;
  match_id: string;
  phase_id: string;
  group_id: string;
  competition_id: string | null;
  round_number: number;
  home_club_id: string;
  away_club_id: string;
  match_date: string;
  state: "scheduled" | "confirmed";
  home_goals: number | null;
  away_goals: number | null;
}

const params = ({ accountId, saveId }: SaveContext) => [accountId, saveId];
const hash = (signature: string) => createHash("sha256").update(signature).digest("hex");
const sameScope = (a: SaveContext, b?: SaveContext) => b?.accountId === a.accountId && b.saveId === a.saveId;
const matchKey = (m: SportingMatch) => calendarMatchKey({ editionId: m.edition_id, matchId: m.match_id });

const calendarRowQuery = `SELECT s.lifecycle_state,w.status AS world_status,w.world_date::text,s.world_date::text AS recorded_world_date,
    s.catalog_version_sha256 AS catalog_version,p.revision,p.format_version,p.source,p.overrides,p.plan
  FROM saves s LEFT JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
  LEFT JOIN save_calendar_publications p ON p.account_id=s.account_id AND p.save_id=s.id
  WHERE s.account_id=$1 AND s.id=$2`;

async function sportingMatches(db: PostgresQueryExecutor, scope: SaveContext): Promise<SportingMatch[]> {
  return (await db.query<SportingMatch>(
    `SELECT m.edition_id,m.match_id,m.phase_id,m.group_id,m.round_number,m.home_club_id,m.away_club_id,
      m.match_date::text,m.state,m.home_goals,m.away_goals,e.definition->'edition'->>'competitionId' AS competition_id
    FROM save_world_matches m JOIN save_world_editions e USING(account_id,save_id,edition_id)
    WHERE m.account_id=$1 AND m.save_id=$2 ORDER BY m.match_date,m.match_id`, params(scope)
  )).rows;
}

function checkedWorldDate(row: CalendarSave): string {
  if (row.world_status !== "ready" || !row.world_date || !isDateOnly(row.world_date) || row.world_date !== row.recorded_world_date || !row.catalog_version) {
    throw new Error("CALENDAR_SAVE_WORLD_INVALID");
  }
  return row.world_date;
}

function readStoredPublication(scope: SaveContext, row: CalendarRow): CalendarPublication | null {
  if (row.revision === null) return null;
  const { plan, source, overrides } = row;
  if (row.format_version !== 1) throw new Error("CALENDAR_UNSUPPORTED_FORMAT");
  if (!Number.isSafeInteger(row.revision) || row.revision < 1 || !source ||
      !sameScope(scope, source.scope) || source.catalogVersion !== row.catalog_version || !Array.isArray(source.fixtures) ||
      !Array.isArray(overrides) || !plan || !sameScope(scope, plan.scope) || plan.catalogVersion !== row.catalog_version ||
      !isDateOnly(plan.worldDate) || !Array.isArray(plan.scheduled) || !Array.isArray(plan.pending) ||
      !Array.isArray(plan.waitingPhases) || !Array.isArray(plan.diagnostics) || plan.publishable !== true) {
    throw new Error("CALENDAR_CORRUPT_PUBLICATION");
  }
  return { revision: row.revision, source, overrides, plan, history: [], receipts: [] };
}

function assertNativeIdentity(fixture: CalendarFixture, match: SportingMatch): void {
  if (fixture.homeClubId !== match.home_club_id || fixture.awayClubId !== match.away_club_id ||
      fixture.phaseId !== match.phase_id || fixture.groupId !== match.group_id ||
      fixture.round !== match.round_number || (match.competition_id && fixture.competitionId !== match.competition_id)) {
    throw new Error("CALENDAR_DURABLE_MATCH_IDENTITY_CONFLICT");
  }
}

function assertNativePublication(source: CalendarInput, plan: CalendarPlan, matches: SportingMatch[]): void {
  const fixtures = new Map(source.fixtures.map(fixture => [calendarMatchKey(fixture), fixture]));
  const omittedByClub = new Map<string, number[]>();
  const nativeId = new Map(matches.map(match => [match.match_id, match.edition_id]));
  const ordinal = (date: string) => Date.parse(date + "T00:00:00Z") / 86_400_000;
  for (const match of matches) {
    const fixture = fixtures.get(matchKey(match));
    if (!fixture) {
      for (const club of [match.home_club_id, match.away_club_id]) {
        const dates = omittedByClub.get(club);
        if (dates) dates.push(ordinal(match.match_date));
        else omittedByClub.set(club, [ordinal(match.match_date)]);
      }
      continue;
    }
    assertNativeIdentity(fixture, match);
    if (fixture.plannedDate !== match.match_date ||
        (match.state === "confirmed") !== (fixture.status === "confirmed") ||
        (match.state === "confirmed" && (fixture.effectiveDate !== match.match_date ||
          fixture.result?.homeGoals !== match.home_goals || fixture.result?.awayGoals !== match.away_goals))) {
      throw new Error("CALENDAR_DURABLE_MATCH_CHANGED");
    }
  }
  for (const { fixture, date } of plan.scheduled) {
    const edition = nativeId.get(fixture.matchId);
    if (edition !== undefined && edition !== fixture.editionId) throw new Error("CALENDAR_DURABLE_MATCH_IDENTITY_CONFLICT");
    if (fixture.status === "confirmed") continue;
    const at = ordinal(date);
    for (const club of [fixture.homeClubId, fixture.awayClubId]) {
      if (omittedByClub.get(club)?.some(other => Math.abs(at - other) <= (source.policy.restDays ?? 0))) {
        throw new Error("CALENDAR_COLLISION_WITH_DURABLE_MATCH");
      }
    }
  }
}

function nativeAppointment(match: SportingMatch, prior?: CalendarAppointment): CalendarAppointment {
  const published = prior?.fixture;
  const confirmed = match.state === "confirmed";
  const keepScoreDetails = published?.result?.homeGoals === match.home_goals &&
    published?.result?.awayGoals === match.away_goals;
  return {
    fixture: {
      editionId: match.edition_id, matchId: match.match_id, phaseId: match.phase_id,
      competitionId: match.competition_id ?? match.edition_id, groupId: match.group_id,
      round: match.round_number, leg: published?.leg ?? null, homeClubId: match.home_club_id, awayClubId: match.away_club_id,
      venueId: published?.venueId ?? null, window: published?.window ?? null, fixed: confirmed,
      plannedDate: published?.plannedDate ?? match.match_date, status: match.state,
      ...(confirmed ? {
        effectiveDate: match.match_date,
        result: { ...(keepScoreDetails ? published?.result : {}), homeGoals: match.home_goals!, awayGoals: match.away_goals! }
      } : {})
    },
    date: match.match_date, physicalVenueId: prior?.physicalVenueId ?? null
  };
}

function visiblePlan(scope: SaveContext, row: CalendarRow, plan: CalendarPlan | undefined, matches: SportingMatch[]): CalendarPlan {
  const worldDate = checkedWorldDate(row);
  if (plan && plan.worldDate > worldDate) throw new Error("CALENDAR_CORRUPT_WORLD_DATE");
  const slots = new Map(plan?.scheduled.map(item => [calendarMatchKey(item.fixture), item]));
  const pending = new Map(plan?.pending.map(item => [calendarMatchKey(item.fixture), item]));
  for (const match of matches) {
    const key = matchKey(match);
    const current = slots.get(key);
    const stored = current?.fixture ?? pending.get(key)?.fixture;
    if (stored) assertNativeIdentity(stored, match);
    if (!stored || match.state === "confirmed") {
      const alreadyConfirmed = current?.fixture.status === "confirmed" && current.date === match.match_date &&
        current.fixture.result?.homeGoals === match.home_goals && current.fixture.result?.awayGoals === match.away_goals;
      if (!alreadyConfirmed) slots.set(key, nativeAppointment(match, current));
      pending.delete(key);
    } else if (stored.status === "confirmed") {
      throw new Error("CALENDAR_DURABLE_MATCH_CHANGED");
    }
  }
  const scheduled = [...slots.values()].sort((a, b) => compareCalendarId(a.date, b.date) ||
    compareCalendarId(calendarMatchKey(a.fixture), calendarMatchKey(b.fixture)));
  return {
    scope, catalogVersion: row.catalog_version!, policyVersion: "legacy-save", policySource: "save_world_matches",
    waitingPhases: [], diagnostics: [], publishable: true,
    ...plan, worldDate, scheduled, pending: [...pending.values()]
  };
}

interface MatchDate {
  edition_id: string; match_id: string; competition_id: string;
  home_club_id: string; away_club_id: string; scheduled_on: string | null;
}
function changedDates(plan: CalendarPlan, matches: SportingMatch[]): MatchDate[] {
  const native = new Map(matches.map(match => [matchKey(match), match]));
  const candidates = [
    ...plan.scheduled.filter(item => item.fixture.status !== "confirmed").map(item => ({ fixture: item.fixture, date: item.date })),
    ...plan.pending.map(item => ({ fixture: item.fixture, date: null }))
  ];
  return candidates.flatMap(({ fixture, date }) => {
    const existing = native.get(calendarMatchKey(fixture));
    if (existing?.state === "confirmed" || (existing && date === existing.match_date)) return [];
    return [{ edition_id: fixture.editionId, match_id: fixture.matchId, competition_id: fixture.competitionId,
      home_club_id: fixture.homeClubId, away_club_id: fixture.awayClubId, scheduled_on: date }];
  });
}

/** Current plan and sparse read index, with one reverse delta and receipt per revision. */
export class PostgresCalendarStore implements CalendarPublicationPort {
  private readonly transactions: PostgresUnitOfWork;

  constructor(private readonly pool: Pool) {
    this.transactions = new PostgresUnitOfWork(pool);
  }

  async read(scope: SaveContext): Promise<CalendarPublication | null> {
    return this.transactions.execute(async tx => {
      const { rows: [row] } = await tx.query<CalendarRow>(calendarRowQuery, params(scope));
      if (!row || row.lifecycle_state !== "ready") return null;
      const publication = readStoredPublication(scope, row);
      const plan = visiblePlan(scope, row, publication?.plan, await sportingMatches(tx, scope));
      if (!publication) {
        return { revision: 0, plan, overrides: [], history: [], receipts: [],
          source: { scope, catalogVersion: plan.catalogVersion, worldDate: plan.worldDate, fixtures: [], venues: [],
            policy: { version: plan.policyVersion, source: plan.policySource, restDays: null, allowPartial: true, searchBudget: 1 } } };
      }
      const history = await tx.query<{ changes: CalendarChange[] }>(
        `SELECT changes FROM save_calendar_revisions WHERE account_id=$1 AND save_id=$2 ORDER BY revision`, params(scope));
      if (history.rows.length !== publication.revision) throw new Error("CALENDAR_CORRUPT_HISTORY");
      return { ...publication, plan, history: history.rows.flatMap(entry => entry.changes) };
    }, { isolationLevel: "REPEATABLE READ", readOnly: true });
  }

  async readPlan(scope: SaveContext): Promise<Pick<CalendarPublication, "revision" | "plan"> | null> {
    return this.transactions.execute(async tx => {
      const { rows: [row] } = await tx.query<CalendarRow>(calendarRowQuery, params(scope));
      if (!row || row.lifecycle_state !== "ready") return null;
      const publication = readStoredPublication(scope, row);
      return { revision: publication?.revision ?? 0,
        plan: visiblePlan(scope, row, publication?.plan, await sportingMatches(tx, scope)) };
    }, { isolationLevel: "REPEATABLE READ", readOnly: true });
  }

  async readNext(scope: SaveContext, clubId: string, onOrAfter?: string): Promise<CalendarAppointment | null> {
    const { rows: [row] } = await this.pool.query<CalendarSave & {
      format_version: number | null; plan_scope: SaveContext | null; plan_catalog_version: string | null; plan_world_date: string | null;
      game_date: string | null; native_match: SportingMatch | null; appointment: CalendarAppointment | null;
      home_club_id: string | null; away_club_id: string | null;
    }>(
      `SELECT s.lifecycle_state,w.status AS world_status,w.world_date::text,s.world_date::text AS recorded_world_date,
         s.catalog_version_sha256 AS catalog_version,p.format_version,p.plan->'scope' AS plan_scope,
         p.plan->>'catalogVersion' AS plan_catalog_version,p.plan->>'worldDate' AS plan_world_date,
         selected.match_date::text AS game_date,selected.home_club_id,selected.away_club_id,
         CASE WHEN native.match_id IS NOT NULL THEN to_jsonb(native)||jsonb_build_object(
           'match_date',native.match_date::text,'competition_id',selected.competition_id) END AS native_match,
         item.appointment
       FROM saves s LEFT JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
       LEFT JOIN save_calendar_publications p ON p.account_id=s.account_id AND p.save_id=s.id
       LEFT JOIN LATERAL (
         SELECT v.edition_id,v.match_id,v.match_date,v.competition_id,v.home_club_id,v.away_club_id
         FROM save_world_calendar_matches v
         WHERE v.account_id=s.account_id AND v.save_id=s.id AND v.state='scheduled'
           AND v.match_date>=GREATEST(w.world_date,$4::date) AND (v.home_club_id=$3 OR v.away_club_id=$3)
         ORDER BY v.match_date,v.edition_id COLLATE "C",v.match_id COLLATE "C" LIMIT 1
       ) selected ON true
       LEFT JOIN save_world_matches native ON native.account_id=s.account_id AND native.save_id=s.id
         AND native.edition_id=selected.edition_id AND native.match_id=selected.match_id
       LEFT JOIN LATERAL (
         SELECT appointment FROM jsonb_array_elements(p.plan->'scheduled') AS entries(appointment)
         WHERE appointment#>>'{fixture,editionId}'=selected.edition_id AND appointment#>>'{fixture,matchId}'=selected.match_id
         LIMIT 1
       ) item ON selected.match_id IS NOT NULL
       WHERE s.account_id=$1 AND s.id=$2`, [...params(scope), clubId, onOrAfter ?? null]);
    if (!row || row.lifecycle_state !== "ready") return null;
    const worldDate = checkedWorldDate(row);
    if (row.format_version !== null && (row.format_version !== 1 ||
        !sameScope(scope, row.plan_scope ?? undefined) || row.plan_catalog_version !== row.catalog_version ||
        !row.plan_world_date || !isDateOnly(row.plan_world_date) || row.plan_world_date > worldDate)) {
      throw new Error("CALENDAR_CORRUPT_PUBLICATION");
    }
    if (!row.game_date) return null;
    if (row.appointment) {
      const { fixture, date } = row.appointment;
      if (!fixture || fixture.status === "confirmed" || date !== row.game_date ||
          fixture.homeClubId !== row.home_club_id || fixture.awayClubId !== row.away_club_id) {
        throw new Error("CALENDAR_CORRUPT_DATE_INDEX");
      }
      if (row.native_match) assertNativeIdentity(fixture, row.native_match);
      return row.appointment;
    }
    if (!row.native_match || row.native_match.match_date !== row.game_date) throw new Error("CALENDAR_CORRUPT_DATE_INDEX");
    return nativeAppointment(row.native_match);
  }

  async readForCommand(scope: SaveContext): Promise<CalendarPublication | null> {
    const { rows: [row] } = await this.pool.query<CalendarRow>(calendarRowQuery, params(scope));
    if (!row || row.lifecycle_state !== "ready") throw new Error("CALENDAR_SAVE_NOT_AVAILABLE");
    const worldDate = checkedWorldDate(row);
    const publication = readStoredPublication(scope, row);
    if (publication && publication.source.worldDate > worldDate) throw new Error("CALENDAR_CORRUPT_WORLD_DATE");
    return publication ? { ...publication, source: { ...publication.source, worldDate } } : null;
  }

  async readReceipt(scope: SaveContext, key: string, signature: string): Promise<CalendarCommandResult | null> {
    const { rows: [row] } = await this.pool.query<{
      signature: string; revision: number; current_revision: number; changes: CalendarChange[];
      format_version: number; plan: CalendarPlan; deltas: CalendarReverseDelta[];
    }>(
      `SELECT r.signature,r.revision,r.changes,p.revision AS current_revision,p.format_version,p.plan,
        COALESCE((SELECT jsonb_agg(d.previous_plan_delta ORDER BY d.revision DESC)
          FROM save_calendar_revisions d WHERE d.account_id=r.account_id AND d.save_id=r.save_id
            AND d.revision > r.revision),'[]'::jsonb) AS deltas
       FROM save_calendar_revisions r JOIN save_calendar_publications p USING(account_id,save_id)
       JOIN saves s ON s.account_id=r.account_id AND s.id=r.save_id
       WHERE r.account_id=$1 AND r.save_id=$2 AND r.request_key=$3 AND s.lifecycle_state='ready'`, [...params(scope), key]);
    if (!row) return null;
    if (row.signature !== hash(signature)) throw new Error("CALENDAR_RECEIPT_CONFLICT");
    if (row.format_version !== 1 || !sameScope(scope, row.plan?.scope) || row.deltas.length !== row.current_revision - row.revision) {
      throw new Error("CALENDAR_CORRUPT_RECEIPT");
    }
    return { status: "published", revision: row.revision, plan: row.deltas.reduce(undoCalendarPlanDelta, row.plan), changes: row.changes };
  }

  async compareAndSwap(scope: SaveContext, expectedRevision: number, next: CalendarPublication): Promise<boolean> {
    const receipt = next.receipts.at(-1);
    if (!sameScope(scope, next.source.scope) || !sameScope(scope, next.plan.scope)) throw new Error("CALENDAR_SCOPE_MISMATCH");
    if (next.revision !== expectedRevision + 1 || receipt?.response.revision !== next.revision) {
      throw new Error("CALENDAR_INVALID_REVISION");
    }
    return this.transactions.execute(async tx => {
      // The save lock is also acquired first by the world advance transaction. A publication
      // cannot race an effective date change, nor can two first publications claim revision 1.
      const { rows: [save] } = await tx.query<CalendarSave>(
        `SELECT s.lifecycle_state,w.status AS world_status,w.world_date::text,s.world_date::text AS recorded_world_date,
                 s.catalog_version_sha256 AS catalog_version
         FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
         WHERE s.account_id=$1 AND s.id=$2 FOR UPDATE OF s`, params(scope));
      if (!save || save.lifecycle_state !== "ready") throw new Error("CALENDAR_SAVE_NOT_AVAILABLE");
      const { rows: [current] } = await tx.query<{ revision: number; format_version: number; plan: CalendarPlan }>(
        `SELECT revision,format_version,plan FROM save_calendar_publications WHERE account_id=$1 AND save_id=$2`, params(scope));
      if ((current?.revision ?? 0) !== expectedRevision) return false;
      if (current && (current.format_version !== 1 || !sameScope(scope, current.plan?.scope))) {
        throw new Error("CALENDAR_CORRUPT_PUBLICATION");
      }
      if (next.source.worldDate !== checkedWorldDate(save) || next.plan.worldDate !== save.world_date ||
          next.source.catalogVersion !== save.catalog_version || next.plan.catalogVersion !== save.catalog_version) {
        throw new Error("CALENDAR_DURABLE_SOURCE_STALE");
      }
      const matches = await sportingMatches(tx, scope);
      assertNativePublication(next.source, next.plan, matches);
      const clubs = [...new Set(next.source.fixtures.flatMap(fixture => [fixture.homeClubId, fixture.awayClubId]))];
      const participants = await tx.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM catalog_clubs WHERE source_sha256=$1 AND id=ANY($2::text[])",
        [next.source.catalogVersion, clubs]);
      if (participants.rows[0]?.count !== clubs.length) throw new Error("CALENDAR_UNKNOWN_DURABLE_PARTICIPANT");
      const values = [...params(scope), next.revision, JSON.stringify(next.source), JSON.stringify(next.overrides), JSON.stringify(next.plan)];
      const written = current
        ? await tx.query(`UPDATE save_calendar_publications SET revision=$3,source=$4,overrides=$5,plan=$6
          WHERE account_id=$1 AND save_id=$2 AND revision=$7`, [...values, expectedRevision])
        : await tx.query(`INSERT INTO save_calendar_publications(account_id,save_id,revision,format_version,source,overrides,plan)
          VALUES($1,$2,$3,1,$4,$5,$6) ON CONFLICT DO NOTHING`, values);
      if (written.rowCount !== 1) return false;
      await tx.query(
        `INSERT INTO save_calendar_revisions(account_id,save_id,revision,request_key,signature,previous_plan_delta,changes)
         VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [...params(scope), next.revision, receipt.key, hash(receipt.signature),
          current ? JSON.stringify(previousCalendarPlanDelta(current.plan, next.plan)) : null, JSON.stringify(receipt.response.changes)]);
      await tx.query(
        `WITH desired AS MATERIALIZED (
           SELECT * FROM jsonb_to_recordset($3::jsonb) AS d(edition_id text,match_id text,competition_id text,
             home_club_id text,away_club_id text,scheduled_on date)
         ), removed AS (
           DELETE FROM save_calendar_match_dates m WHERE m.account_id=$1 AND m.save_id=$2 AND NOT EXISTS (
             SELECT 1 FROM desired d WHERE d.edition_id=m.edition_id AND d.match_id=m.match_id)
         )
         INSERT INTO save_calendar_match_dates(account_id,save_id,edition_id,match_id,competition_id,home_club_id,away_club_id,scheduled_on)
         SELECT $1,$2,edition_id,match_id,competition_id,home_club_id,away_club_id,scheduled_on FROM desired
         ON CONFLICT(account_id,save_id,edition_id,match_id) DO UPDATE SET competition_id=EXCLUDED.competition_id,
           home_club_id=EXCLUDED.home_club_id,away_club_id=EXCLUDED.away_club_id,scheduled_on=EXCLUDED.scheduled_on
         WHERE (save_calendar_match_dates.competition_id,save_calendar_match_dates.home_club_id,
           save_calendar_match_dates.away_club_id,save_calendar_match_dates.scheduled_on)
           IS DISTINCT FROM (EXCLUDED.competition_id,EXCLUDED.home_club_id,EXCLUDED.away_club_id,EXCLUDED.scheduled_on)`,
        [...params(scope), JSON.stringify(changedDates(next.plan, matches))]);
      return true;
    });
  }
}
