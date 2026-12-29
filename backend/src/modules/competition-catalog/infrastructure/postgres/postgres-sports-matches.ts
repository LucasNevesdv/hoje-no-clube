import type { PostgresQueryExecutor } from "../../../save-context/infrastructure/postgres/postgres-transaction.js";
import type { CalendarFixture, CalendarPlan, CalendarResult } from "../../domain/calendar/model.js";
import type { SportsContext, SportsStateFilter, SportsVenue } from "../../application/sports-reader.js";

export interface StoredSportsMatch {
  editionId: string;
  matchId: string;
  competitionId: string | null;
  phaseId: string;
  groupId: string | null;
  round: number | null;
  date: string | null;
  originalDate: string | null;
  homeClubId: string | null;
  awayClubId: string | null;
  result: CalendarResult | null;
  fixture: CalendarFixture | null;
  diagnostic: string | null;
}

export function sportsHashSql(column: string) {
  return "encode(sha256(convert_to(" + column + ",'UTF8')),'hex')";
}

export function sportsMatchHashSql(edition: string, match: string) {
  return sportsHashSql(sportsHashSql(edition) + "||" + sportsHashSql(match));
}

const scopedView = `
  SELECT a.edition_id,a.match_id,a.competition_id,
    COALESCE(m.phase_id, scheduled.fixture->>'phaseId', pending.fixture->>'phaseId') AS phase_id,
    COALESCE(m.group_id, scheduled.fixture->>'groupId', pending.fixture->>'groupId') AS group_id,
    COALESCE(m.round_number,(scheduled.fixture->>'round')::integer,(pending.fixture->>'round')::integer) AS round_number,
    a.match_date,a.home_club_id,a.away_club_id,
    CASE WHEN m.state='confirmed' THEN
      jsonb_build_object('homeGoals',m.home_goals,'awayGoals',m.away_goals) ||
      CASE WHEN m.home_goals=(scheduled.fixture#>>'{result,homeGoals}')::integer
             AND m.away_goals=(scheduled.fixture#>>'{result,awayGoals}')::integer
           THEN COALESCE(scheduled.fixture->'result','{}'::jsonb) ELSE '{}'::jsonb END
    ELSE NULL END AS result,
    COALESCE(scheduled.fixture,pending.fixture) AS fixture,
    COALESCE(scheduled.fixture->>'plannedDate',pending.fixture->>'plannedDate',m.match_date::text) AS original_date,
    pending.diagnostic
  FROM save_world_calendar_matches a
  LEFT JOIN save_world_matches m USING(account_id,save_id,edition_id,match_id)
  LEFT JOIN scheduled ON scheduled.edition_id=a.edition_id AND scheduled.match_id=a.match_id
  LEFT JOIN pending ON pending.edition_id=a.edition_id AND pending.match_id=a.match_id
  WHERE a.account_id=$1 AND a.save_id=$2
`;

const publication = `
  WITH scheduled AS MATERIALIZED (
    SELECT a->'fixture' AS fixture,(a->>'date')::date AS date,
      a#>>'{fixture,editionId}' AS edition_id,a#>>'{fixture,matchId}' AS match_id
    FROM save_calendar_publications p CROSS JOIN LATERAL jsonb_array_elements(p.plan->'scheduled') a
    WHERE p.account_id=$1 AND p.save_id=$2
  ), pending AS MATERIALIZED (
    SELECT a->'fixture' AS fixture,a#>>'{diagnostic,code}' AS diagnostic,
      a#>>'{fixture,editionId}' AS edition_id,a#>>'{fixture,matchId}' AS match_id
    FROM save_calendar_publications p CROSS JOIN LATERAL jsonb_array_elements(p.plan->'pending') a
    WHERE p.account_id=$1 AND p.save_id=$2
  )
`;

const external = `
  SELECT p.edition_id,p.match_id,p.fixture->>'competitionId',p.fixture->>'phaseId',p.fixture->>'groupId',
    (p.fixture->>'round')::integer,p.date,p.fixture->>'homeClubId',p.fixture->>'awayClubId',
    p.fixture->'result',p.fixture,p.fixture->>'plannedDate',NULL::text
  FROM scheduled p WHERE p.fixture->>'status'='confirmed'
    AND NOT EXISTS(SELECT 1 FROM save_world_matches m
      WHERE m.account_id=$1 AND m.save_id=$2 AND m.edition_id=p.edition_id AND m.match_id=p.match_id)
  UNION ALL
  SELECT p.edition_id,p.match_id,p.fixture->>'competitionId',p.fixture->>'phaseId',p.fixture->>'groupId',
    (p.fixture->>'round')::integer,NULL::date,p.fixture->>'homeClubId',p.fixture->>'awayClubId',
    NULL::jsonb,p.fixture,p.fixture->>'plannedDate',p.diagnostic
  FROM pending p
  WHERE NOT EXISTS(SELECT 1 FROM save_world_calendar_matches a
    WHERE a.account_id=$1 AND a.save_id=$2 AND a.edition_id=p.edition_id AND a.match_id=p.match_id)
`;

interface MatchFilter {
  clubId?: string;
  editionId?: string;
  competitionId?: string;
  matchId?: string;
  phaseId?: string;
  groupId?: string;
  round?: number;
  start?: string;
  end?: string;
  state?: SportsStateFilter;
  venue?: SportsVenue;
  page: number;
  pendingPage: number;
  pageSize: number;
}

export interface SportsMatchSlice {
  items: StoredSportsMatch[];
  pending: StoredSportsMatch[];
  total: number;
  pendingTotal: number;
  competitions: string[];
}

const fields = `m.edition_id AS "editionId",m.match_id AS "matchId",m.competition_id AS "competitionId",
  m.phase_id AS "phaseId",m.group_id AS "groupId",m.round_number AS "round",
  m.match_date::text AS date,m.original_date AS "originalDate",m.home_club_id AS "homeClubId",
  m.away_club_id AS "awayClubId",m.result,m.fixture,m.diagnostic`;

export async function readSportsMatches(db: PostgresQueryExecutor, keys: string[], context: SportsContext, query: MatchFilter,
  neutral: ReadonlySet<string>): Promise<SportsMatchSlice> {
  const values: unknown[] = [...keys, context.worldDate, query.clubId ?? null, query.editionId ?? null,
    query.competitionId ?? null, query.matchId ?? null, query.phaseId ?? null, query.groupId ?? null, query.round ?? null,
    query.start ?? null, query.end ?? null, query.state ?? null, query.venue ?? null, [...neutral],
    query.pageSize, (query.page - 1) * query.pageSize, (query.pendingPage - 1) * query.pageSize];
  const result = await db.query<SportsMatchSlice>(`
    ${publication}, base AS (
      ${scopedView}
      UNION ALL ${external}
    ), scoped AS MATERIALIZED (
      SELECT ${fields},
        CASE WHEN m.match_date IS NULL THEN
          CASE WHEN m.diagnostic='DEPENDENCY_PENDING' THEN 'awaiting-opponent' ELSE 'postponed' END
        WHEN m.result IS NOT NULL AND m.result <> 'null'::jsonb THEN 'confirmed'
        WHEN m.match_date < $3::date THEN 'overdue' WHEN m.match_date = $3::date THEN 'today' ELSE 'upcoming' END AS status
      FROM base m
      WHERE ($4::text IS NULL OR $4 IN (m.home_club_id,m.away_club_id))
        AND ($5::text IS NULL OR ${sportsHashSql("m.edition_id")}=$5)
        AND ($7::text IS NULL OR ${sportsMatchHashSql("m.edition_id","m.match_id")}=$7)
        AND ($8::text IS NULL OR m.phase_id=$8) AND ($9::text IS NULL OR m.group_id=$9)
        AND ($10::integer IS NULL OR m.round_number=$10)
        AND (
          (m.match_date IS NOT NULL AND ($11::date IS NULL OR m.match_date >= $11)
            AND ($12::date IS NULL OR m.match_date < $12))
          OR (m.match_date IS NULL
            AND ($11::date IS NULL OR m.fixture#>>'{window,endDate}' IS NULL OR (m.fixture#>>'{window,endDate}')::date >= $11)
            AND ($12::date IS NULL OR m.fixture#>>'{window,startDate}' IS NULL OR (m.fixture#>>'{window,startDate}')::date < $12))
        )
        AND ($14::text IS NULL OR $14 = CASE WHEN
          (m.edition_id || chr(31) || m.match_id)=ANY($15::text[]) THEN 'neutral'
          WHEN m.home_club_id=$4 THEN 'home' WHEN m.away_club_id=$4 THEN 'away' END)
    ), filtered AS (
      SELECT * FROM scoped WHERE ($6::text IS NULL OR ${sportsHashSql('COALESCE("competitionId","editionId")')}=$6) AND ($13::text IS NULL OR $13=status OR
        ($13='rescheduled' AND date IS NOT NULL AND "originalDate" IS NOT NULL AND "originalDate"<>date))
    ), dated AS (
      SELECT * FROM filtered WHERE date IS NOT NULL ORDER BY date,"matchId","editionId" LIMIT $16 OFFSET $17
    ), undated AS (
      SELECT * FROM filtered WHERE date IS NULL ORDER BY "originalDate" NULLS LAST,"matchId","editionId" LIMIT $16 OFFSET $18
    )
    SELECT COALESCE((SELECT jsonb_agg(d ORDER BY date,"matchId","editionId") FROM dated d),'[]') AS items,
      COALESCE((SELECT jsonb_agg(p ORDER BY "originalDate" NULLS LAST,"matchId","editionId") FROM undated p),'[]') AS pending,
      (SELECT count(*)::integer FROM filtered WHERE date IS NOT NULL) AS total,
      (SELECT count(*)::integer FROM filtered WHERE date IS NULL) AS "pendingTotal",
      ARRAY(SELECT DISTINCT COALESCE("competitionId","editionId") FROM scoped) AS competitions
  `, values);
  return result.rows[0]!;
}

export async function readClubAgenda(db: PostgresQueryExecutor, keys: string[], clubId: string, day: string) {
  const result = await db.query<StoredSportsMatch>(`
    WITH current AS (
      (SELECT a.* FROM save_world_calendar_matches a
       WHERE a.account_id=$1 AND a.save_id=$2 AND $3 IN (a.home_club_id,a.away_club_id)
         AND a.state='scheduled' AND a.match_date >= $4::date ORDER BY a.match_date,a.match_id,a.edition_id LIMIT 1)
      UNION ALL
      (SELECT a.* FROM save_world_calendar_matches a
       WHERE a.account_id=$1 AND a.save_id=$2 AND $3 IN (a.home_club_id,a.away_club_id)
         AND a.state='scheduled' AND a.match_date < $4::date ORDER BY a.match_date,a.match_id,a.edition_id LIMIT 1)
    )
    SELECT a.edition_id AS "editionId",a.match_id AS "matchId",a.competition_id AS "competitionId",
      m.phase_id AS "phaseId",m.group_id AS "groupId",m.round_number AS round,
      a.match_date::text AS date,m.match_date::text AS "originalDate",
      a.home_club_id AS "homeClubId",a.away_club_id AS "awayClubId",NULL AS result,NULL AS fixture,NULL AS diagnostic
    FROM current a LEFT JOIN save_world_matches m USING (account_id,save_id,edition_id,match_id)
    ORDER BY a.match_date,a.match_id,a.edition_id
  `, [...keys, clubId, day]);
  return { next: result.rows.find(row => row.date! >= day), overdue: result.rows.find(row => row.date! < day) };
}

export async function readPublicationDetails(db: PostgresQueryExecutor, keys: string[], editionId?: string, clubId?: string, matchIds?: string[]) {
  const result = await db.query<{ scheduled: CalendarPlan["scheduled"]; pending: CalendarPlan["pending"]; waiting: CalendarPlan["waitingPhases"] }>(`
    SELECT ARRAY(SELECT a FROM jsonb_array_elements(p.plan->'scheduled') a
        WHERE ($3::text IS NULL OR a#>>'{fixture,editionId}'=$3)
        AND ($4::text IS NULL OR $4 IN (a#>>'{fixture,homeClubId}',a#>>'{fixture,awayClubId}'))
        AND ($5::text[] IS NULL OR a#>>'{fixture,matchId}'=ANY($5))) AS scheduled,
      ARRAY(SELECT a FROM jsonb_array_elements(p.plan->'pending') a
        WHERE ($3::text IS NULL OR a#>>'{fixture,editionId}'=$3)
        AND ($4::text IS NULL OR $4 IN (a#>>'{fixture,homeClubId}',a#>>'{fixture,awayClubId}'))
        AND NOT EXISTS(SELECT 1 FROM save_world_matches m
          WHERE m.account_id=$1 AND m.save_id=$2 AND m.edition_id=a#>>'{fixture,editionId}'
            AND m.match_id=a#>>'{fixture,matchId}' AND m.state='confirmed')
        ORDER BY a#>>'{fixture,plannedDate}' NULLS LAST,a#>>'{fixture,matchId}') AS pending,
      ARRAY(SELECT a FROM jsonb_array_elements(p.plan->'waitingPhases') a WHERE a->>'editionId'=$3) AS waiting
    FROM save_calendar_publications p WHERE p.account_id=$1 AND p.save_id=$2
  `, [...keys, editionId ?? null, clubId ?? null, matchIds ?? null]);
  return result.rows[0] ?? { scheduled: [], pending: [], waiting: [] };
}

export async function readChangeReasons(db: PostgresQueryExecutor, keys: string[], matches: StoredSportsMatch[]) {
  const scoped = matches.filter(row => row.date === null || (row.originalDate && row.originalDate !== row.date));
  if (!scoped.length) return new Map<string, { previousDate: string | null; reason: string | null }>();
  const result = await db.query<{ editionId: string; matchId: string; previousDate: string | null; reason: string | null }>(`
    SELECT DISTINCT ON (r.edition_id,r.match_id) r.edition_id AS "editionId",r.match_id AS "matchId",
      c->>'previousDate' AS "previousDate",c->>'reason' AS reason
    FROM save_calendar_revisions v CROSS JOIN LATERAL jsonb_array_elements(v.changes) c
    JOIN unnest($3::text[],$4::text[]) r(edition_id,match_id)
      ON c#>>'{match,editionId}'=r.edition_id AND c#>>'{match,matchId}'=r.match_id
    WHERE v.account_id=$1 AND v.save_id=$2 ORDER BY r.edition_id,r.match_id,v.revision DESC
  `, [...keys, scoped.map(row => row.editionId), scoped.map(row => row.matchId)]);
  return new Map(result.rows.map(row => [JSON.stringify([row.editionId, row.matchId]), row]));
}

export async function findPublishedEdition(db: PostgresQueryExecutor, keys: string[], publicId: string) {
  const result = await db.query<{ editionId: string; competitionId: string | null }>(`
    ${publication}
    SELECT e.edition_id AS "editionId",e.competition_id AS "competitionId" FROM (
      SELECT edition_id,fixture->>'competitionId' AS competition_id FROM scheduled
      UNION ALL SELECT edition_id,fixture->>'competitionId' FROM pending
      UNION ALL SELECT a->>'editionId',NULL FROM save_calendar_publications p
        CROSS JOIN LATERAL jsonb_array_elements(p.plan->'waitingPhases') a
        WHERE p.account_id=$1 AND p.save_id=$2
    ) e WHERE ${sportsHashSql("e.edition_id")}=$3
    ORDER BY e.competition_id NULLS LAST LIMIT 1
  `, [...keys, publicId]);
  return result.rows[0];
}

/** The publication can outlive a native result. Use native score/date in the tie, too. */
export async function overlayConfirmedCupMatches(db: PostgresQueryExecutor, keys: string[], editionId: string,
  rows: StoredSportsMatch[]) {
  if (!rows.length) return rows;
  const result = await db.query<{ matchId: string; date: string; home: number; away: number }>(`
    SELECT match_id AS "matchId",match_date::text AS date,home_goals AS home,away_goals AS away
    FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND edition_id=$3
      AND match_id=ANY($4::text[]) AND state='confirmed'
  `, [...keys,editionId,rows.map(row => row.matchId)]);
  const native = new Map(result.rows.map(row => [row.matchId,row]));
  return rows.map(row => {
    const current = native.get(row.matchId);
    if (!current) return row;
    const result = row.result?.homeGoals === current.home && row.result.awayGoals === current.away
      ? row.result : { homeGoals: current.home, awayGoals: current.away };
    return { ...row, date: current.date, result };
  });
}
