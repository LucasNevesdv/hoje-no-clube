import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Pool } from "pg";
import type { SaveContext } from "../../src/modules/save-context/domain/model.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { PostgresPlayerConsequenceStore } from "../../src/modules/player-health/infrastructure/postgres-player-consequences.js";
import { buildManyPlayerConsequences, type PlayerConsequenceMany, type PlayerConsequenceSnapshot } from "../../src/modules/player-health/application/player-consequences.js";
import { calendarDate, resolveContractDates, type CareerOrigin } from "../../src/modules/tactics/domain/contract-dates.js";
import { fromPreparedRoster } from "../../src/modules/player-health/application/consequence-snapshot.js";
import type { PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import { calendarCanonical } from "../../src/modules/competition-catalog/domain/calendar/revision-delta.js";
import type { HealthState } from "../../src/modules/player-health/domain/model.js";
import type { DisciplineState } from "../../src/modules/discipline/domain/model.js";
import { aggregatePacket } from "./match-simulation-r3-qa-publication-wire.js";
import { decodeMatchTimeline, type CompactMatchTimeline } from "../../src/modules/match-simulation/domain/timeline-codec.js";
import type { WireFact } from "./match-simulation-r3-qa-publication-store.js";
import { readC20StateDigests } from "./task030-c20-digests.js";
import { c20SnapshotClubDigests } from "./task030-c20-profile-digest.js";

export interface C20Case {
  sample: number; targetDate: string; source: SaveContext; finance: SaveContext; target: SaveContext;
  mappingDigest: string;
  seedSample?: number;
  preflight?: {worldDate:string;sourceRevision:string;targetRevision:string;calendarRevision:number;sourceOrigin:CareerOrigin|null;targetOrigin:CareerOrigin|null;clubDigests?:Record<string,string>};
}
export interface C20Profile {
  schemaVersion: 1; port: "55478"; systemId: "7725132425213907052";
  cluster: "futebas_t030qa55478"; catalog: string; cases: C20Case[];
  archivedScopes?: SaveContext[];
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
    assert(item.seedSample===undefined||(Number.isSafeInteger(item.seedSample)&&item.seedSample>=0&&item.seedSample<=100));
    if(item.preflight)for(const origin of [item.preflight.sourceOrigin,item.preflight.targetOrigin]){
      assert(origin&&calendarDate(origin.date)===origin.date&&['initialization_event','creation_receipt','initialization_receipt'].includes(origin.source)&&origin.referenceId);
    }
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
    const scopes = new Map([...this.profile.cases.flatMap(item => [item.source, item.finance, item.target]),...this.profile.archivedScopes??[]].map(scope => [scope.saveId, scope]));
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
    let validationStarted=performance.now(),snapshotNormalizationMs=0;
    const usePrepared=process.env.TASK030_C20_PREPARED_SNAPSHOT==='1';
    let snapshot:PlayerConsequenceSnapshot,source:PlayerConsequenceSnapshot;
    let preparedSnapshotAudit:(()=>void)|undefined;
    if(usePrepared){
      assert(day.roster&&item.preflight?.clubDigests&&item.preflight.targetOrigin);
      assert.equal(day.roster.worldDate,item.preflight.worldDate);
      const normalizationStart=performance.now();source=fromPreparedRoster(day.roster);snapshotNormalizationMs=performance.now()-normalizationStart;
      validationStarted=performance.now();
      // Retain the original canonical snapshot. The fold below uses separate maps
      // and pure domain transitions; the structural QA hash runs after usability.
      const originalPreparedSnapshot=Object.freeze(source),registeredDigests=Object.freeze({...item.preflight.clubDigests});
      preparedSnapshotAudit=()=>{
        const digests=c20SnapshotClubDigests(originalPreparedSnapshot);assert.equal(Object.keys(digests).length,clubs.length);
        for(const club of clubs)assert.equal(digests[club],registeredDigests[club],"Prepared canonical snapshot diverges from registered source/target preflight or was mutated by the fold");
      };
      snapshot={...source,origin:item.preflight.targetOrigin};
    }else{
      snapshot=await reader.readMany(item.target,read);source=await new PostgresPlayerConsequenceStore(sourcePool).readMany(item.source,read);
      validationStarted=performance.now();
    }
    const mapping = [...source.memberships].sort(([a],[b]) => a.localeCompare(b));
    assertCompatibleC20Snapshots(source, snapshot);
    if(item.preflight){assert.deepEqual(source.origin,item.preflight.sourceOrigin);assert.deepEqual(snapshot.origin,item.preflight.targetOrigin);}
    const preflightValidationMs=performance.now()-validationStarted;
    diagnostics.preflightValidationMs=preflightValidationMs;
    diagnostics.origins={source:source.origin,target:snapshot.origin};
    const readMs = performance.now() - started;
    const buildStart = performance.now();
    enterPhase("build");
    const health = new Map(snapshot.health);
    const discipline = new Map(snapshot.discipline.map(state => [JSON.stringify([state.competitionId, state.editionId, state.occurrenceId]), state]));
    const requests = day.fixtures.map(fixture => {
      const fact = facts.get(calendarMatchKey(fixture)); assert(fact);
      const aggregate = fact.format === "aggregate" ? aggregatePacket(Buffer.from(fact.payload)).facts : (() => {
        const timeline = decodeMatchTimeline(JSON.parse(fact.payload.toString("utf8")) as CompactMatchTimeline);
        return { physicalEffects: timeline.physicalEffects, cards: timeline.events.flatMap(event => event.type === "card"
          ? [{ side: event.side, playerId: event.playerId, card: event.card }] : []) };
      })();
      const attempt = attempts.get(calendarMatchKey(fixture)); assert(attempt);
      return { fixture, effects: aggregate.physicalEffects ?? [], cards: aggregate.cards ?? [], played: true, attempt };
    });
    const changes = buildManyPlayerConsequences(snapshot, requests);
    const matches: PlayerConsequenceMany["matches"][number][] = requests.map((request, index) => ({ fixture: request.fixture,
      ...changes[index]!, attemptId: request.attempt.attemptId, engineVersion: 4, parametersVersion: 4 }));
    // Reconstruct the expected final state once, linearly, for the same in-clock reconciliation below.
    for (const change of changes) {
      for (const effect of change.health) health.set(effect.state.personId, effect.state);
      for (const effect of change.discipline) discipline.set(JSON.stringify([effect.state.competitionId, effect.state.editionId, effect.state.occurrenceId]), effect.state);
    }
    const buildMs = performance.now() - buildStart;
    diagnostics.matches=matches.length;diagnostics.healthChanges=matches.reduce((n,m)=>n+m.health.length,0);diagnostics.disciplineChanges=matches.reduce((n,m)=>n+m.discipline.length,0);
    const changedPeople=[...new Set(matches.flatMap(match=>match.health.map(change=>change.state.personId)))];
    const changedDiscipline=[...new Map(matches.flatMap(match=>match.discipline.map(change=>[JSON.stringify([change.state.competitionId,change.state.editionId,change.state.occurrenceId]),
      {competition_id:change.state.competitionId,edition_id:change.state.editionId,occurrence_id:change.state.occurrenceId}] as const))).values()];
    const fingerprint=async(scope:SaveContext,people:readonly string[],disciplineKeys:typeof changedDiscipline,queryPool=targetPool)=>{
      return (await queryPool.query(`WITH changed AS (SELECT * FROM jsonb_to_recordset($4::jsonb) AS x(competition_id text,edition_id text,occurrence_id text))
        SELECT (SELECT jsonb_build_object('count',count(*),'sha256',encode(sha256(convert_to(COALESCE(string_agg(person_id::text||':'||state::text,E'\\n' ORDER BY person_id),''),'UTF8')),'hex'))
          FROM save_player_health WHERE account_id=$1 AND save_id=$2 AND NOT(person_id=ANY($3::uuid[]))) AS health,
        (SELECT jsonb_build_object('count',count(*),'sha256',encode(sha256(convert_to(COALESCE(string_agg(competition_id||':'||edition_id||':'||occurrence_id||':'||state::text,E'\\n' ORDER BY competition_id,edition_id,occurrence_id),''),'UTF8')),'hex'))
          FROM save_player_discipline d WHERE account_id=$1 AND save_id=$2 AND NOT EXISTS(SELECT 1 FROM changed c WHERE (c.competition_id,c.edition_id,c.occurrence_id)=(d.competition_id,d.edition_id,d.occurrence_id))) AS discipline`,
      [scope.accountId,scope.saveId,people,JSON.stringify(disciplineKeys)])).rows[0]!;
    };
    const untouchedBefore=await fingerprint(item.target,changedPeople,changedDiscipline);
    const sourceBefore=await fingerprint(item.source,[],[],sourcePool),financeBefore=await fingerprint(item.finance,[],[]);
    const commandId=randomUUID(),idempotencyKey=`task030-c20-${item.sample}-${item.targetDate}`;
    const signature=(value:unknown)=>createHash('sha256').update(calendarCanonical(value)).digest('hex');
    const batchKey=(value:{competitionId:string;editionId:string;matchId:string})=>JSON.stringify([value.competitionId,value.editionId,value.matchId]);
    const expectedBatches=new Map(matches.map(match=>[batchKey(match.fixture),{match,hash:signature(match)}]));
    const revision = (await targetPool.query<{revision:string}>("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2", [item.target.accountId, item.target.saveId])).rows[0]!.revision;
    if(item.preflight)assert.equal(revision,item.preflight.targetRevision,"Target revision diverges from registered preflight");
    const writeStart = performance.now(); let bodyEnd = writeStart;
    diagnostics.beforeRevision=revision;
    enterPhase("write");
    const result = await new PostgresUnitOfWork(targetPool).execute(async tx => {
      const applied = matches.length ? await new PostgresPlayerConsequenceStore(tx).applyMany(item.target, {
        commandId, idempotencyKey, expectedSaveRevision: BigInt(item.preflight?.targetRevision??revision), matches
      }) : { revision: BigInt(revision), replayed: false };
      bodyEnd = performance.now(); return applied;
    });
    const committed = performance.now();
    committedSuccessfully=true;diagnostics.afterRevision=result.revision.toString();
    diagnostics.writeMs=bodyEnd-writeStart;diagnostics.commitAndCheckoutMs=committed-bodyEnd;
    enterPhase("reread");
    const actualHealth=(await targetPool.query<{state:HealthState}>("SELECT state FROM save_player_health WHERE account_id=$1 AND save_id=$2 AND person_id=ANY($3::uuid[])",[item.target.accountId,item.target.saveId,changedPeople])).rows;
    assert.equal(actualHealth.length,changedPeople.length);for(const row of actualHealth)assert.deepEqual(row.state,health.get(row.state.personId));
    const actualDiscipline=(await targetPool.query<{state:DisciplineState}>(`SELECT d.state FROM save_player_discipline d JOIN jsonb_to_recordset($3::jsonb)
      AS wanted(competition_id text,edition_id text,occurrence_id text) ON (wanted.competition_id,wanted.edition_id,wanted.occurrence_id)=(d.competition_id,d.edition_id,d.occurrence_id)
      WHERE d.account_id=$1 AND d.save_id=$2`,[item.target.accountId,item.target.saveId,JSON.stringify(changedDiscipline)])).rows;
    assert.equal(actualDiscipline.length,changedDiscipline.length);for(const row of actualDiscipline)assert.deepEqual(row.state,discipline.get(JSON.stringify([row.state.competitionId,row.state.editionId,row.state.occurrenceId])));
    const after = (await targetPool.query<{revision:string}>("SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2", [item.target.accountId, item.target.saveId])).rows[0]!;
    assert.equal(after.revision, result.revision.toString());
    const batches=(await targetPool.query(`SELECT competition_id,edition_id,match_id,attempt_id,payload_hash,command_id::text,applied_revision::text
      FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2 AND command_id=$3 ORDER BY competition_id,edition_id,match_id`,[item.target.accountId,item.target.saveId,commandId])).rows;
    assert.equal(batches.length,matches.length);
    for(const row of batches){const expected=expectedBatches.get(JSON.stringify([row.competition_id,row.edition_id,row.match_id]));assert(expected);
      assert.equal(row.attempt_id,expected.match.attemptId);assert.equal(row.payload_hash,expected.hash);assert.equal(row.command_id,commandId);assert.equal(row.applied_revision,after.revision);}
    const events=(await targetPool.query(`SELECT e.event_id::text,e.command_id::text,e.correlation_id::text,e.aggregate_revision::text,e.event_index,e.schema_version,
      e.effective_game_date::text,e.payload,o.event_id::text AS outbox_id FROM events e LEFT JOIN event_outbox o USING(event_id,account_id,save_id)
      WHERE e.account_id=$1 AND e.save_id=$2 AND e.command_id=$3 AND e.event_type='player-consequences.applied' ORDER BY e.event_index`,[item.target.accountId,item.target.saveId,commandId])).rows;
    assert.equal(events.length,matches.length);
    for(const [index,row] of events.entries()){const expected=expectedBatches.get(batchKey(row.payload));assert(expected);assert.equal(row.event_index,index);assert.equal(row.schema_version,1);
      assert.equal(row.payload.attemptId,expected.match.attemptId);assert.equal(row.payload.payloadHash,expected.hash);assert.equal(row.effective_game_date,expected.match.fixture.date);
      assert.equal(row.command_id,commandId);assert.equal(row.correlation_id,commandId);assert.equal(row.aggregate_revision,after.revision);assert.equal(row.outbox_id,row.event_id);}
    const receipts=(await targetPool.query(`SELECT command_id::text,command_type,payload_hash,expected_revision::text,result FROM command_receipts
      WHERE account_id=$1 AND save_id=$2 AND idempotency_key=$3`,[item.target.accountId,item.target.saveId,idempotencyKey])).rows;
    assert.equal(receipts.length,1);assert.equal(receipts[0]!.command_id,commandId);assert.equal(receipts[0]!.command_type,'player-consequences.apply');
    assert.equal(receipts[0]!.expected_revision,revision);assert.equal(receipts[0]!.payload_hash,signature(matches.map(match=>({competitionId:match.fixture.competitionId,editionId:match.fixture.editionId,matchId:match.fixture.matchId,hash:signature(match)}))));
    assert.deepEqual(receipts[0]!.result,{revision:after.revision,matches:matches.length});
    enterPhase("complete");
    const metrics={ projection: "separate QA target, not official TASK-032 atomicity", snapshotMode:usePrepared?'canonical fromPreparedRoster + registered preflight/revision witness':'readMany source and target',scopes: { source: item.source, finance: item.finance, target: item.target },
      mappingDigest: c20Digest(mapping), preflightMappingDigest: item.mappingDigest, readMs, buildMs, snapshotNormalizationMs,sql,perQuery,phaseWallMs,
      origins: {source: source.origin, target: snapshot.origin},
      queryCount: Object.values(sql).reduce((n,m)=>n+m.queries,0), commitMs: sql.commit?.elapsedMs ?? 0,
      instrumentationMs: Object.values(sql).reduce((n,m)=>n+m.instrumentationMs,0), preflightValidationMs,
      writeMs: bodyEnd - writeStart, commitAndCheckoutMs: committed - bodyEnd, rereadMs: performance.now() - committed,
      totalMs: performance.now() - started, matches: matches.length, healthChanges: matches.reduce((n,m) => n+m.health.length,0),
      disciplineChanges: matches.reduce((n,m) => n+m.discipline.length,0), beforeRevision: revision, afterRevision: after.revision,
      essentialProof:{health:actualHealth.length,discipline:actualDiscipline.length,batches:batches.length,events:events.length,outbox:events.length,receipts:receipts.length},auditPending:true };
    return {metrics,audit:async()=>{
      const auditStart=performance.now();enterPhase('audit');
      try {
      const preparedHashStart=performance.now();preparedSnapshotAudit?.();const preparedSnapshotHashMs=performance.now()-preparedHashStart;
      const untouchedAfter=await fingerprint(item.target,changedPeople,changedDiscipline);assert.deepEqual(untouchedAfter,untouchedBefore);
      assert.deepEqual(await fingerprint(item.source,[],[],sourcePool),sourceBefore);assert.deepEqual(await fingerprint(item.finance,[],[]),financeBefore);
      const full=(await targetPool.query(`SELECT competition_id,edition_id,match_id,payload FROM save_player_effect_batches WHERE account_id=$1 AND save_id=$2 AND command_id=$3`,[item.target.accountId,item.target.saveId,commandId])).rows;
      assert.equal(full.length,matches.length);for(const row of full){const expected=expectedBatches.get(JSON.stringify([row.competition_id,row.edition_id,row.match_id]));assert(expected);assert.deepEqual(row.payload,expected.match);}
      const stateDigests=await readC20StateDigests(targetPool,item.target);
      return {status:'passed',auditMs:performance.now()-auditStart,preparedSnapshotHashMs,stateDigests,fullBatches:full.length,untouchedBefore,untouchedAfter,sourcePreserved:true,financeEffectsPreserved:true,
        origins:{source:source.origin,target:snapshot.origin},sql:sql.audit,perQuery:perQuery.filter(query=>query.phase==='audit')};
      }catch(error){return {status:'failed',auditMs:performance.now()-auditStart,sql:sql.audit,perQuery:perQuery.filter(query=>query.phase==='audit'),error:error instanceof Error?{name:error.name,message:error.message}:String(error)};}
    }};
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
