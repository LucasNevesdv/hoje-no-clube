import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Pool } from "pg";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { PostgresPlayerConsequenceStore } from "../../src/modules/player-health/infrastructure/postgres-player-consequences.js";
import { buildPlayerConsequences, type PlayerConsequenceMany, type PlayerConsequenceSnapshot } from "../../src/modules/player-health/application/player-consequences.js";
import { resolveContractDates } from "../../src/modules/tactics/domain/contract-dates.js";
import type { PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { aggregatePacket } from "./match-simulation-r3-qa-publication-wire.js";
import { decodeMatchTimeline, type CompactMatchTimeline } from "../../src/modules/match-simulation/domain/timeline-codec.js";
import type { WireFact } from "./match-simulation-r3-qa-publication-store.js";

export interface C20Case {
  sample: number; targetDate: string; source: SaveContext; finance: SaveContext; target: SaveContext;
  mappingDigest: string;
}
export interface C20Profile {
  schemaVersion: 1; port: "55478"; systemId: "7725132425213907052";
  cluster: "futebas_t030qa55478"; catalog: string; cases: C20Case[];
}
export const c20Digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function assertC20PrivatePath(path:string) {
  assert(path.endsWith(".private.json"));
  assert(resolve(path).replaceAll("\\","/").toLowerCase().startsWith("c:/w/t030-runs/"),"C20 private context must stay outside Git");
}
export function assertCompatibleC20Snapshots(source: PlayerConsequenceSnapshot, target: PlayerConsequenceSnapshot) {
  assert(source.origin && target.origin);
  assert(source.origin.referenceId && target.origin.referenceId);
  assert.equal(target.origin.date, source.origin.date); assert.equal(target.origin.source, source.origin.source);
  assert.deepEqual(target.health, source.health); assert.deepEqual(target.discipline, source.discipline);
  assert.deepEqual(target.memberships, source.memberships);
  for (const [occurrence, member] of source.memberships) {
    const other = target.memberships.get(occurrence)!;
    const a=resolveContractDates(member.contractData, member.contract, source.origin);
    const b=resolveContractDates(other.contractData, other.contract, target.origin);
    assert.equal(b.startsOn,a.startsOn); assert.equal(b.endsOn,a.endsOn);
    assert.equal(b.dateSource,a.dateSource); assert.equal(b.startsOnSource,a.startsOnSource); assert.equal(b.endsOnSource,a.endsOnSource);
    assert.equal(b.origin?.date,a.origin?.date); assert.equal(b.origin?.source,a.origin?.source);
    if(a.origin)assert.equal(a.origin.referenceId,source.origin.referenceId);
    if(b.origin)assert.equal(b.origin.referenceId,target.origin.referenceId);
  }
}
export function readC20Profile(path: string): C20Profile {
  assertC20PrivatePath(path);
  const profile = JSON.parse(readFileSync(path, "utf8")) as C20Profile;
  assert.equal(profile.schemaVersion, 1); assert.equal(profile.port, "55478");
  assert.equal(profile.systemId, "7725132425213907052"); assert.equal(profile.cluster, "futebas_t030qa55478");
  assert.equal(profile.catalog, "d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987");
  assert(profile.cases.length > 0);
  for (const item of profile.cases) {
    assert.equal(new Set([item.source.saveId, item.finance.saveId, item.target.saveId]).size, 3);
    assert(Number.isInteger(item.sample)); assert.match(item.mappingDigest, /^[a-f0-9]{64}$/);
  }
  return profile;
}

/** Explicit QA projection into a different real career. This is not TASK-032 publication. */
export class Task030C20Effects {
  constructor(readonly pool: Pool, readonly profile: C20Profile, readonly sourcePool?: Pool, readonly identityPool?: Pool) {}
  select(sample: number, targetDate: string) {
    const matches = this.profile.cases.filter(item => item.sample === sample && item.targetDate === targetDate);
    assert.equal(matches.length, 1, "C20 requires an exact preregistered sample/date scope"); return matches[0]!;
  }
  async verifyIdentity() {
    assert(this.identityPool, "C20 identity requires a separate admin connection, not role elevation");
    const row = (await this.identityPool.query("SELECT (SELECT system_identifier::text FROM pg_control_system()) AS id, inet_server_port()::text AS port,current_setting('cluster_name') AS cluster,current_setting('data_directory') AS directory")).rows[0];
    assert.deepEqual(row, { id: this.profile.systemId, port: this.profile.port, cluster: this.profile.cluster, directory: "C:/w/t030-runs/pg55478/data" });
    const scopes = new Map(this.profile.cases.flatMap(item => [item.source, item.finance, item.target]).map(scope => [scope.saveId, scope]));
    const rows = (await this.pool.query("SELECT account_id::text,id::text,catalog_version_sha256 AS catalog FROM saves ORDER BY id")).rows;
    assert.equal(rows.length, scopes.size);
    for (const row of rows) { const expected = scopes.get(row.id); assert(expected); assert.equal(row.account_id, expected.accountId); assert.equal(row.catalog, this.profile.catalog); }
    const owners = new Set([...scopes.values()].map(scope => scope.accountId));
    const accounts = (await this.pool.query("SELECT id::text FROM accounts")).rows;
    assert.equal(accounts.length, owners.size); for (const row of accounts) assert(owners.has(row.id));
  }
  async apply(item: C20Case, day: PreparedMatchDay, facts: ReadonlyMap<string, WireFact>, attempts: ReadonlyMap<string, {attemptId: string}>) {
    assert.deepEqual(day.scope, item.source);
    assert(this.sourcePool, "C20 source must use its readonly connection");
    const started = performance.now();
    let phase = "read";
    let phaseStarted=started, committedSuccessfully=false;
    const phaseWallMs:Record<string,number>={};
    const enterPhase=(next:string)=>{const now=performance.now();phaseWallMs[phase]=(phaseWallMs[phase]??0)+now-phaseStarted;phase=next;phaseStarted=now;};
    const diagnostics:Record<string,unknown>={};
    const perQuery:Record<string,unknown>[]=[];
    const sql: Record<string, { queries: number; rows: number; requestBytes: number; responseBytes: number; elapsedMs: number; instrumentationMs: number }> = {};
    const measured = <T extends object>(executor: T): T => new Proxy(executor, { get(target, property) {
      const value: unknown = Reflect.get(target, property);
      if (property === "connect" && typeof value === "function") return async (...args: unknown[]) => measured(await Reflect.apply(value, target, args) as object);
      if ((property === "query" || property === "queryPrepared") && typeof value === "function") return async (...args: unknown[]) => {
        const selected = typeof args[0] === "string" && args[0].trim() === "COMMIT" ? "commit" : phase;
        const metric = sql[selected] ??= { queries: 0, rows: 0, requestBytes: 0, responseBytes: 0, elapsedMs: 0, instrumentationMs: 0 };
        const queryRecord:Record<string,unknown>={phase:selected,statement:String(args[property==="queryPrepared"?1:0]).replace(/\s+/g," ").trim().slice(0,180),status:"pending"};
        perQuery.push(queryRecord);
        let overheadBegin = performance.now();
        const requestBytes=Buffer.byteLength(JSON.stringify(args));
        metric.queries++; metric.requestBytes += requestBytes; queryRecord.requestBytes=requestBytes;
        metric.instrumentationMs += performance.now()-overheadBegin;
        const begin = performance.now();
        try {
          const result = await Reflect.apply(value, target, args) as { rows?: unknown[] };
          const elapsedMs=performance.now()-begin;metric.elapsedMs += elapsedMs;queryRecord.elapsedMs=elapsedMs;
          overheadBegin=performance.now(); metric.rows += result.rows?.length ?? 0;
          const responseBytes=Buffer.byteLength(JSON.stringify(result.rows ?? []));metric.responseBytes +=responseBytes;
          const instrumentationMs=performance.now()-overheadBegin;metric.instrumentationMs +=instrumentationMs;
          Object.assign(queryRecord,{status:"passed",rows:result.rows?.length??0,responseBytes,instrumentationMs});return result;
        } catch(error) {const elapsedMs=performance.now()-begin;metric.elapsedMs+=elapsedMs;Object.assign(queryRecord,{status:"failed",elapsedMs,error:error instanceof Error?error.message:String(error)});throw error;}
      };
      return typeof value === "function" ? value.bind(target) : value;
    } });
    try {
    const targetPool = measured(this.pool), sourcePool = measured(this.sourcePool);
    const clubs = [...new Set(day.fixtures.flatMap(fixture => [fixture.homeClubId, fixture.awayClubId]))];
    const read = { personIds: [], clubIds: clubs };
    const reader = new PostgresPlayerConsequenceStore(targetPool);
    const snapshot = await reader.readMany(item.target, read);
    const source = await new PostgresPlayerConsequenceStore(sourcePool).readMany(item.source, read);
    const validationStarted=performance.now();
    const mapping = [...source.memberships].sort(([a],[b]) => a.localeCompare(b));
    assertCompatibleC20Snapshots(source, snapshot);
    const preflightValidationMs=performance.now()-validationStarted;
    diagnostics.preflightValidationMs=preflightValidationMs;
    diagnostics.origins={source:source.origin,target:snapshot.origin};
    const readMs = performance.now() - started;
    const buildStart = performance.now();
    enterPhase("build");
    const health = new Map(snapshot.health);
    const discipline = new Map(snapshot.discipline.map(state => [JSON.stringify([state.competitionId, state.editionId, state.occurrenceId]), state]));
    const matches: PlayerConsequenceMany["matches"][number][] = [];
    for (const fixture of day.fixtures) {
      const fact = facts.get(calendarMatchKey(fixture)); assert(fact);
      const aggregate = fact.format === "aggregate" ? aggregatePacket(Buffer.from(fact.payload)).facts : (() => {
        const timeline = decodeMatchTimeline(JSON.parse(fact.payload.toString("utf8")) as CompactMatchTimeline);
        return { physicalEffects: timeline.physicalEffects, cards: timeline.events.flatMap(event => event.type === "card"
          ? [{ side: event.side, playerId: event.playerId, card: event.card }] : []) };
      })();
      const changes = buildPlayerConsequences({ ...snapshot, health, discipline: [...discipline.values()] }, fixture, aggregate.physicalEffects ?? [], aggregate.cards ?? [], true);
      for (const change of changes.health) health.set(change.state.personId, change.state);
      for (const change of changes.discipline) discipline.set(JSON.stringify([change.state.competitionId, change.state.editionId, change.state.occurrenceId]), change.state);
      const attempt = attempts.get(calendarMatchKey(fixture)); assert(attempt);
      matches.push({ fixture, ...changes, attemptId: attempt.attemptId, engineVersion: 4, parametersVersion: 4 });
    }
    const buildMs = performance.now() - buildStart;
    diagnostics.matches=matches.length;diagnostics.healthChanges=matches.reduce((n,m)=>n+m.health.length,0);diagnostics.disciplineChanges=matches.reduce((n,m)=>n+m.discipline.length,0);
    const revision = (await targetPool.query<{revision:string}>("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2", [item.target.accountId, item.target.saveId])).rows[0]!.revision;
    const writeStart = performance.now(); let bodyEnd = writeStart;
    diagnostics.beforeRevision=revision;
    enterPhase("write");
    const result = await new PostgresUnitOfWork(targetPool).execute(async tx => {
      const applied = matches.length ? await new PostgresPlayerConsequenceStore(tx).applyMany(item.target, {
        commandId: randomUUID(), idempotencyKey: `task030-c20-${item.sample}-${item.targetDate}`, expectedSaveRevision: BigInt(revision), matches
      }) : { revision: BigInt(revision), replayed: false };
      bodyEnd = performance.now(); return applied;
    });
    const committed = performance.now();
    committedSuccessfully=true;diagnostics.afterRevision=result.revision.toString();
    diagnostics.writeMs=bodyEnd-writeStart;diagnostics.commitAndCheckoutMs=committed-bodyEnd;
    enterPhase("reread");
    const reread = await reader.readMany(item.target, read);
    for (const [id, expected] of health) assert.deepEqual(reread.health.get(id), expected);
    assert.deepEqual(new Map(reread.discipline.map(state => [JSON.stringify([state.competitionId, state.editionId, state.occurrenceId]), state])), discipline);
    const after = (await targetPool.query<{revision:string}>("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2", [item.target.accountId, item.target.saveId])).rows[0]!;
    assert.equal(after.revision, result.revision.toString());
    enterPhase("complete");
    return { projection: "separate QA target, not official TASK-032 atomicity", scopes: { source: item.source, finance: item.finance, target: item.target },
      mappingDigest: c20Digest(mapping), preflightMappingDigest: item.mappingDigest, readMs, buildMs, sql,perQuery,phaseWallMs,
      origins: {source: source.origin, target: snapshot.origin},
      queryCount: Object.values(sql).reduce((n,m)=>n+m.queries,0), commitMs: sql.commit?.elapsedMs ?? 0,
      instrumentationMs: Object.values(sql).reduce((n,m)=>n+m.instrumentationMs,0), preflightValidationMs,
      writeMs: bodyEnd - writeStart, commitAndCheckoutMs: committed - bodyEnd, rereadMs: performance.now() - committed,
      totalMs: performance.now() - started, matches: matches.length, healthChanges: matches.reduce((n,m) => n+m.health.length,0),
      disciplineChanges: matches.reduce((n,m) => n+m.discipline.length,0), beforeRevision: revision, afterRevision: after.revision };
    } catch(error) {
      enterPhase("failed");
      const diagnostic={status:"failed",phase:Object.keys(phaseWallMs).at(-1),committed:committedSuccessfully,
        scopes:{source:item.source,finance:item.finance,target:item.target},sample:item.sample,targetDate:item.targetDate,
        totalMs:performance.now()-started,sql,perQuery,phaseWallMs,...diagnostics,
        queryCount:Object.values(sql).reduce((n,m)=>n+m.queries,0),commitMs:sql.commit?.elapsedMs??0,
        measurementOverheadMs:Object.values(sql).reduce((n,m)=>n+m.instrumentationMs,0),
        error:error instanceof Error?{name:error.name,message:error.message}:String(error)};
      process.send?.({type:"c20-effects-failure",diagnostic});
      throw error;
    }
  }
}
