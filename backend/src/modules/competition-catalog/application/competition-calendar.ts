import type { SaveContext } from "../../save-context/domain/model.js";
import { isDateOnly } from "../domain/validate.js";
import type { CalendarOverride } from "../domain/calendar/constraints.js";
import {
  calendarMatchKey, compareCalendarId, type CalendarAppointment, type CalendarInput, type CalendarMatchRef, type CalendarPlan
} from "../domain/calendar/model.js";
import { planCompetitionCalendar } from "../domain/calendar/planner.js";
import { calendarCanonical as canonical } from "../domain/calendar/revision-delta.js";
import { nextCompetitionAppointment, queryCompetitionCalendar, type CalendarQuery } from "../domain/calendar/views.js";

interface CalendarCommand {
  key: string;
  expectedRevision: number;
}

export interface CalendarPublishCommand extends CalendarCommand { input: CalendarInput }
export interface CalendarRescheduleCommand extends CalendarCommand {
  match: CalendarMatchRef;
  date: string | null;
  reason: string;
}

export interface CalendarChange {
  match: CalendarMatchRef;
  previousDate: string | null;
  proposedDate: string | null;
  reason: string;
  policyVersion: string;
  revision: number;
  affectedMatchKeys: string[];
}

export interface CalendarCommandResult {
  status: "published" | "rejected";
  revision: number;
  plan: CalendarPlan;
  changes: CalendarChange[];
}

interface CalendarReceipt {
  key: string;
  signature: string;
  response: CalendarCommandResult;
}

export interface CalendarPublication {
  revision: number;
  source: CalendarInput;
  overrides: CalendarOverride[];
  plan: CalendarPlan;
  history: CalendarChange[];
  receipts: CalendarReceipt[];
}

/** Publication, revision, history and receipt are replaced together. An exception leaves them intact. */
export interface CalendarPublicationPort {
  read(scope: SaveContext): Promise<CalendarPublication | null>;
  /** Read the query projection without loading history or receipts, when supported. */
  readPlan?(scope: SaveContext): Promise<Pick<CalendarPublication, "revision" | "plan"> | null>;
  readNext?(scope: SaveContext, clubId: string, onOrAfter?: string): Promise<CalendarAppointment | null>;
  /** Command state can omit prior revisions when receipts are stored separately. */
  readForCommand?(scope: SaveContext): Promise<CalendarPublication | null>;
  readReceipt?(scope: SaveContext, key: string, signature: string): Promise<CalendarCommandResult | null>;
  compareAndSwap(scope: SaveContext, expectedRevision: number, next: CalendarPublication): Promise<boolean>;
}

const sameScope = (one: SaveContext, other: SaveContext) => one.accountId === other.accountId && one.saveId === other.saveId;

function ordered<T>(items: readonly T[], getKey: (item: T) => string): T[] {
  return [...items].sort((a, b) => compareCalendarId(getKey(a), getKey(b)) || compareCalendarId(canonical(a), canonical(b)));
}

function normalizeSource(source: CalendarInput): CalendarInput {
  return structuredClone({
    ...source,
    fixtures: ordered(source.fixtures, calendarMatchKey).map(fixture => ({
      ...fixture,
      ...(fixture.dependencies ? { dependencies: ordered(fixture.dependencies, calendarMatchKey) } : {}),
      ...(fixture.candidateDates ? { candidateDates: [...new Set(fixture.candidateDates)].sort(compareCalendarId) } : {})
    })),
    venues: ordered(source.venues, venue => venue.id),
    blocks: ordered(source.blocks ?? [], canonical),
    waitingPhases: ordered(source.waitingPhases ?? [], phase => JSON.stringify([phase.editionId, phase.phaseId]))
      .map(phase => ({ ...phase, predecessorPhaseIds: [...new Set(phase.predecessorPhaseIds)].sort(compareCalendarId) }))
  });
}

function verifyHistory(publication: CalendarPublication, next: CalendarInput) {
  const previous = publication.source;
  if (isDateOnly(next.worldDate) && next.worldDate < previous.worldDate) throw new Error("CALENDAR_WORLD_DATE_REGRESSION");
  const byKey = new Map(next.fixtures.map(fixture => [calendarMatchKey(fixture), fixture]));
  const historicalVenues = new Map(publication.plan.scheduled.filter(row => row.fixture.status === "confirmed")
    .map(row => [calendarMatchKey(row.fixture), row.physicalVenueId]));
  const incomingVenues = new Map(next.venues.map(row => [row.id, row.physicalId]));
  for (const old of previous.fixtures) {
    const key = calendarMatchKey(old);
    const current = byKey.get(key);
    if (!current) throw new Error("CALENDAR_MATCH_REMOVED");
    if (old.homeClubId !== current.homeClubId || old.awayClubId !== current.awayClubId ||
        old.competitionId !== current.competitionId || old.phaseId !== current.phaseId || old.groupId !== current.groupId ||
        old.round !== current.round || old.leg !== current.leg) throw new Error("CALENDAR_MATCH_IDENTITY_CONFLICT");
    if (old.status === "confirmed" && (current.status !== "confirmed" ||
      current.plannedDate !== old.plannedDate || current.effectiveDate !== old.effectiveDate ||
      current.rulesVersion !== old.rulesVersion || canonical(current.result) !== canonical(old.result))) {
      throw new Error("CALENDAR_HISTORY_CONFLICT");
    }
    if (historicalVenues.has(key) && historicalVenues.get(key) !== incomingVenues.get(current.venueId ?? "")) {
      throw new Error("CALENDAR_HISTORY_VENUE_CONFLICT");
    }
  }
}

function changesFor(previous: CalendarPublication | null, plan: CalendarPlan,
  revision: number, reason: string, source: CalendarInput, target?: CalendarMatchRef): CalendarChange[] {
  const oldDates = new Map(previous?.plan.scheduled.map(appointment => [calendarMatchKey(appointment.fixture), appointment.date]));
  const newDates = new Map(plan.scheduled.map(appointment => [calendarMatchKey(appointment.fixture), appointment.date]));
  const changed = ordered(source.fixtures, calendarMatchKey).flatMap<CalendarChange>(fixture => {
    const key = calendarMatchKey(fixture);
    const proposedDate = newDates.get(key) ?? null;
    const previousDate = oldDates.get(key) ?? (previous ? null : fixture.plannedDate);
    if (fixture.status === "confirmed" || proposedDate === previousDate) return [];
    const match = { editionId: fixture.editionId, matchId: fixture.matchId };
    return [{ match, previousDate, proposedDate, reason, revision, policyVersion: plan.policyVersion, affectedMatchKeys: [] }];
  });
  if (target) {
    const key = calendarMatchKey(target);
    const request = changed.find(change => calendarMatchKey(change.match) === key);
    if (request) request.affectedMatchKeys = changed.map(change => calendarMatchKey(change.match)).filter(value => value !== key);
  }
  return changed;
}

function affectedFixtures(previous: CalendarInput, input: CalendarInput): Set<string> | undefined {
  if (previous.policy.version !== input.policy.version ||
      canonical(previous.policy) !== canonical(input.policy) || previous.worldDate !== input.worldDate ||
      previous.catalogVersion !== input.catalogVersion || canonical(previous.venues) !== canonical(input.venues) ||
      canonical(previous.blocks) !== canonical(input.blocks)) return undefined;
  const prior = new Map(previous.fixtures.map(fixture => [calendarMatchKey(fixture), canonical(fixture)]));
  return new Set(input.fixtures.filter(fixture => prior.get(calendarMatchKey(fixture)) !== canonical(fixture)).map(calendarMatchKey));
}

export class CompetitionCalendarApplication {
  constructor(private readonly store: CalendarPublicationPort) {}

  async publish(scope: SaveContext, command: CalendarPublishCommand): Promise<CalendarCommandResult> {
    if (!sameScope(scope, command.input.scope)) throw new Error("CALENDAR_SCOPE_MISMATCH");
    const input = normalizeSource(command.input);
    return this.run(scope, command, canonical(["publish", command.expectedRevision, input]), current => {
      if (current) verifyHistory(current, input);
      const overrides = current?.overrides.filter(override => !input.fixtures.some(fixture =>
        calendarMatchKey(fixture) === calendarMatchKey(override.match) && fixture.status === "confirmed")) ?? [];
      const plan = planCompetitionCalendar(input, current?.plan, {
        overrides, affectedKeys: current ? affectedFixtures(current.source, input) : undefined
      });
      return { input, overrides, plan, authorized: plan.publishable, reason: "sporting-source-refresh" };
    });
  }

  async reschedule(scope: SaveContext, command: CalendarRescheduleCommand): Promise<CalendarCommandResult> {
    if (!command.reason.trim() || (command.date !== null && !isDateOnly(command.date))) throw new Error("CALENDAR_INVALID_RESCHEDULE");
    const match = { editionId: command.match.editionId, matchId: command.match.matchId };
    const { date, reason } = command;
    return this.run(scope, command, canonical(["reschedule", command.expectedRevision, match, date, reason]), current => {
      if (!current) throw new Error("CALENDAR_NOT_PUBLISHED");
      const key = calendarMatchKey(match);
      const fixture = current.source.fixtures.find(item => calendarMatchKey(item) === key);
      if (!fixture) throw new Error("CALENDAR_UNKNOWN_MATCH");
      if (fixture.fixed || fixture.status === "confirmed") throw new Error("CALENDAR_IMMUTABLE_MATCH");
      const overrides = [...current.overrides.filter(override => calendarMatchKey(override.match) !== key), { match, date }];
      const plan = planCompetitionCalendar(current.source, current.plan, { overrides, affectedKeys: new Set([key]) });
      const appointment = plan.scheduled.find(item => calendarMatchKey(item.fixture) === key);
      const authorized = plan.publishable && (date === null
        ? plan.pending.some(item => calendarMatchKey(item.fixture) === key && item.diagnostic.code === "POSTPONED")
        : appointment?.date === date && !appointment.retained);
      return { input: current.source, overrides, plan, authorized, reason, target: match };
    });
  }

  async snapshot(scope: SaveContext) {
    const publication = await this.read(scope);
    return publication ? structuredClone({ revision: publication.revision, plan: publication.plan, history: publication.history })
      : null;
  }

  async query(scope: SaveContext, query: CalendarQuery = {}) {
    const publication = await this.readPlan(scope);
    return publication ? { revision: publication.revision, ...queryCompetitionCalendar(publication.plan, query) } : null;
  }

  async next(scope: SaveContext, clubId: string, onOrAfter?: string) {
    if (!scope.accountId.trim() || !scope.saveId.trim()) throw new Error("CALENDAR_SCOPE_REQUIRED");
    if (onOrAfter !== undefined && !isDateOnly(onOrAfter)) throw new Error("CALENDAR_INVALID_DATE");
    if (this.store.readNext) return this.store.readNext(scope, clubId, onOrAfter);
    const publication = await this.readPlan(scope);
    return publication ? nextCompetitionAppointment(publication.plan, clubId, onOrAfter) : null;
  }

  private async read(scope: SaveContext, forCommand = false) {
    if (!scope.accountId.trim() || !scope.saveId.trim()) throw new Error("CALENDAR_SCOPE_REQUIRED");
    const publication = forCommand && this.store.readForCommand ? await this.store.readForCommand(scope) : await this.store.read(scope);
    if (publication && (!sameScope(scope, publication.source.scope) || !sameScope(scope, publication.plan.scope))) {
      throw new Error("CALENDAR_SCOPE_MISMATCH");
    }
    return publication;
  }

  private async readPlan(scope: SaveContext) {
    if (!this.store.readPlan) return this.read(scope);
    const context = { ...scope };
    if (!context.accountId.trim() || !context.saveId.trim()) throw new Error("CALENDAR_SCOPE_REQUIRED");
    const result = await this.store.readPlan(context);
    if (result && !sameScope(context, result.plan.scope)) throw new Error("CALENDAR_SCOPE_MISMATCH");
    return result;
  }

  private async run(scope: SaveContext, command: CalendarCommand, signature: string, propose: (current: CalendarPublication | null) => {
    input: CalendarInput; overrides: CalendarOverride[]; plan: CalendarPlan; authorized: boolean; reason: string;
    target?: CalendarMatchRef;
  }): Promise<CalendarCommandResult> {
    const request = { ...command };
    if (!request.key.trim() || !Number.isSafeInteger(request.expectedRevision) || request.expectedRevision < 0) {
      throw new Error("CALENDAR_INVALID_COMMAND");
    }
    const receipt = (publication: CalendarPublication | null) => {
      const prior = publication?.receipts.find(item => item.key === request.key);
      if (prior && prior.signature !== signature) throw new Error("CALENDAR_RECEIPT_CONFLICT");
      return prior && structuredClone(prior.response);
    };
    if (!scope.accountId.trim() || !scope.saveId.trim()) throw new Error("CALENDAR_SCOPE_REQUIRED");
    const fromReceipt = () => this.store.readReceipt
      ? this.store.readReceipt(scope, request.key, signature)
      : this.read(scope, true).then(receipt);
    if (this.store.readReceipt) {
      const recorded = await fromReceipt();
      if (recorded) return recorded;
    }
    const current = await this.read(scope, true);
    const repeated = receipt(current);
    if (repeated) return repeated;
    const revision = current?.revision ?? 0;
    if (revision !== request.expectedRevision) {
      const committed = await fromReceipt();
      if (committed) return committed;
      throw new Error("CALENDAR_STALE_REVISION");
    }
    const proposal = propose(current);
    if (!proposal.authorized) return { status: "rejected", revision, plan: proposal.plan, changes: [] };
    const changes = changesFor(current, proposal.plan, revision + 1, proposal.reason, proposal.input, proposal.target);
    const response: CalendarCommandResult = { status: "published", revision: revision + 1, plan: proposal.plan, changes };
    const next = { revision: response.revision, source: proposal.input, overrides: proposal.overrides, plan: proposal.plan,
      history: [...current?.history ?? [], ...changes],
      receipts: [...current?.receipts ?? [], { key: request.key, signature, response }] };
    if (await this.store.compareAndSwap(scope, revision, next)) return structuredClone(response);
    const raced = await fromReceipt();
    if (raced) return raced;
    throw new Error("CALENDAR_STALE_REVISION");
  }
}
