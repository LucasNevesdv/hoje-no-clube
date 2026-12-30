import assert from "node:assert/strict";
import { isDeepStrictEqual, types } from "node:util";
import type { Pool, PoolClient } from "pg";
import { isOwnedJson } from "../../src/shared/owned-json.js";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import {
  consolidateMatch, decodeMatchTimeline, MATCH_ENGINE_VERSION, MATCH_PARAMETERS_VERSION,
  type CompactMatchTimeline, type MatchFixture, type MatchInput
} from "../../src/modules/match-simulation/domain/index.js";
import { assertMatchSeed } from "../../src/modules/match-simulation/domain/random.js";

import {
  copyDayMatchAttempt, MATCH_AGGREGATE_SCHEMA_VERSION, matchDayOutputFormat,
  type DayMatchAttempt, type MatchDayBlockResult, type MatchDayOutputFormat
} from "../../src/modules/match-simulation/application/match-day-execution.js";
import type { MatchDayIdentity, PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import { buildMatchTeams, createMatchEligibility, type MatchRosterSnapshot } from "../../src/modules/match-simulation/application/load-tactics-match-input.js";
import { simulateSeededMatch, simulateSeededMatchAggregate, type MatchSimulationJob } from "../../src/modules/match-simulation/application/match-execution.js";
import {
  copyValidatedMatchWorkerBlock, deriveMatchRosterDigest, hasSubmittedMatchRoster
} from "../../src/modules/match-simulation/infrastructure/match-worker-pool.js";
import { aggregateFactCount, aggregatePacket, hasOwnedSyntheticPublicationMaterial, wireFacts } from "./match-simulation-r3-qa-publication-wire.js";
export const schema = "qa_task029_day_v2";
export const projectionSql = [
  "CREATE SCHEMA IF NOT EXISTS " + schema,
  "CREATE TABLE IF NOT EXISTS " + schema + ".scope (" +
    "account uuid NOT NULL, save uuid NOT NULL, revision bigint NOT NULL, game_date date NOT NULL, cash bigint NOT NULL, " +
    "PRIMARY KEY(account,save))",
  "CREATE TABLE IF NOT EXISTS " + schema + ".attempt (" +
    "account uuid NOT NULL, save uuid NOT NULL, request uuid NOT NULL, revision bigint NOT NULL, target date NOT NULL, " +
    "engine int NOT NULL, params int NOT NULL, packet int NOT NULL, reply jsonb, " +
    "PRIMARY KEY(account,save,request), FOREIGN KEY(account,save) REFERENCES " + schema + ".scope ON DELETE CASCADE)",
  "CREATE TABLE IF NOT EXISTS " + schema + ".due (" +
    "account uuid NOT NULL, save uuid NOT NULL, request uuid NOT NULL, match text NOT NULL, " +
    "edition text NOT NULL, home text NOT NULL, away text NOT NULL, predecessor text, cash bigint NOT NULL, " +
    "format text NOT NULL CHECK(format IN ('timeline','aggregate')), " +
    "PRIMARY KEY(account,save,request,match), UNIQUE(account,save,request,match,format), " +
    "FOREIGN KEY(account,save,request) REFERENCES " + schema + ".attempt ON DELETE CASCADE, " +
    "CHECK (home <> away AND (predecessor IS NULL OR match <> predecessor)))",
  "ALTER TABLE " + schema + ".due ADD COLUMN IF NOT EXISTS league bool NOT NULL DEFAULT true",
  "CREATE TABLE IF NOT EXISTS " + schema + ".result (" +
    "account uuid NOT NULL, save uuid NOT NULL, request uuid NOT NULL, match text NOT NULL, " +
    "home_goals int NOT NULL CHECK(home_goals >= 0), away_goals int NOT NULL CHECK(away_goals >= 0), " +
    "format text NOT NULL CHECK(format IN ('timeline','aggregate')), packet int NOT NULL CHECK(packet > 0), " +
    "events int NOT NULL CHECK(events >= 0 AND (format = 'aggregate' OR events > 0)), " +
    "payload bytea NOT NULL CHECK(octet_length(payload) > 0), PRIMARY KEY(account,save,request,match), " +
    "FOREIGN KEY(account,save,request,match,format) REFERENCES " + schema + ".due(account,save,request,match,format) ON DELETE CASCADE)",
  "CREATE TABLE IF NOT EXISTS " + schema + ".points (" +
    "account uuid NOT NULL, save uuid NOT NULL, request uuid NOT NULL, edition text NOT NULL, " +
    "club text NOT NULL, played int NOT NULL CHECK(played > 0), points int NOT NULL CHECK(points >= 0), " +
    "PRIMARY KEY(account,save,request,edition,club), FOREIGN KEY(account,save,request) REFERENCES " + schema + ".attempt ON DELETE CASCADE)",
  "CREATE INDEX IF NOT EXISTS qa_task029_day_result_lookup ON " + schema + ".due(account, save, edition, match, request)",
  "CREATE INDEX IF NOT EXISTS qa_task029_day_points_lookup ON " + schema + ".points(account, save, edition, points DESC, club)",
  "CREATE OR REPLACE VIEW " + schema + ".published AS " +
    "SELECT result.* FROM " + schema + ".result result JOIN " + schema + ".attempt a USING(account,save,request) WHERE a.reply IS NOT NULL",
  "CREATE OR REPLACE VIEW " + schema + ".standings AS " +
    "SELECT points.* FROM " + schema + ".points points JOIN " + schema + ".attempt a USING(account,save,request) WHERE a.reply IS NOT NULL"
];

export interface ProjectionScope {
  account: string;
  save: string;
}

export interface ProjectionAttempt extends ProjectionScope {
  request: string;
  revision: number;
  target: string;
  engine: number;
  params: number;
  packet: number;
}

export interface FixtureFact {
  match: string;
  edition: string;
  home: string;
  away: string;
  predecessor?: string;
  league?: boolean;
  format?: MatchDayOutputFormat;
  cash: string;
}

export interface CompactFact {
  match: string;
  timeline: CompactMatchTimeline;
  input?: MatchInput;
}

export interface WireFact {
  match: string;
  format: MatchDayOutputFormat;
  engine: number;
  params: number;
  packet: number;
  homeGoals: number;
  awayGoals: number;
  events: number;
  payload: Buffer;
  fixture?: MatchFixture;
  input?: MatchInput;
  summary?: MatchDayBlockResult["summaries"][number];
}

export interface PublicationReply {
  matches: number;
  revision: string;
  date: string;
  cash: string;
}

export type WriterMethod = "unnest" | "values";

class WorkerBinding {
  readonly #destination: Readonly<ProjectionAttempt>;

  constructor(destination: Readonly<ProjectionAttempt>, readonly day: MatchDayIdentity,
    readonly roster: MatchRosterSnapshot | null, readonly fixtures: ReadonlyMap<string, MatchFixture>,
    readonly attempts: ReadonlyMap<string, DayMatchAttempt>, readonly worldOutput?: "timeline") {
    this.#destination = destination;
    Object.freeze(this);
  }

  get destination(): Readonly<ProjectionAttempt> { return this.#destination; }

  static requireDestination(binding: WorkerBinding, attempt: ProjectionAttempt): Readonly<ProjectionAttempt> {
    const destination = binding.#destination;
    assert.deepEqual(publicationDestination(attempt), destination, "A captura pertence a outra tentativa de publicação");
    return destination;
  }
}
const capturedBindings = new WeakSet<WorkerBinding>();

function publicationDestination({ account, save, request, revision, target, engine, params, packet }: ProjectionAttempt): ProjectionAttempt {
  return { account, save, request, revision, target, engine, params, packet };
}

function ownCapturedData<T>(source: T, copies: WeakMap<object, unknown>): T {
  if (source === null || typeof source !== "object") {
    if (typeof source === "function" || typeof source === "symbol") throw new Error("qa_capture_data_type");
    return source;
  }
  if (hasOwnedSyntheticPublicationMaterial(source) || isOwnedJson(source)) return source;
  if (types.isProxy(source)) throw new Error("qa_capture_data_type");
  const existing = copies.get(source);
  if (existing !== undefined) return existing as T;
  const array = Array.isArray(source);
  const prototype = Object.getPrototypeOf(source);
  if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null)
    throw new Error("qa_capture_data_type");
  const target = (array ? new Array(source.length) : prototype === null ? Object.create(null) : {}) as Record<string, unknown>;
  copies.set(source, target);
  for (const key of Reflect.ownKeys(source)) {
    if (array && key === "length") continue;
    if (typeof key !== "string") throw new Error("qa_capture_data_type");
    const field = Object.getOwnPropertyDescriptor(source, key);
    if (!field?.enumerable || !Object.hasOwn(field, "value")) throw new Error("qa_capture_data_type");
    const value = field.value === null || (typeof field.value !== "object" && typeof field.value !== "function" &&
      typeof field.value !== "symbol") ? field.value : ownCapturedData(field.value, copies);
    if (key === "__proto__") Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
    else target[key] = value;
  }
  return Object.freeze(target) as T;
}

function capturedMap<K, V>(entriesByKey: Map<K, V>): ReadonlyMap<K, V> {
  const view: ReadonlyMap<K, V> = {
    get size() { return entriesByKey.size; },
    get: key => entriesByKey.get(key),
    has: key => entriesByKey.has(key),
    keys: () => entriesByKey.keys(),
    values: () => entriesByKey.values(),
    entries: () => entriesByKey.entries(),
    [Symbol.iterator]: () => entriesByKey.entries(),
    forEach(callback, thisArg) {
      for (const [key, value] of entriesByKey) callback.call(thisArg, value, key, view);
    }
  };
  return Object.freeze(view);
}

export function capturePublicationBinding(destination: ProjectionAttempt, prepared: PreparedMatchDay,
  attempts: ReadonlyMap<string, DayMatchAttempt>,
  worldOutput?: "timeline"): WorkerBinding {
  const { scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId, roster } = prepared;
  assert.equal(destination.target, date, "A data de destino diverge da preparação autorizada");
  // The map is shared by all parts of this capture so repeated references keep their topology.
  const copies = new WeakMap<object, unknown>();
  const own = <T>(value: T) => ownCapturedData(value, copies);
  function captureEntries<T>(source: ReadonlyMap<string, T>) {
    const entriesByKey = new Map<string, T>();
    for (const [id, value] of source) entriesByKey.set(id, own(value));
    return capturedMap(entriesByKey);
  }
  const capturedRoster = roster && Object.freeze({ worldDate: roster.worldDate, origin: own(roster.origin),
    clubs: captureEntries(roster.clubs), confirmed: captureEntries(roster.confirmed) });
  const fixturesByKey = new Map<string, MatchFixture>();
  for (const fixture of prepared.fixtures) {
    const owned = own(fixture);
    fixturesByKey.set(calendarMatchKey(owned), owned);
  }
  const capturedAttempts = new Map<string, DayMatchAttempt>();
  for (const [match, attempt] of attempts) capturedAttempts.set(match, own(copyDayMatchAttempt(attempt)));
  const binding = new WorkerBinding(Object.freeze(publicationDestination(destination)),
    own({ scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId }),
    capturedRoster, capturedMap(fixturesByKey), capturedMap(capturedAttempts), worldOutput);
  capturedBindings.add(binding);
  return binding;
}
type SQLResult = readonly [match: string, homeGoals: number, awayGoals: number, events: number,
  format: MatchDayOutputFormat, packet: number, payload: Buffer];

function checkVersions(attempt: ProjectionAttempt, fact: WireFact): void {
  const packet = fact.format === "aggregate" ? MATCH_AGGREGATE_SCHEMA_VERSION : attempt.packet;
  if (fact.engine !== attempt.engine || fact.params !== attempt.params || fact.packet !== packet) {
    throw new Error("qa_versions");
  }
}
export function projectionStore(pool: Pool) {
  const key = (attempt: ProjectionAttempt) => [attempt.account, attempt.save, attempt.request];
  const tx = async <T>(run: (client: PoolClient) => Promise<T>) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await run(client);
      const beforeCommit = performance.now();
      await client.query("COMMIT");
      return { result, commitMs: performance.now() - beforeCommit };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };

  async function open(scope: ProjectionScope, originDate = "2027-07-28") {
    await pool.query("INSERT INTO " + schema + ".scope(account,save,revision,game_date,cash) VALUES($1,$2,1,$3,1000000)",
      [scope.account, scope.save, originDate]);
  }

  async function prepare(attempt: ProjectionAttempt, facts: readonly FixtureFact[]) {
    await tx(async client => {
      await client.query("INSERT INTO " + schema + ".attempt(account,save,request,revision,target,engine,params,packet) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [...key(attempt), attempt.revision, attempt.target, attempt.engine, attempt.params, attempt.packet]);
      await client.query("INSERT INTO " + schema + ".due(account,save,request,match,edition,home,away,predecessor,cash,league,format) " +
        "SELECT $1,$2,$3,match,edition,home,away,predecessor,cash,COALESCE(league,true),COALESCE(format,'timeline') FROM jsonb_to_recordset($4) AS facts(" +
        "match text,edition text,home text,away text,predecessor text,cash bigint,league bool,format text)", [...key(attempt), JSON.stringify(facts)]);
    });
  }

  function stage(attempt: ProjectionAttempt, facts: readonly CompactFact[], method: WriterMethod) {
    return stageWire(attempt, facts.map(({ match, timeline, input }) => ({
      match, format: "timeline", engine: timeline.engineVersion, params: timeline.parametersVersion, packet: timeline.schemaVersion,
      homeGoals: timeline.regulation.homeGoals + (timeline.extraTime?.homeGoals ?? 0),
      awayGoals: timeline.regulation.awayGoals + (timeline.extraTime?.awayGoals ?? 0),
      events: timeline.events.length, input, payload: Buffer.from(JSON.stringify(timeline))
    })), method);
  }

  async function stageWire(attempt: ProjectionAttempt, facts: readonly WireFact[], method: WriterMethod,
    onValidated?: () => void, replays?: ReadonlyMap<string, MatchSimulationJob>) {
    if (!facts.length) return { result: 0, commitMs: 0, validationMs: 0 };
    checkUnique(facts);
    const beginValidation = performance.now();
    const records = facts.map(fact => {
      const { match, format, engine, params, packet, homeGoals, awayGoals, events, summary } = fact;
      const replay = replays?.get(match);
      if (replays) assert(replay);
      const input = replay?.input ?? fact.input;
      checkVersions(attempt, fact);
      const scheduled = input?.fixture ?? fact.fixture;
      if (scheduled) assert.equal(calendarMatchKey(scheduled), match);
      // Own and validate the bytes passed to PostgreSQL. The parser's events are discarded one match at a time.
      const payload = Buffer.from(fact.payload);
      if (format === "aggregate") {
        assert(replay && summary && "scorers" in summary);
        const aggregate = aggregatePacket(payload);
        assert.equal(aggregate.packet, packet);
        assert.equal(aggregate.engine, engine);
        assert.equal(aggregate.params, params);
        const { regulation, extraTime, penalties, decision, scorers, cards, injuries } = summary;
        assert.deepEqual(aggregate.facts, {
          regulation, ...(extraTime && { extraTime }), ...(penalties && { penalties }), ...(decision && { decision }),
          scorers, cards, injuries
        }, "Resumo diverge do agregado");
        assert(isDeepStrictEqual(aggregate.facts, simulateSeededMatchAggregate(replay)),
          "O agregado diverge do replay da semente autorizada");
        assert.equal(aggregateFactCount(aggregate.facts), events);
        return [match, homeGoals, awayGoals, events, format, packet, payload] as const;
      }
      const compact: CompactMatchTimeline = JSON.parse(payload.toString("utf8"));
      const timeline = decodeMatchTimeline(compact, input);
      if (compact.engineVersion !== engine || compact.parametersVersion !== params || compact.schemaVersion !== packet) {
        throw new Error("qa_versions");
      }
      assert.equal(timeline.events.length, events, "Contagem de eventos diverge do pacote");
      assert.equal(timeline.regulation.homeGoals + (timeline.extraTime?.homeGoals ?? 0), homeGoals,
        "Resumo esportivo diverge do placar do mandante");
      assert.equal(timeline.regulation.awayGoals + (timeline.extraTime?.awayGoals ?? 0), awayGoals,
        "Resumo esportivo diverge do placar do visitante");
      const validated = summary || replay ? consolidateMatch(timeline) : undefined;
      if (summary && validated) {
        assert("statistics" in summary);
        const { regulation, extraTime, penalties, decision, statistics } = validated;
        assert.deepEqual({ regulation, extraTime, penalties, decision, statistics }, {
          regulation: summary.regulation, extraTime: summary.extraTime, penalties: summary.penalties,
          decision: summary.decision, statistics: summary.statistics
        }, "Resumo esportivo diverge da cronologia");
      }
      if (replay) {
        assert(isDeepStrictEqual(validated, simulateSeededMatch(replay)),
          "A cronologia diverge do replay da semente autorizada");
      }
      return [match, homeGoals, awayGoals, events, format, packet, payload] as const;
    });
    const validationMs = performance.now() - beginValidation;
    onValidated?.();
    return { ...await writeRows(attempt, records, method), validationMs };
  }

  function checkUnique(facts: readonly WireFact[]) {
    if (new Set(facts.map(fact => fact.match)).size !== facts.length) throw new Error("qa_duplicate_in_block");
  }

  async function stageBlock(attempt: ProjectionAttempt, block: MatchDayBlockResult, binding: WorkerBinding,
    method: WriterMethod, onValidated?: (matches: readonly string[]) => void) {
    const beginVerification = performance.now();
    assert(capturedBindings.has(binding), "A captura de publicação não foi emitida pela fábrica");
    const destination = WorkerBinding.requireDestination(binding, attempt);
    const proof = copyValidatedMatchWorkerBlock(block);
    const facts = wireFacts(block, binding.fixtures, proof);
    checkUnique(facts);
    if (proof) {
      const { scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId } = binding.day;
      assert.deepEqual(proof.day, { scope, date, worldDate, catalogVersion, saveRevision, calendarRevision, managerClubId },
        "O bloco atestado pertence a outra revisão, data ou carreira");
      assert.equal(block.manager, proof.manager);
      assert.equal(block.format, proof.format);
      assert.equal(proof.jobs.length, facts.length);
    }
    assert.equal(destination.target, binding.day.date);
    const summaries = proof?.summaries ?? block.summaries;
    for (const [index, fact] of facts.entries()) {
      const expected = binding.attempts.get(fact.match);
      assert(expected && fact.fixture);
      assert.equal(summaries[index]!.attemptId, expected.attemptId);
      checkVersions(destination, fact);
      assert.equal(fact.engine, expected.versions?.engineVersion ?? destination.engine);
      assert.equal(fact.params, expected.versions?.parametersVersion ?? destination.params);
      if (proof) {
        const job = proof.jobs[index]!;
        assert.deepEqual(job.fixture, fact.fixture);
        assert.equal(job.attemptId, expected.attemptId);
        assert(job.seedHex === expected.seedHex, "O bloco atestado diverge da semente da tentativa");
        assert.equal(job.engineVersion, fact.engine);
        assert.equal(job.parametersVersion, fact.params);
      }
      const managed = fact.fixture.homeClubId === binding.day.managerClubId || fact.fixture.awayClubId === binding.day.managerClubId;
      assert.equal(block.manager, managed, "O bloco não corresponde à partida prioritária");
      assert.equal(fact.format, matchDayOutputFormat({ manager: managed, worldOutput: binding.worldOutput }),
        "Formato diverge da saída autorizada da partida");
    }
    const roster = binding.roster;
    assert(roster && roster.worldDate === binding.day.worldDate, "A preparação autorizada precisa do elenco congelado");
    const validated = () => onValidated?.(facts.map(fact => fact.match));
    if (!proof) {
      const evaluate = createMatchEligibility(roster.origin);
      const replays = new Map(facts.map(fact => {
        const expected = binding.attempts.get(fact.match)!;
        const fixture = binding.fixtures.get(fact.match)!;
        assertMatchSeed(expected.seedHex);
        const versions = expected.versions ?? { engineVersion: MATCH_ENGINE_VERSION, parametersVersion: MATCH_PARAMETERS_VERSION };
        const input: MatchInput = { ...buildMatchTeams(roster, fixture, undefined, evaluate),
          engineVersion: versions.engineVersion, parametersVersion: versions.parametersVersion,
          attemptId: expected.attemptId, fixture };
        return [fact.match, { input, seedHex: expected.seedHex }] as const;
      }));
      const verificationMs = performance.now() - beginVerification;
      const stored = await stageWire(destination, facts, method, validated, replays);
      return { ...stored, verificationMs, facts, path: "decoder" as const, rosterValidation: "replay" as const };
    }
    const fixtures = facts.map(fact => binding.fixtures.get(fact.match)!);
    // The registered capture owns every value used in this provenance comparison.
    const submitted = hasSubmittedMatchRoster(block, roster, fixtures);
    if (!submitted) {
      const authorized = deriveMatchRosterDigest(roster, fixtures);
      assert(authorized === proof.rosterDigest, "O bloco atestado diverge do elenco autorizado");
    }
    const verificationMs = performance.now() - beginVerification;
    const records: SQLResult[] = facts.map(({ match, homeGoals, awayGoals, events, format, packet, payload }) =>
      [match, homeGoals, awayGoals, events, format, packet, payload]);
    validated();
    return { ...await writeRows(destination, records, method), verificationMs, validationMs: 0, facts, path: "witness" as const,
      rosterValidation: submitted ? "submitted" as const : "digest" as const };
  }

  async function writeRows(attempt: ProjectionAttempt, records: readonly SQLResult[], method: WriterMethod) {
    if (!records.length) return { result: 0, commitMs: 0 };
    const params: unknown[] = [...key(attempt)];
    const incoming = method === "unnest" ?
      "SELECT * FROM unnest($4::text[], $5::int[], $6::int[], $7::int[], $8::text[], $9::int[], $10::bytea[])" :
      "VALUES " + records.map((_, index) => {
        const start = 4 + index * 7;
        return "($" + start + "::text,$" + (start + 1) + "::int,$" + (start + 2) + "::int,$" +
          (start + 3) + "::int,$" + (start + 4) + "::text,$" + (start + 5) + "::int,$" + (start + 6) + "::bytea)";
      }).join(",");
    if (method === "unnest") [0, 1, 2, 3, 4, 5, 6].forEach(index => params.push(records.map(row => row[index])));
    else records.forEach(row => params.push(...row));

    return tx(async client => {
      const header = await client.query("SELECT 1 FROM " + schema + ".attempt WHERE account=$1 AND save=$2 AND request=$3 " +
        "AND reply IS NULL AND (revision,target,engine,params,packet)=($4,$5,$6,$7,$8) FOR SHARE",
        [...key(attempt), attempt.revision, attempt.target, attempt.engine, attempt.params, attempt.packet]);
      if (header.rowCount !== 1) throw new Error("qa_wrong_or_finished_attempt");
      // A retry is accepted only when the stored bytes agree, without duplicating a result row.
      const insert = await client.query("WITH incoming(match,home_goals,away_goals,events,format,packet,payload) AS (" + incoming + ") " +
        "INSERT INTO " + schema + ".result AS previous(account,save,request,match,home_goals,away_goals,events,format,packet,payload) " +
        "SELECT $1,$2,$3,incoming.* FROM incoming ON CONFLICT(account,save,request,match) DO UPDATE " +
        "SET home_goals=EXCLUDED.home_goals WHERE (previous.home_goals,previous.away_goals,previous.events,previous.format,previous.packet,previous.payload)=" +
        "(EXCLUDED.home_goals,EXCLUDED.away_goals,EXCLUDED.events,EXCLUDED.format,EXCLUDED.packet,EXCLUDED.payload)", params);
      if (insert.rowCount !== records.length) throw new Error("qa_conflicting_block");
      return records.length;
    });
  }

  async function publish(attempt: ProjectionAttempt) {
    return tx(async client => {
      const args = key(attempt);
      let checkpoint = performance.now();
      const { rows: [a] } = await client.query<{ reply: PublicationReply | null; revision: string; target: string }>(
        "SELECT reply,revision::text,target::text FROM " + schema + ".attempt WHERE account=$1 AND save=$2 AND request=$3 " +
        "AND (revision,target,engine,params,packet)=($4,$5,$6,$7,$8) FOR UPDATE",
        [...args, attempt.revision, attempt.target, attempt.engine, attempt.params, attempt.packet]);
      let stamp = performance.now();
      const phases = { attemptLockMs: stamp - checkpoint, scopeLockMs: 0, completenessMs: 0, standingsMs: 0, effectsMs: 0 };
      checkpoint = stamp;
      if (!a) throw new Error("qa_unknown_attempt");
      if (a.reply) return { reply: a.reply, replayed: true, phases };
      const scope = await client.query("SELECT 1 FROM " + schema + ".scope WHERE account=$1 AND save=$2 AND revision=$3 " +
        "AND game_date+1=$4::date FOR UPDATE", [attempt.account, attempt.save, a.revision, a.target]);
      if (scope.rowCount !== 1) throw new Error("qa_stale_revision_or_date");
      stamp = performance.now(); phases.scopeLockMs = stamp - checkpoint; checkpoint = stamp;
      const { rows: [summary] } = await client.query<{ missing: number; unresolved: number; matches: number; cash: string }>(
        "SELECT count(*)::int AS matches, count(*) FILTER(WHERE r.match IS NULL)::int AS missing, " +
        "count(*) FILTER(WHERE d.predecessor IS NOT NULL AND predecessor.match IS NULL)::int AS unresolved, " +
        "COALESCE(sum(d.cash),0)::text AS cash FROM " + schema + ".due d LEFT JOIN LATERAL (SELECT match FROM " + schema +
        ".result result WHERE (result.account,result.save,result.request,result.match)=($1,$2,$3,d.match) LIMIT 1) r ON true " +
        "LEFT JOIN LATERAL (SELECT match FROM " + schema + ".result result WHERE " +
        "(result.account,result.save,result.request,result.match)=($1,$2,$3,d.predecessor) LIMIT 1) predecessor ON true " +
        "WHERE (d.account,d.save,d.request)=($1,$2,$3)", args);
      if (!summary || summary.missing || summary.unresolved) throw new Error("qa_incomplete_round");
      stamp = performance.now(); phases.completenessMs = stamp - checkpoint; checkpoint = stamp;
      await client.query("INSERT INTO " + schema + ".points(account,save,request,edition,club,played,points) " +
        "SELECT $1,$2,$3,d.edition,entry.club,count(*)::int,sum(entry.points)::int FROM " + schema + ".due d " +
        "JOIN LATERAL (SELECT home_goals,away_goals FROM " + schema + ".result result WHERE " +
        "(result.account,result.save,result.request,result.match)=($1,$2,$3,d.match) LIMIT 1) r ON true JOIN LATERAL (VALUES " +
        "(d.home, CASE WHEN r.home_goals > r.away_goals THEN 3 WHEN r.home_goals = r.away_goals THEN 1 ELSE 0 END), " +
        "(d.away, CASE WHEN r.away_goals > r.home_goals THEN 3 WHEN r.home_goals = r.away_goals THEN 1 ELSE 0 END)) " +
        "entry(club,points) ON true WHERE (d.account,d.save,d.request)=($1,$2,$3) AND d.league GROUP BY d.edition,entry.club", args);
      stamp = performance.now(); phases.standingsMs = stamp - checkpoint; checkpoint = stamp;
      const { rows: [reply] } = await client.query<Omit<PublicationReply, "matches">>("UPDATE " + schema +
        ".scope SET revision=revision+1,game_date=$3::date,cash=cash+$4::bigint WHERE account=$1 AND save=$2 " +
        "RETURNING revision::text AS revision, game_date::text AS date, cash::text AS cash",
        [attempt.account, attempt.save, a.target, summary.cash]);
      const value = { ...reply!, matches: summary.matches };
      await client.query("UPDATE " + schema + ".attempt SET reply=$4 WHERE (account,save,request)=($1,$2,$3)", [...args, value]);
      phases.effectsMs = performance.now() - checkpoint;
      return { reply: value, replayed: false, phases };
    });
  }

  function read(attempt: ProjectionAttempt) {
    return pool.query<{ match: string; home_goals: number; away_goals: number; events: number; format: MatchDayOutputFormat; packet: number; payload: Buffer }>(
      "SELECT match,home_goals,away_goals,events,format,packet,payload FROM " + schema +
      ".published WHERE (account,save,request)=($1,$2,$3) ORDER BY match", key(attempt));
  }

  function points(attempt: ProjectionAttempt) {
    return pool.query<{ edition: string; club: string; played: number; points: number }>(
      "SELECT edition,club,played,points FROM " + schema + ".standings WHERE (account,save,request)=($1,$2,$3) ORDER BY edition,club", key(attempt));
  }

  function clear(scope: ProjectionScope) {
    return pool.query("DELETE FROM " + schema + ".scope WHERE account=$1 AND save=$2", [scope.account, scope.save]);
  }

  return { open, prepare, stage, stageBlock, publish, read, points, clear };
}
