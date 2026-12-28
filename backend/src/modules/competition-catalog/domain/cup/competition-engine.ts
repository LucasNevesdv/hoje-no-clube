import type {
  CompetitionEdition, CompetitionPhase, PhaseAdvancement, PhaseTransition
} from "../model.js";
import { validatePhaseGraphs } from "../validate.js";
import { LeagueEngine, sameLeagueResult, type LeagueClosure, type LeagueConfig, type LeagueResult } from "../league/league-engine.js";
import {
  CupEngine, sameCupMatchResult, type CupEngineConfig, type CupEvent, type CupMatch, type CupMatchResult,
  type CupFixtureSchedule, type CupPublishedFixtureSchedule
} from "./cup-engine.js";
import type { CupScope, CupDrawSource, CupBracketDraw } from "./bracket.js";
import type { CupParticipantResolution } from "./participants.js";

interface PhaseRunBase {
  phase: CompetitionPhase;
  entrants: string[];
  status: "running" | "completed";
  minimumDate: string | null;
  effectiveDate: string | null;
}
interface LeaguePhaseRun extends PhaseRunBase {
  kind: "round_robin";
  engine: LeagueEngine;
  results: LeagueResult[];
  closures: LeagueClosure[];
}
interface CupPhaseRun extends PhaseRunBase {
  kind: "knockout";
  engine: CupEngine;
  results: CupMatchResult[];
  draw: CupBracketDraw;
  fixtureSchedule: CupPublishedFixtureSchedule[];
}
type PhaseRun = LeaguePhaseRun | CupPhaseRun;

export interface CupCompetitionEngineConfig {
  scope: CupScope;
  edition: CompetitionEdition;
  participants: CupParticipantResolution;
  knownClubIds: ReadonlySet<string>;
  seed: string;
  drawSources?: Readonly<Record<string, CupDrawSource>>;
  publishedDraws?: Readonly<Record<string, CupBracketDraw>>;
  returnLegHomePolicies?: Readonly<Record<string, "reverse">>;
  fixtureSchedule?: CupFixtureSchedule;
  awayGoalsAfterExtraTime?: Readonly<Record<string, boolean>>;
  /** Required when multiple terminal knockout phases exist; never inferred from their names/order. */
  titlePhaseId?: string;
}

export type CupCompetitionEvent =
  | { id: string; type: "competition.phase-opened"; phaseId: string; entrants: string[]; minimumDate: string | null }
  | { id: string; type: "competition.phase-completed"; phaseId: string; effectiveDate: string | null }
  | { id: string; type: "competition.phase-advanced"; fromPhaseId: string; toPhaseId: string; entrants: string[] }
  | { id: string; type: "cup.edition-completed"; accountId: string; saveId: string; competitionId: string;
      editionId: string; rulesVersion: string; phaseId: string; effectiveDate: string | null;
      championClubId: string; finalTieId: string };

type CompositionEvent = CupEvent | CupCompetitionEvent | LeagueClosure;
interface TransitionEvidence {
  tables?: LeagueClosure["tables"];
  finishers?: { winnerClubIds: string[]; finalistClubIds: string[]; semifinalistClubIds: string[] };
  effectiveDate: string | null;
}

const compare = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
const latestDate = (dates: readonly string[]) => [...dates].sort(compare).at(-1);
const equal = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
function requireId(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.trim()) throw new Error("CUP_ID_REQUIRED");
}
function routeError(issues: readonly { code: string }[]): never {
  throw new Error(`CUP_INVALID_PHASE_GRAPH:${issues.map(issue => issue.code).sort().join(",")}`);
}
function playingGroups(phase: CompetitionPhase) {
  const parents = new Set(phase.groups.map(group => group.parentGroupId));
  return phase.groups.filter(group => !parents.has(group.id) || Boolean(group.participantClubIds?.length));
}

/** Coordinates round-robin and knockout phases as a graph while keeping LeagueEngine domain rules. */
export class CupCompetitionEngine {
  private readonly scope: CupScope;
  private readonly edition: CompetitionEdition;
  private readonly knownClubIds: ReadonlySet<string>;
  private readonly config: CupCompetitionEngineConfig;
  private readonly phases = new Map<string, PhaseRun>();
  private readonly incoming = new Map<string, Map<string, string[]>>();
  private readonly phaseTransitions = new Map<string, PhaseTransition[]>();
  private readonly predecessorIds = new Map<string, string[]>();
  private readonly orchestrationEvents: CupCompetitionEvent[] = [];
  private readonly graphOrder: string[];
  private readonly titlePhaseId?: string;
  private titleEmitted = false;

  constructor(config: CupCompetitionEngineConfig) {
    const knownClubIds = new Set(config.knownClubIds);
    this.config = { ...config, scope: { ...config.scope }, edition: structuredClone(config.edition),
      participants: structuredClone(config.participants), knownClubIds,
      ...(config.drawSources ? { drawSources: { ...config.drawSources } } : {}),
      ...(config.publishedDraws ? { publishedDraws: structuredClone(config.publishedDraws) } : {}),
      ...(config.returnLegHomePolicies ? { returnLegHomePolicies: { ...config.returnLegHomePolicies } } : {}),
      ...(config.awayGoalsAfterExtraTime ? { awayGoalsAfterExtraTime: { ...config.awayGoalsAfterExtraTime } } : {}) };
    this.scope = { ...this.config.scope };
    this.edition = this.config.edition;
    this.knownClubIds = this.config.knownClubIds;
    for (const id of [this.scope.accountId, this.scope.saveId, this.scope.competitionId,
      this.scope.editionId, this.scope.rulesVersion, this.edition.id]) requireId(id);
    if (this.scope.editionId !== this.edition.id || this.scope.competitionId !== this.edition.competitionId) {
      throw new Error("CUP_EDITION_SCOPE_MISMATCH");
    }
    if (this.config.participants.status === "pending") {
      throw new Error(`CUP_PARTICIPANTS_PENDING:${this.config.participants.reasonCodes.join(",")}`);
    }
    if (this.config.participants.entrantClubIds.length < 2 ||
        new Set(this.config.participants.entrantClubIds).size !== this.config.participants.entrantClubIds.length ||
        this.config.participants.entrantClubIds.some(clubId => !this.knownClubIds.has(clubId))) {
      throw new Error("CUP_INVALID_PARTICIPANTS");
    }
    const issues = validatePhaseGraphs({ phases: this.edition.phases, transitions: this.edition.transitions }, this.edition.id);
    if (issues.length) routeError(issues);
    if (new Set(this.edition.phases.map(phase => phase.id)).size !== this.edition.phases.length ||
        !this.edition.phases.length) throw new Error("CUP_INVALID_PHASES");
    for (const phase of this.edition.phases) this.phaseTransitions.set(phase.id, []);
    const edgeKeys = new Set<string>();
    for (const transition of this.edition.transitions) {
      const edgeKey = JSON.stringify([transition.fromPhaseId, transition.toPhaseId]);
      if (edgeKeys.has(edgeKey)) throw new Error("CUP_DUPLICATE_PHASE_EDGE_UNSUPPORTED");
      edgeKeys.add(edgeKey);
      this.phaseTransitions.get(transition.fromPhaseId)!.push(transition);
      const predecessors = this.predecessorIds.get(transition.toPhaseId) ?? [];
      predecessors.push(transition.fromPhaseId);
      this.predecessorIds.set(transition.toPhaseId, predecessors);
    }
    const terminalCupPhaseIds = this.edition.phases.filter(phase =>
      phase.format === "knockout" && !(this.phaseTransitions.get(phase.id)?.length)).map(phase => phase.id);
    if (this.config.titlePhaseId) {
      if (!terminalCupPhaseIds.includes(this.config.titlePhaseId)) throw new Error("CUP_TITLE_PHASE_INVALID");
      this.titlePhaseId = this.config.titlePhaseId;
    } else if (terminalCupPhaseIds.length > 1) {
      throw new Error("CUP_TITLE_PHASE_AMBIGUOUS");
    } else {
      this.titlePhaseId = terminalCupPhaseIds[0];
    }
    this.graphOrder = this.topologicalOrder();
    const roots = this.graphOrder.filter(id => !this.predecessorIds.has(id));
    if (roots.length !== 1) throw new Error("CUP_ROOT_PHASE_AMBIGUOUS");
    const root = this.edition.phases.find(phase => phase.id === roots[0])!;
    this.phases.set(root.id, this.createRun(root, [...this.config.participants.entrantClubIds], undefined, null));
    this.orchestrationEvents.push({ id: this.compositionEventId("phase-opened", root.id),
      type: "competition.phase-opened", phaseId: root.id, entrants: [...this.config.participants.entrantClubIds], minimumDate: null });
  }

  private topologicalOrder(): string[] {
    const remaining = new Map(this.edition.phases.map(phase => [phase.id,
      (this.predecessorIds.get(phase.id) ?? []).length]));
    const ready = [...remaining].filter(([, count]) => count === 0).map(([id]) => id).sort(compare);
    const ordered: string[] = [];
    while (ready.length) {
      const id = ready.shift()!;
      ordered.push(id);
      for (const transition of this.phaseTransitions.get(id) ?? []) {
        const next = remaining.get(transition.toPhaseId)! - 1;
        remaining.set(transition.toPhaseId, next);
        if (next === 0) { ready.push(transition.toPhaseId); ready.sort(compare); }
      }
    }
    if (ordered.length !== this.edition.phases.length) throw new Error("CUP_PHASE_GRAPH_CYCLE");
    return ordered;
  }

  private createRun(phase: CompetitionPhase, entrants: string[], savedDraw?: CupBracketDraw,
    minimumDate: string | null = null, savedFixtureSchedule?: readonly CupPublishedFixtureSchedule[]): PhaseRun {
    if (phase.format === "round_robin") {
      const groups = structuredClone(phase.groups);
      const playing = playingGroups(phase);
      if (!playing.length) throw new Error("CUP_GROUPS_REQUIRED");
      if (playing.length === 1) {
        const target = groups.find(group => group.id === playing[0]!.id)!;
        target.participantClubIds = [...entrants];
      } else {
        const members = playing.flatMap(group => group.participantClubIds ?? []);
        if (new Set(members).size !== members.length || !equal([...members].sort(compare), [...entrants].sort(compare))) {
          throw new Error("CUP_GROUP_ALLOCATION_PENDING");
        }
      }
      const playablePhase = { ...structuredClone(phase), groups };
      const engine = new LeagueEngine({ accountId: this.scope.accountId, saveId: this.scope.saveId,
        editionId: this.scope.editionId, rulesVersion: this.scope.rulesVersion, phases: [playablePhase],
        transitions: [], knownClubs: this.knownClubIds, titleGroup: null } satisfies LeagueConfig);
      if (minimumDate && playingGroups(playablePhase).some(group => engine.listFixtures(phase.id, group.id)
        .some(fixture => fixture.date && fixture.date < minimumDate))) {
        throw new Error("CUP_SCHEDULE_BEFORE_PHASE_MINIMUM_DATE");
      }
      return { kind: "round_robin", phase: playablePhase, entrants, status: "running", minimumDate,
        effectiveDate: null, engine,
        results: [], closures: [] };
    }
    if (phase.format !== "knockout" || !phase.knockout) throw new Error("CUP_PHASE_FORMAT_UNSUPPORTED");
    const engineConfig: CupEngineConfig = { scope: this.scope, phase, entrantClubIds: entrants,
      knownClubIds: this.knownClubIds, seed: `${this.config.seed}:${phase.id}`,
      drawSource: this.config.drawSources?.[phase.id], publishedDraw: savedDraw ?? this.config.publishedDraws?.[phase.id],
      returnLegHomePolicy: this.config.returnLegHomePolicies?.[phase.id], fixtureSchedule: this.config.fixtureSchedule,
      awayGoalsAfterExtraTime: this.config.awayGoalsAfterExtraTime?.[phase.id], emitEditionCompletion: false,
      minimumResultDate: minimumDate,
      ...(savedFixtureSchedule ? { publishedFixtureSchedule: savedFixtureSchedule } : {}) };
    const engine = new CupEngine(engineConfig);
    const draw = engine.bracketDraws()[0]!;
    return { kind: "knockout", phase: structuredClone(phase), entrants, status: "running", minimumDate,
      effectiveDate: null, engine, results: [], draw, fixtureSchedule: this.fixtureSchedules(engine.matches()) };
  }

  status(phaseId: string): "waiting" | "running" | "completed" {
    return this.phases.get(phaseId)?.status ?? "waiting";
  }
  activePhaseIds(): string[] { return this.graphOrder.filter(id => this.status(id) === "running"); }
  leagueMatches(phaseId: string, groupId: string) {
    const run = this.phases.get(phaseId);
    if (!run || run.kind !== "round_robin") throw new Error("CUP_PHASE_NOT_ROUND_ROBIN");
    return run.engine.matches(phaseId, groupId);
  }
  leagueStandings(phaseId: string, groupId: string) {
    const run = this.phases.get(phaseId);
    if (!run || run.kind !== "round_robin") throw new Error("CUP_PHASE_NOT_ROUND_ROBIN");
    return run.engine.standings(phaseId, groupId);
  }
  cupMatches(phaseId: string): CupMatch[] {
    const run = this.phases.get(phaseId);
    if (!run || run.kind !== "knockout") throw new Error("CUP_PHASE_NOT_KNOCKOUT");
    return run.engine.currentMatches();
  }
  /** Sporting facts for the calendar. Waiting phases have no fixtures of their own. */
  calendarSnapshot() {
    const league: ReturnType<LeagueEngine["matches"]> = [];
    const cup: CupMatch[] = [];
    const minimumDates: Array<{ phaseId: string; date: string }> = [];
    const roundMinimumDates: Array<{ phaseId: string; round: number; date: string }> = [];
    const waiting = this.graphOrder.flatMap(phaseId => {
      const run = this.phases.get(phaseId);
      if (!run) return [{ phaseId, predecessorPhaseIds: [...this.predecessorIds.get(phaseId) ?? []].sort(compare) }];
      if (run.minimumDate) minimumDates.push({ phaseId, date: run.minimumDate });
      if (run.kind === "knockout") {
        cup.push(...run.engine.matches());
        roundMinimumDates.push(...run.engine.calendarMinimumDates().map(floor => ({ phaseId, ...floor })));
      } else for (const group of playingGroups(run.phase)) league.push(...run.engine.matches(phaseId, group.id));
      return [];
    });
    return { scope: { ...this.scope }, league, cup, minimumDates, roundMinimumDates, waiting };
  }
  cupChampion(phaseId: string): string | null {
    const run = this.phases.get(phaseId);
    return run?.kind === "knockout" ? run.engine.champion() : null;
  }
  events(): CompositionEvent[] {
    const events: CompositionEvent[] = [];
    for (const phaseId of this.graphOrder) {
      const run = this.phases.get(phaseId);
      if (!run) continue;
      if (run.kind === "knockout") events.push(...run.engine.events());
      else events.push(...run.closures);
    }
    events.push(...this.orchestrationEvents);
    return structuredClone(events);
  }

  applyLeagueResult(result: LeagueResult): Array<LeagueClosure | CupCompetitionEvent> {
    const run = this.phases.get(result.phaseId);
    if (!run || run.kind !== "round_robin") throw new Error("CUP_PHASE_NOT_ACTIVE_ROUND_ROBIN");
    const prior = run.results.find(item => item.id === result.id);
    if (prior) {
      if (sameLeagueResult(prior, result)) return [];
      throw new Error("LEAGUE_EVENT_CONFLICT");
    }
    if (run.status === "completed") {
      throw new Error("CUP_PHASE_ALREADY_COMPLETED");
    }
    if (run.minimumDate && result.date < run.minimumDate) throw new Error("CUP_RESULT_BEFORE_PHASE_MINIMUM_DATE");
    const replay = this.createRun(run.phase, run.entrants, undefined, run.minimumDate);
    if (replay.kind !== "round_robin") throw new Error("CUP_RUN_KIND_INVALID");
    for (const prior of run.results) replay.engine.applyResult(prior);
    const newClosures = replay.engine.applyResult(result);
    const allResults = run.results.some(prior => prior.id === result.id) ? [...run.results] : [...run.results, structuredClone(result)];
    replay.results = allResults;
    replay.closures = replay.engine.events();
    const phaseCompleted = newClosures.find(event => event.type === "league.phase-completed");
    let prepared: ReturnType<CupCompetitionEngine["prepareTransitions"]> | undefined;
    if (phaseCompleted) {
      prepared = this.prepareTransitions(run.phase.id, { tables: phaseCompleted.tables,
        effectiveDate: phaseCompleted.effectiveDate }, undefined);
    }
    replay.status = phaseCompleted ? "completed" : "running";
    replay.effectiveDate = phaseCompleted?.effectiveDate ?? null;
    this.phases.set(run.phase.id, replay);
    const emitted: Array<LeagueClosure | CupCompetitionEvent> = newClosures;
    if (phaseCompleted) {
      const completedEvent: CupCompetitionEvent = { id: this.compositionEventId("phase-completed", run.phase.id),
        type: "competition.phase-completed", phaseId: run.phase.id, effectiveDate: phaseCompleted.effectiveDate };
      emitted.push(completedEvent);
      for (const opened of this.commitTransitions(prepared!)) emitted.push(opened);
      const title = this.maybeCompleteEdition();
      if (title) emitted.push(title);
      this.orchestrationEvents.push(...emitted.filter((event): event is CupCompetitionEvent =>
        "type" in event && event.type.startsWith("competition.") || "type" in event && event.type === "cup.edition-completed"));
    }
    return structuredClone(emitted);
  }

  applyCupResult(result: CupMatchResult): Array<CupEvent | CupCompetitionEvent> {
    const run = this.phases.get(result.phaseId);
    if (!run || run.kind !== "knockout") throw new Error("CUP_PHASE_NOT_ACTIVE_KNOCKOUT");
    const prior = run.results.find(item => item.id === result.id);
    if (prior) {
      if (sameCupMatchResult(prior, result)) return [];
      throw new Error("CUP_EVENT_CONFLICT");
    }
    if (run.status === "completed") throw new Error("CUP_PHASE_ALREADY_COMPLETED");
    if (run.minimumDate && result.date < run.minimumDate) throw new Error("CUP_RESULT_BEFORE_PHASE_MINIMUM_DATE");
    const replay = this.createRun(run.phase, run.entrants, run.draw, run.minimumDate, run.fixtureSchedule);
    if (replay.kind !== "knockout") throw new Error("CUP_RUN_KIND_INVALID");
    for (const receipt of run.results) replay.engine.applyResult(receipt);
    const newEvents = replay.engine.applyResult(result);
    const allResults = [...run.results, structuredClone(result)];
    replay.results = allResults;
    replay.fixtureSchedule = this.fixtureSchedules(replay.engine.matches());
    const phaseCompleted = replay.engine.champion() !== null;
    let prepared: ReturnType<CupCompetitionEngine["prepareTransitions"]> | undefined;
    let phaseEffectiveDate: string | null = null;
    if (phaseCompleted) {
      const finalTie = replay.engine.events().filter(event => event.type === "cup.tie-resolved").at(-1);
      phaseEffectiveDate = finalTie?.type === "cup.tie-resolved" ? finalTie.effectiveDate : null;
      prepared = this.prepareTransitions(run.phase.id, { finishers: replay.engine.finishers(),
        effectiveDate: phaseEffectiveDate }, replay.engine.finishers());
    }
    replay.status = phaseCompleted ? "completed" : "running";
    replay.effectiveDate = phaseEffectiveDate;
    this.phases.set(run.phase.id, replay);
    const emitted: Array<CupEvent | CupCompetitionEvent> = newEvents;
    if (phaseCompleted) {
      const effectiveDate = prepared!.evidence.effectiveDate;
      const completedEvent: CupCompetitionEvent = { id: this.compositionEventId("phase-completed", run.phase.id),
        type: "competition.phase-completed", phaseId: run.phase.id, effectiveDate };
      emitted.push(completedEvent);
      for (const opened of this.commitTransitions(prepared!)) emitted.push(opened);
      const title = this.maybeCompleteEdition();
      if (title) emitted.push(title);
      this.orchestrationEvents.push(...emitted.filter((event): event is CupCompetitionEvent =>
        "type" in event && event.type.startsWith("competition.") || "type" in event && event.type === "cup.edition-completed"));
    }
    return structuredClone(emitted);
  }

  private prepareTransitions(fromPhaseId: string, evidence: TransitionEvidence,
    finishers?: { winnerClubIds: string[]; finalistClubIds: string[]; semifinalistClubIds: string[] }) {
    const incoming = new Map([...this.incoming].map(([phaseId, sources]) => [phaseId, new Map(sources)]));
    const outgoing = this.phaseTransitions.get(fromPhaseId) ?? [];
    for (const transition of outgoing) {
      const entrants = this.selectTransition(transition, evidence, finishers);
      if (entrants.length !== transition.advancingEntrants) throw new Error("CUP_TRANSITION_PARTICIPANT_COUNT_MISMATCH");
      if (new Set(entrants).size !== entrants.length) throw new Error("CUP_DUPLICATE_TRANSITION_PARTICIPANT");
      const sources = incoming.get(transition.toPhaseId) ?? new Map<string, string[]>();
      sources.set(fromPhaseId, entrants);
      incoming.set(transition.toPhaseId, sources);
    }
    const completedWithCurrent = new Set([...this.phases].filter(([, run]) => run.status === "completed").map(([id]) => id));
    completedWithCurrent.add(fromPhaseId);
    const toOpen: Array<{ phaseId: string; entrants: string[]; run: PhaseRun }> = [];
    for (const phaseId of this.graphOrder) {
      if (this.phases.has(phaseId)) continue;
      const predecessors = this.predecessorIds.get(phaseId) ?? [];
      if (!predecessors.length || predecessors.some(predecessor => !completedWithCurrent.has(predecessor))) continue;
      const sources = incoming.get(phaseId);
      if (!sources || predecessors.some(predecessor => !sources.has(predecessor))) continue;
      const entrants = predecessors.flatMap(predecessor => sources.get(predecessor)!);
      if (new Set(entrants).size !== entrants.length) throw new Error("CUP_DUPLICATE_PHASE_PARTICIPANT");
      const minimumDate = latestDate(predecessors.flatMap(predecessor => {
        const date = predecessor === fromPhaseId ? evidence.effectiveDate : this.phases.get(predecessor)?.effectiveDate;
        return date ? [date] : [];
      })) ?? null;
      toOpen.push({ phaseId, entrants,
        run: this.createRun(this.edition.phases.find(phase => phase.id === phaseId)!, entrants, undefined, minimumDate) });
    }
    return { incoming, toOpen, evidence };
  }

  private selectTransition(transition: PhaseTransition, evidence: TransitionEvidence,
    finishers?: { winnerClubIds: string[]; finalistClubIds: string[]; semifinalistClubIds: string[] }): string[] {
    const selection: PhaseAdvancement = transition.selection;
    if (selection.kind === "table_positions") {
      if (!evidence.tables || evidence.tables.length !== 1) throw new Error("CUP_TABLE_SELECTION_PENDING");
      return selection.positions.map(position => {
        const row = evidence.tables![0]!.rows.find(item => item.position === position);
        if (!row) throw new Error("CUP_TABLE_POSITION_PENDING");
        return row.clubId;
      });
    }
    if (selection.kind === "group_winners") {
      if (!evidence.tables?.length) throw new Error("CUP_GROUP_TABLES_PENDING");
      const entrants: string[] = [];
      for (const table of [...evidence.tables].sort((a, b) => compare(a.groupId, b.groupId))) {
        const rows = [...table.rows].sort((a, b) => a.position - b.position);
        const winner = rows.find(row => row.position === 1);
        if (!winner) throw new Error("CUP_GROUP_WINNER_PENDING");
        entrants.push(winner.clubId);
        if (selection.includeRunnersUp) {
          const runnerUp = rows.find(row => row.position === 2);
          if (!runnerUp) throw new Error("CUP_GROUP_RUNNER_UP_PENDING");
          entrants.push(runnerUp.clubId);
        }
      }
      return entrants;
    }
    if (!finishers) throw new Error("CUP_PHASE_FINISHERS_PENDING");
    if (selection.kind === "phase_winners") return [...finishers.winnerClubIds];
    const entrants: string[] = [];
    for (const finish of ["winner", "finalist", "semifinalist"] as const) {
      const requested = selection.finishes.filter(item => item === finish).length;
      if (!requested) continue;
      const selected = finish === "winner" ? finishers.winnerClubIds
        : finish === "finalist" ? finishers.finalistClubIds : finishers.semifinalistClubIds;
      if (finish === "semifinalist") {
        if (requested !== 2 || selected.length !== 2) throw new Error("CUP_PHASE_FINISHERS_SELECTION_PENDING");
        entrants.push(...selected);
      } else {
        if (selected.length !== 1) throw new Error("CUP_PHASE_FINISHERS_SELECTION_PENDING");
        entrants.push(...Array(requested).fill(selected[0]!));
      }
    }
    return entrants;
  }

  private commitTransitions(prepared: ReturnType<CupCompetitionEngine["prepareTransitions"]>): CupCompetitionEvent[] {
    this.incoming.clear();
    for (const [phaseId, sources] of prepared.incoming) this.incoming.set(phaseId, sources);
    const events: CupCompetitionEvent[] = [];
    for (const opened of prepared.toOpen) {
      this.phases.set(opened.phaseId, opened.run);
      events.push({ id: this.compositionEventId("phase-opened", opened.phaseId), type: "competition.phase-opened",
        phaseId: opened.phaseId, entrants: [...opened.entrants], minimumDate: opened.run.minimumDate });
      for (const predecessor of this.predecessorIds.get(opened.phaseId) ?? []) {
        const route = prepared.incoming.get(opened.phaseId)?.get(predecessor);
        if (!route) throw new Error("CUP_TRANSITION_ROUTE_STATE_INVALID");
        events.push({ id: this.compositionEventId("phase-advanced", predecessor,
          opened.phaseId, route.length), type: "competition.phase-advanced", fromPhaseId: predecessor,
          toPhaseId: opened.phaseId, entrants: [...route] });
      }
    }
    return events;
  }

  private maybeCompleteEdition(): CupCompetitionEvent | undefined {
    if (this.titleEmitted || [...this.phases.values()].some(run => run.status !== "completed") ||
        this.phases.size !== this.edition.phases.length || !this.titlePhaseId) return undefined;
    const finalRun = this.phases.get(this.titlePhaseId);
    if (!finalRun || finalRun.kind !== "knockout" || !finalRun.engine.champion()) return undefined;
    const finalTie = finalRun.engine.events().filter(event => event.type === "cup.tie-resolved").at(-1);
    if (!finalTie || finalTie.type !== "cup.tie-resolved") return undefined;
    const final = { phaseId: this.titlePhaseId, championClubId: finalRun.engine.champion()!, finalTieId: finalTie.tieId };
    const lastDate = finalTie.effectiveDate;
    this.titleEmitted = true;
    return { id: this.compositionEventId("edition-completed", final.phaseId, final.finalTieId),
      type: "cup.edition-completed", accountId: this.scope.accountId, saveId: this.scope.saveId,
      competitionId: this.scope.competitionId, editionId: this.scope.editionId,
      rulesVersion: this.scope.rulesVersion, phaseId: final.phaseId, effectiveDate: lastDate,
      championClubId: final.championClubId, finalTieId: final.finalTieId };
  }

  private fixtureSchedules(matches: readonly CupMatch[]): CupPublishedFixtureSchedule[] {
    return matches.map(match => ({ round: match.round, position: match.position, leg: match.leg,
      homeClubId: match.homeClubId, awayClubId: match.awayClubId, plannedDate: match.plannedDate }));
  }

  private compositionEventId(type: string, ...parts: unknown[]): string {
    return JSON.stringify(["cup-composition-event", this.scope.accountId, this.scope.saveId,
      this.scope.rulesVersion, this.scope.competitionId, this.scope.editionId, type, ...parts]);
  }
}
