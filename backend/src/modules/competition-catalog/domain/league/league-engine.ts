import type { CompetitionGroup, CompetitionPhase, PhaseTransition, RoundRobinFormat } from "../model.js";
import { isDateOnly, validatePhase, validatePhaseGraphs } from "../validate.js";
import { leagueFixtures, type LeagueFixture, type PublishedLeagueFixture } from "./fixtures.js";
import { applyScore, emptyStats, rankLeague, type LeagueScore, type LeagueStats } from "./standings.js";

interface LeagueScope { accountId: string; saveId: string; editionId: string }
interface GroupReference { phaseId: string; groupId: string }

export interface LeagueConfig extends LeagueScope {
  rulesVersion: string;
  phases: readonly CompetitionPhase[];
  transitions?: readonly PhaseTransition[];
  knownClubs: ReadonlySet<string>;
  fixtures?: readonly PublishedLeagueFixture[];
  /** null declares qualification only. A unique terminal table may determine the title. */
  titleGroup?: GroupReference | null;
}

export interface LeagueResult extends LeagueScope, GroupReference, LeagueScore {
  id: string;
  fixtureId: string;
  status: "confirmed";
  /** Civil date on which the match actually took place, including rescheduled games. */
  date: string;
}

interface FinalTable extends GroupReference { rows: ReturnType<typeof rankLeague>["rows"] }
export interface LeagueClosure extends LeagueScope {
  id: string;
  type: "league.group-completed" | "league.phase-completed" | "league.edition-completed";
  phaseId: string;
  groupId: string | null;
  effectiveDate: string;
  rulesVersion: string;
  championClubId: string | null;
  tables: FinalTable[];
}

interface CompletedGroup { date: string; table: FinalTable }
interface GroupState extends GroupReference {
  fixtures: Map<string, LeagueFixture>;
  results: Map<string, LeagueResult>;
  stats: Map<string, LeagueStats>;
  rules: RoundRobinFormat;
  completed?: CompletedGroup;
}
interface PhaseState {
  groupCount: number;
  completed: Map<string, CompletedGroup>;
}

const receiptFields = [
  "accountId", "saveId", "editionId", "id", "phaseId", "groupId", "fixtureId", "date", "status",
  "home", "away", "homeGoals", "awayGoals", "homeRedCards", "awayRedCards", "homeYellowCards",
  "awayYellowCards", "homeFairPlay", "awayFairPlay"
] as const satisfies readonly (keyof LeagueResult)[];

/** Compares the typed, meaningful receipt fields while ignoring JSON property order and unknown metadata. */
export function sameLeagueResult(left: LeagueResult, right: LeagueResult): boolean {
  return receiptFields.every(key => left[key] === right[key]);
}

function requireId(id: unknown) {
  if (typeof id !== "string" || !id.trim()) throw new Error("LEAGUE_ID_REQUIRED");
}
const groupKey = ({ phaseId, groupId }: GroupReference) => JSON.stringify([phaseId, groupId]);
// Event identity uses exact catalog IDs. Collation can equate distinct Unicode spellings.
const compareId = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;

function playingGroups(phase: CompetitionPhase): CompetitionGroup[] {
  const issues = validatePhase(phase, phase.id);
  if (issues.length) throw new Error("LEAGUE_INVALID_PHASE: " + issues.map(issue => issue.code).join(", "));
  if (!phase.groups.length) throw new Error("LEAGUE_GROUPS_REQUIRED");
  const parents = new Set(phase.groups.map(group => group.parentGroupId));
  // A parent can be only a container, or have its own participants and fixtures.
  return phase.groups.filter(group => !parents.has(group.id) || Boolean(group.participantClubIds?.length));
}

const uniqueClubs = (fixtureRows: readonly LeagueFixture[]) =>
  new Set(fixtureRows.flatMap(match => [match.home, match.away]));

export class LeagueEngine {
  private readonly scope: LeagueScope;
  private readonly version: string;
  private readonly groups = new Map<string, GroupState>();
  private readonly phases = new Map<string, PhaseState>();
  private readonly receipts = new Map<string, LeagueResult>();
  private readonly closures = new Map<string, LeagueClosure>();
  private readonly title: GroupReference | undefined;
  private remainingPhases: number;

  constructor(config: LeagueConfig) {
    for (const id of [config.accountId, config.saveId, config.editionId, config.rulesVersion]) requireId(id);
    this.scope = { accountId: config.accountId, saveId: config.saveId, editionId: config.editionId };
    this.version = config.rulesVersion;
    this.remainingPhases = config.phases.length;
    if (!this.remainingPhases || new Set(config.phases.map(phase => phase.id)).size !== this.remainingPhases)
      throw new Error("LEAGUE_INVALID_PHASES");
    const transitions = config.transitions ?? [];
    const graphIssues = validatePhaseGraphs({ phases: config.phases, transitions }, config.editionId);
    if (graphIssues.length) throw new Error("LEAGUE_INVALID_TRANSITIONS: " + graphIssues.map(issue => issue.code).join(", "));

    const published = new Map<string, PublishedLeagueFixture[]>();
    for (const fixture of config.fixtures ?? []) {
      const key = groupKey(fixture);
      const bucket = published.get(key) ?? [];
      bucket.push(fixture);
      published.set(key, bucket);
    }
    for (const phase of config.phases) {
      requireId(phase.id);
      // A subsequent knockout phase is an external completion dependency.
      // Keep it in remainingPhases until a future competition orchestrator owns it.
      if (phase.format === "knockout") continue;
      const members = playingGroups(phase);
      if (phase.format !== "round_robin" || !phase.roundRobin) throw new Error("LEAGUE_ROUND_ROBIN_REQUIRED");
      const rules = structuredClone(phase.roundRobin);
      const idsAtLevel = new Map<string | undefined, Set<string>>();
      for (const group of members) {
        const key = groupKey({ phaseId: phase.id, groupId: group.id });
        const fixtures = leagueFixtures(config.editionId, phase, group, config.knownClubs, published.get(key));
        published.delete(key);
        const clubs = uniqueClubs(fixtures);
        const siblings = idsAtLevel.get(group.parentGroupId) ?? new Set<string>();
        for (const club of clubs) {
          if (siblings.has(club)) throw new Error("LEAGUE_DUPLICATE_GROUP_PARTICIPANT");
          siblings.add(club);
        }
        idsAtLevel.set(group.parentGroupId, siblings);
        this.groups.set(key, {
          phaseId: phase.id, groupId: group.id, rules,
          fixtures: new Map(fixtures.map(fixture => [fixture.id, { ...fixture }])),
          results: new Map(), stats: new Map([...clubs].map(id => [id, emptyStats(id)]))
        });
      }
      this.phases.set(phase.id, { groupCount: members.length, completed: new Map() });
    }
    if (!this.groups.size) throw new Error("LEAGUE_ROUND_ROBIN_REQUIRED");
    if (published.size) throw new Error("LEAGUE_UNKNOWN_FIXTURE_GROUP");
    const advancing = new Set(transitions.map(transition => transition.fromPhaseId));
    const terminals = config.phases.filter(phase => !advancing.has(phase.id));
    const finalists = terminals.length === 1
      ? [...this.groups.values()].filter(group => group.phaseId === terminals[0]!.id) : [];
    const designated = config.titleGroup === undefined ? (finalists.length === 1 ? finalists[0] : undefined) : config.titleGroup;
    if (designated && (advancing.has(designated.phaseId) || !this.groups.has(groupKey(designated))))
      throw new Error("LEAGUE_INVALID_TITLE_GROUP");
    this.title = designated ? { phaseId: designated.phaseId, groupId: designated.groupId } : undefined;
  }

  private group(phaseId: string, groupId: string): GroupState {
    const group = this.groups.get(groupKey({ phaseId, groupId }));
    if (!group) throw new Error("LEAGUE_UNKNOWN_GROUP");
    return group;
  }

  listFixtures(phaseId: string, groupId: string): LeagueFixture[] {
    return Array.from(this.group(phaseId, groupId).fixtures.values(), fixture => ({ ...fixture }));
  }

  /** Bind unplayed fixtures to the same career and rules as their producer. */
  calendarProvenance(): LeagueScope & { rulesVersion: string } {
    return { ...this.scope, rulesVersion: this.version };
  }

  matches(phaseId: string, groupId: string) {
    const group = this.group(phaseId, groupId);
    return Array.from(group.fixtures.values(), fixture => {
      const result = group.results.get(fixture.id);
      return { ...fixture, status: result ? "confirmed" as const : fixture.status ?? "scheduled",
        result: result ? { ...result } : null };
    });
  }

  standings(phaseId: string, groupId: string): ReturnType<typeof rankLeague> {
    const group = this.group(phaseId, groupId);
    return rankLeague([...group.stats.values()], [...group.results.values()], group.rules);
  }

  events(): LeagueClosure[] {
    return structuredClone([...this.closures.values()].sort((a, b) =>
      compareId(a.effectiveDate, b.effectiveDate) || compareId(a.id, b.id)));
  }

  applyResult(event: LeagueResult): LeagueClosure[] {
    requireId(event.id);
    if (event.accountId !== this.scope.accountId || event.saveId !== this.scope.saveId ||
        event.editionId !== this.scope.editionId) throw new Error("LEAGUE_RESULT_SCOPE_MISMATCH");
    const prior = this.receipts.get(event.id);
    if (prior) {
      if (sameLeagueResult(prior, event)) return [];
      throw new Error("LEAGUE_EVENT_CONFLICT");
    }
    const group = this.group(event.phaseId, event.groupId);
    const fixture = group.fixtures.get(event.fixtureId);
    if (!fixture || fixture.home !== event.home || fixture.away !== event.away)
      throw new Error("LEAGUE_RESULT_FIXTURE_MISMATCH");
    if (event.status !== "confirmed" || !isDateOnly(event.date) || (fixture.date && event.date < fixture.date))
      throw new Error("LEAGUE_RESULT_NOT_CONFIRMED_ON_VALID_DATE");
    if (group.results.has(fixture.id)) throw new Error("LEAGUE_FIXTURE_ALREADY_CONFIRMED");

    const [home, away] = applyScore(group.stats.get(event.home)!, group.stats.get(event.away)!, event, group.rules);
    const confirmed = { ...event };
    // Resolve the last result and any dependent standings before changing the aggregate.
    let finish: CompletedGroup | undefined;
    if (group.results.size + 1 === group.fixtures.size) {
      const stats = new Map(group.stats);
      stats.set(home.clubId, home);
      stats.set(away.clubId, away);
      const results = [...group.results.values(), confirmed];
      const ranking = rankLeague([...stats.values()], results, group.rules);
      if (!ranking.pending.length) finish = {
        date: results.reduce((latest, result) => latest > result.date ? latest : result.date, confirmed.date),
        table: { phaseId: event.phaseId, groupId: event.groupId, rows: ranking.rows }
      };
    }
    group.stats.set(home.clubId, home);
    group.stats.set(away.clubId, away);
    group.results.set(fixture.id, confirmed);
    this.receipts.set(event.id, confirmed);
    return finish ? this.complete(group, finish) : [];
  }

  private complete(group: GroupState, finish: CompletedGroup): LeagueClosure[] {
    group.completed = finish;
    const phase = this.phases.get(group.phaseId)!;
    phase.completed.set(group.groupId, finish);
    const out: LeagueClosure[] = [];
    const publish = (type: LeagueClosure["type"], phaseId: string, groupId: string | null,
      finished: CompletedGroup[], championClubId: string | null = null) => {
      const { accountId, saveId, editionId } = this.scope;
      const id = JSON.stringify([type, accountId, saveId, editionId, this.version, phaseId, groupId]);
      const tables = finished.map(record => record.table).sort((a, b) =>
        compareId(a.phaseId, b.phaseId) || compareId(a.groupId, b.groupId));
      const closure = { ...this.scope, id, type, phaseId, groupId, rulesVersion: this.version, championClubId,
        effectiveDate: finished.reduce((date, record) => record.date > date ? record.date : date, finish.date), tables };
      this.closures.set(id, closure);
      out.push(closure);
    };
    publish("league.group-completed", group.phaseId, group.groupId, [finish]);
    if (phase.completed.size === phase.groupCount) {
      publish("league.phase-completed", group.phaseId, null, [...phase.completed.values()]);
      this.remainingPhases--;
      if (!this.remainingPhases && this.title) {
        const champion = this.group(this.title.phaseId, this.title.groupId).completed!.table.rows[0]!.clubId;
        publish("league.edition-completed", this.title.phaseId, null,
          [...this.phases.values()].flatMap(item => [...item.completed.values()]), champion);
      }
    }
    return structuredClone(out);
  }
}
