import { createHash, randomUUID } from "node:crypto";
import type { PostgresQueryExecutor } from "../../save-context/infrastructure/postgres/postgres-transaction.js";
import { assertSaveContext, type SaveContext } from "../../save-context/domain/model.js";
import { calendarCanonical } from "../../competition-catalog/domain/calendar/revision-delta.js";
import { validateMatchFixture } from "../../match-simulation/domain/validate-input.js";
import { supportedMatchVersions } from "../../match-simulation/domain/model.js";
import { validateDiscipline, type DisciplineState } from "../../discipline/domain/model.js";
import { readDisciplineRecords } from "../../discipline/infrastructure/discipline-record.js";
import { recoverHealth, validateHealth, type HealthState } from "../domain/model.js";
import { legacyHealth } from "../domain/legacy-health.js";
import { membershipActiveOn, type PlayerConsequenceBatch, type PlayerConsequenceMany, type PlayerConsequenceRead, type PlayerConsequenceSnapshot, type PlayerConsequenceStore } from "../application/player-consequences.js";
import { PostgresWorldStateReader } from "../../world-initialization/infrastructure/postgres/postgres-world-state-reader.js";

export class PlayerConsequenceError extends Error {
  constructor(readonly code: string) { super(code); }
}
const fail = (code: string): never => { throw new PlayerConsequenceError(code); };
const signature = (value: unknown) => createHash("sha256").update(calendarCanonical(value)).digest("hex");
const key = (competitionId: string, editionId: string, occurrenceId: string) => JSON.stringify([competitionId, editionId, occurrenceId]);
type MatchBatch = PlayerConsequenceMany["matches"][number];
type Membership = { occurrence_id: string; person_id: string; club_id: string | null; initial_state: unknown };

function validateMatchBatch(batch: MatchBatch): void {
  validateMatchFixture(batch.fixture);
  if (!supportedMatchVersions(batch.engineVersion, batch.parametersVersion) || batch.engineVersion !== 4 || !batch.attemptId.trim()) fail("player_effects_batch_invalid");
  const people = new Set<string>(), occurrences = new Set<string>();
  for (const change of batch.health) {
    validateHealth(change.state);
    if (people.has(change.state.personId) || change.state.revision !== change.expectedRevision + 1 || change.expectedRevision < 0 ||
        change.state.revision > 2147483647 || change.state.assessedOn !== batch.fixture.date) fail("player_effects_health_invalid");
    people.add(change.state.personId);
  }
  for (const change of batch.discipline) {
    validateDiscipline(change.state);
    if (occurrences.has(change.state.occurrenceId) || change.state.revision !== change.expectedRevision + 1 || change.expectedRevision < 0 ||
        change.state.revision > 2147483647 || change.state.competitionId !== batch.fixture.competitionId || change.state.editionId !== batch.fixture.editionId) fail("player_effects_discipline_invalid");
    occurrences.add(change.state.occurrenceId);
  }
}

/** Existing unit-of-work executor only: never starts or commits an independent transaction. */
export class PostgresPlayerConsequenceStore implements PlayerConsequenceStore {
  constructor(private readonly tx: PostgresQueryExecutor) {}

  async readMany(scope: SaveContext, request: PlayerConsequenceRead): Promise<PlayerConsequenceSnapshot> {
    assertSaveContext(scope);
    const saved = await this.tx.query<{ world_date: string; origin_date: string }>(`SELECT world_date::text,
      COALESCE((SELECT COALESCE(NULLIF(e.payload->>'worldDate',''),e.effective_game_date::text) FROM events e
        WHERE e.account_id=s.account_id AND e.save_id=s.id AND e.event_type IN ('save.initialization-requested','save.initialization-completed')
        ORDER BY e.aggregate_revision,e.event_index LIMIT 1),world_date::text) AS origin_date
      FROM saves s WHERE account_id=$1 AND id=$2 AND lifecycle_state='ready'`, [scope.accountId, scope.saveId]);
    if (!saved.rows[0]) fail("player_effects_save_not_found");
    const identity = await this.tx.query<Membership>(`SELECT occurrence_id,person_id::text,club_id,initial_state FROM save_effective_player_identities
      WHERE account_id=$1 AND save_id=$2 AND (person_id=ANY($3::uuid[]) OR occurrence_id=ANY($4::text[]) OR club_id=ANY($5::text[]))`,
    [scope.accountId, scope.saveId, request.personIds, request.occurrenceIds ?? [], request.clubIds ?? []]);
    const people = [...new Set(identity.rows.map(row => row.person_id))];
    const stored = await this.tx.query<{ state: HealthState }>("SELECT state FROM save_player_health WHERE account_id=$1 AND save_id=$2 AND person_id=ANY($3::uuid[])", [scope.accountId, scope.saveId, people]);
    const health = new Map(stored.rows.map(row => { validateHealth(row.state); return [row.state.personId, row.state] as const; }));
    for (const row of identity.rows) if (!health.has(row.person_id)) {
      const raw = row.initial_state && typeof row.initial_state === "object" && !Array.isArray(row.initial_state) ? row.initial_state as Record<string, unknown> : {};
      if (row.initial_state === null || raw.condicao_fisica === null || raw.lesionado === null) continue;
      health.set(row.person_id, recoverHealth(legacyHealth(row.person_id, row.initial_state, saved.rows[0].origin_date), saved.rows[0].world_date));
    }
    const discipline = await readDisciplineRecords(this.tx, scope, request);
    const known = new Set(discipline.map(state => key(state.competitionId, state.editionId, state.occurrenceId)));
    for (const row of identity.rows) {
      const raw = row.initial_state && typeof row.initial_state === "object" && !Array.isArray(row.initial_state) ? row.initial_state as Record<string, unknown> : {};
      if (raw.suspensions === undefined) continue;
      const suspensions = raw.suspensions;
      if (!Array.isArray(suspensions)) throw new PlayerConsequenceError("player_effects_legacy_discipline_invalid");
      for (const item of suspensions) {
        if (!item || typeof item !== "object") fail("player_effects_legacy_discipline_invalid");
        const suspension = item as Record<string, unknown>;
        if (request.competitionId !== undefined && suspension.competitionId !== request.competitionId ||
            request.editionId !== undefined && suspension.editionId !== request.editionId) continue;
        const state: DisciplineState = { schemaVersion: 1, occurrenceId: row.occurrence_id,
          competitionId: suspension.competitionId as string, editionId: suspension.editionId as string,
          yellowBalance: 0, remainingMatches: suspension.remainingMatches as number,
          effectiveFrom: typeof suspension.effectiveFrom === "string" ? suspension.effectiveFrom : saved.rows[0].origin_date, revision: 0 };
        try { validateDiscipline(state); } catch { throw new PlayerConsequenceError("player_effects_legacy_discipline_invalid"); }
        const identityKey = key(state.competitionId, state.editionId, state.occurrenceId);
        if (!known.has(identityKey)) { known.add(identityKey); discipline.push(state); }
      }
    }
    const clubIds = [...new Set([...request.clubIds ?? [], ...identity.rows.flatMap(row => row.club_id === null ? [] : [row.club_id])])];
    const prepared = clubIds.length ? await new PostgresWorldStateReader(this.tx).getContractMembershipData(scope, clubIds, identity.rows.map(row => row.occurrence_id)) : null;
    const contracts = prepared?.players;
    return { health, discipline, origin: prepared?.origin ?? null,
      memberships: new Map(identity.rows.map(row => {
        const effective = contracts?.get(row.occurrence_id);
        return [row.occurrence_id, { personId: row.person_id, clubId: row.club_id, initialState: row.initial_state,
          contractData: effective?.contractData, contract: effective?.contract ?? null }];
      })) };
  }

  applyBatch(scope: SaveContext, batch: PlayerConsequenceBatch): Promise<{ revision: bigint; replayed: boolean }> {
    const { commandId, idempotencyKey, expectedSaveRevision, ...match } = batch;
    return this.applyMany(scope, { commandId, idempotencyKey, expectedSaveRevision, matches: [match] });
  }

  async applyMany(scope: SaveContext, envelope: PlayerConsequenceMany): Promise<{ revision: bigint; replayed: boolean }> {
    assertSaveContext(scope);
    if (!envelope.idempotencyKey.trim() || envelope.idempotencyKey.length > 200 || envelope.expectedSaveRevision < 0n || !envelope.matches.length) fail("player_effects_envelope_invalid");
    const all = envelope.matches.map(batch => { validateMatchBatch(batch); return { batch, hash: signature(batch) }; });
    const matchKeys = new Set(all.map(({ batch }) => JSON.stringify([batch.fixture.competitionId, batch.fixture.editionId, batch.fixture.matchId])));
    if (matchKeys.size !== all.length) fail("player_effects_duplicate_match");
    const saved = await this.tx.query<{ revision: string }>(`SELECT revision::text FROM saves WHERE account_id=$1 AND id=$2 AND lifecycle_state='ready' FOR UPDATE`, [scope.accountId, scope.saveId]);
    if (!saved.rows[0]) fail("player_effects_save_not_found");
    const payloadHash = signature(all.map(item => ({ competitionId: item.batch.fixture.competitionId, editionId: item.batch.fixture.editionId, matchId: item.batch.fixture.matchId, hash: item.hash })));
    const command = await this.tx.query<{ command_type: string; payload_hash: string; result: { revision: string } }>(
      "SELECT command_type,payload_hash,result FROM command_receipts WHERE account_id=$1 AND save_id=$2 AND idempotency_key=$3",
      [scope.accountId, scope.saveId, envelope.idempotencyKey]);
    if (command.rows[0]) {
      if (command.rows[0].command_type !== "player-consequences.apply" || command.rows[0].payload_hash !== payloadHash) fail("player_effects_idempotency_conflict");
      return { revision: BigInt(command.rows[0].result.revision), replayed: true };
    }
    const previous = await this.tx.query<{ competition_id: string; edition_id: string; match_id: string; payload_hash: string; applied_revision: string }>(`SELECT b.competition_id,b.edition_id,b.match_id,b.payload_hash,b.applied_revision::text
      FROM save_player_effect_batches b JOIN jsonb_to_recordset($3::jsonb) AS wanted(competition_id text,edition_id text,match_id text)
      ON wanted.competition_id=b.competition_id AND wanted.edition_id=b.edition_id AND wanted.match_id=b.match_id WHERE b.account_id=$1 AND b.save_id=$2`,
    [scope.accountId, scope.saveId, JSON.stringify(all.map(({ batch }) => ({ competition_id: batch.fixture.competitionId, edition_id: batch.fixture.editionId, match_id: batch.fixture.matchId })))]);
    const receipts = new Map(previous.rows.map(row => [JSON.stringify([row.competition_id, row.edition_id, row.match_id]), row]));
    const pending = all.filter(({ batch, hash }) => {
      const prior = receipts.get(JSON.stringify([batch.fixture.competitionId, batch.fixture.editionId, batch.fixture.matchId]));
      if (prior && prior.payload_hash !== hash) fail("player_effects_payload_conflict");
      return !prior;
    });
    if (!pending.length) {
      const revision = previous.rows.reduce((latest, row) => BigInt(row.applied_revision) > latest ? BigInt(row.applied_revision) : latest, 0n);
      // Successful retries under another key bind that key without changing the immutable match origin.
      await this.tx.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
        VALUES($1,$2,$3,$4,'player-consequences.apply',1,$5,$6,$7::jsonb)`,
      [envelope.commandId, scope.accountId, scope.saveId, envelope.idempotencyKey, envelope.expectedSaveRevision.toString(), payloadHash,
        JSON.stringify({ revision: revision.toString(), matches: 0, replayed: true, aliasOf: previous.rows.map(row => ({ competitionId: row.competition_id,
          editionId: row.edition_id, matchId: row.match_id, appliedRevision: row.applied_revision })) })]);
      return { revision, replayed: true };
    }
    if (BigInt(saved.rows[0].revision) !== envelope.expectedSaveRevision) fail("player_effects_save_revision_conflict");
    const people = [...new Set(pending.flatMap(({ batch }) => batch.health.map(change => change.state.personId)))];
    const occurrences = [...new Set(pending.flatMap(({ batch }) => batch.discipline.map(change => change.state.occurrenceId)))];
    const existing = await this.readMany(scope, { personIds: people, occurrenceIds: occurrences });
    const personMembers = new Map<string, PlayerConsequenceSnapshot["memberships"] extends ReadonlyMap<string, infer T> ? T[] : never>();
    for (const member of existing.memberships.values()) if (member.clubId !== null) {
      const members = personMembers.get(member.personId) ?? [];
      members.push(member); personMembers.set(member.personId, members);
    }
    const health = new Map(existing.health);
    const discipline = new Map(existing.discipline.map(state => [key(state.competitionId, state.editionId, state.occurrenceId), state]));
    const changedHealth = new Map<string, HealthState>(), changedDiscipline = new Map<string, DisciplineState>();
    let lastDate = "";
    for (const { batch } of pending) {
      if (batch.fixture.date < lastDate) fail("player_effects_batch_order_invalid");
      lastDate = batch.fixture.date;
      const { homeClubId, awayClubId } = batch.fixture;
      for (const change of batch.health) {
        const members = personMembers.get(change.state.personId);
        const relevant = members?.filter(member => member.clubId === homeClubId || member.clubId === awayClubId);
        if (!relevant?.length) fail("player_effects_person_not_in_match");
        if (!relevant!.some(member => membershipActiveOn(member, batch.fixture.date, existing.origin))) fail("player_effects_contract_inactive");
        const before = health.get(change.state.personId);
        if (!before || before.revision !== change.expectedRevision || before.assessedOn > change.state.assessedOn) fail("player_effects_health_revision_conflict");
        health.set(change.state.personId, change.state); changedHealth.set(change.state.personId, change.state);
      }
      for (const change of batch.discipline) {
        const club = existing.memberships.get(change.state.occurrenceId)?.clubId;
        if (club !== homeClubId && club !== awayClubId) fail("player_effects_occurrence_not_in_match");
        if (!membershipActiveOn(existing.memberships.get(change.state.occurrenceId)!, batch.fixture.date, existing.origin)) fail("player_effects_contract_inactive");
        const id = key(change.state.competitionId, change.state.editionId, change.state.occurrenceId);
        const before = discipline.get(id);
        if ((before?.revision ?? 0) !== change.expectedRevision) fail("player_effects_discipline_revision_conflict");
        discipline.set(id, change.state); changedDiscipline.set(id, change.state);
      }
    }
    const revision = envelope.expectedSaveRevision + 1n;
    await this.tx.query(`INSERT INTO command_receipts(command_id,account_id,save_id,idempotency_key,command_type,schema_version,expected_revision,payload_hash,result)
      VALUES($1,$2,$3,$4,'player-consequences.apply',1,$5,$6,$7::jsonb)`,
    [envelope.commandId, scope.accountId, scope.saveId, envelope.idempotencyKey, envelope.expectedSaveRevision.toString(), payloadHash, JSON.stringify({ revision: revision.toString(), matches: pending.length })]);
    await this.tx.query(`INSERT INTO save_player_health(account_id,save_id,person_id,revision,state)
      SELECT $1,$2,(item->>'personId')::uuid,(item->>'revision')::integer,item FROM jsonb_array_elements($3::jsonb) item
      ON CONFLICT(account_id,save_id,person_id) DO UPDATE SET revision=EXCLUDED.revision,state=EXCLUDED.state`,
    [scope.accountId, scope.saveId, JSON.stringify([...changedHealth.values()])]);
    await this.tx.query(`INSERT INTO save_player_discipline(account_id,save_id,occurrence_id,competition_id,edition_id,revision,state)
      SELECT $1,$2,item->>'occurrenceId',item->>'competitionId',item->>'editionId',(item->>'revision')::integer,item
      FROM jsonb_array_elements($3::jsonb) item ON CONFLICT(account_id,save_id,occurrence_id,competition_id,edition_id) DO UPDATE SET revision=EXCLUDED.revision,state=EXCLUDED.state`,
    [scope.accountId, scope.saveId, JSON.stringify([...changedDiscipline.values()])]);
    const rows = pending.map(({ batch, hash }, eventIndex) => ({ competitionId: batch.fixture.competitionId, editionId: batch.fixture.editionId, matchId: batch.fixture.matchId,
      attemptId: batch.attemptId, payloadHash: hash, payload: batch, eventId: randomUUID(), eventIndex, date: batch.fixture.date }));
    await this.tx.query(`INSERT INTO save_player_effect_batches(account_id,save_id,competition_id,edition_id,match_id,attempt_id,command_id,payload_hash,payload,applied_revision)
      SELECT $1,$2,item->>'competitionId',item->>'editionId',item->>'matchId',item->>'attemptId',$3,item->>'payloadHash',item->'payload',$4
      FROM jsonb_array_elements($5::jsonb) item`, [scope.accountId, scope.saveId, envelope.commandId, revision.toString(), JSON.stringify(rows)]);
    const eventRows = rows.map(row => ({ competitionId: row.competitionId, editionId: row.editionId, matchId: row.matchId,
      attemptId: row.attemptId, payloadHash: row.payloadHash, eventId: row.eventId, eventIndex: row.eventIndex, date: row.date }));
    await this.tx.query(`WITH event AS (
      INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,event_index,event_type,schema_version,effective_game_date,payload)
      SELECT (item->>'eventId')::uuid,$1,$2,$3,$3,$4,(item->>'eventIndex')::integer,'player-consequences.applied',1,(item->>'date')::date,
        jsonb_build_object('competitionId',item->>'competitionId','editionId',item->>'editionId','matchId',item->>'matchId','attemptId',item->>'attemptId','payloadHash',item->>'payloadHash')
      FROM jsonb_array_elements($5::jsonb) item RETURNING event_id,account_id,save_id)
      INSERT INTO event_outbox(event_id,account_id,save_id) SELECT event_id,account_id,save_id FROM event`,
    [scope.accountId, scope.saveId, envelope.commandId, revision.toString(), JSON.stringify(eventRows)]);
    await this.tx.query("UPDATE saves SET revision=$3,updated_at=clock_timestamp() WHERE account_id=$1 AND id=$2", [scope.accountId, scope.saveId, revision.toString()]);
    return { revision, replayed: false };
  }
}
