import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool, PoolClient } from "pg";
import { createAuthApplication } from "../../../backend/src/modules/auth/application/index.js";
import { createNodeAuthCrypto, nodePasswordHasher } from "../../../backend/src/modules/auth/infrastructure/node-auth-crypto.js";
import { PostgresAuthStore } from "../../../backend/src/modules/auth/infrastructure/postgres/postgres-auth-store.js";
import { ImportCatalog } from "../../../backend/src/modules/catalog/application/use-cases/import-catalog.js";
import { validateCatalog } from "../../../backend/src/modules/catalog/domain/validate-catalog.js";
import { PostgresCatalogStore } from "../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import type { CalendarFixture, CalendarInput } from "../../../backend/src/modules/competition-catalog/domain/calendar/model.js";
import type { SaveContext } from "../../../backend/src/modules/save-context/domain/model.js";
import { createPostgresPool } from "../../../backend/src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../../../backend/src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresIdentityReconciliationStore } from "../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import type { AlignmentDefinition, ScheduledMatch } from "../../../backend/src/modules/world-initialization/domain/pre-entry-sport.js";
import { PostgresWorldBasePreparation } from "../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { createBackendComposition } from "../../../backend/src/shared/composition.js";
import { readTestDatabaseSettings } from "../../../backend/src/shared/config/database-config.js";
import { alignmentDefinition } from "../../../backend/tests/fixtures/catalog/alignment-definition.js";
import { formations } from "../../../backend/src/modules/tactics/domain/lineup.js";

export const annualDivision = "fixture-division-annual";
export const crossedDivision = "fixture-division-crossed";
export const annualEdition = "annual-2027";
export const crossedEdition = "crossed-2027";
export const managerClub = "alignment-0-0";
export const opponents = ["alignment-0-1", "alignment-0-2", "alignment-0-3"] as const;
export const homeCountry = "fixture-country-testland";
export const foreignCountry = "qa-task028-atlantida";
export const mainCupId = "qa028-continental-main";
export const secondaryCupId = "qa028-continental-secondary";
export const globalCupId = "qa028-intercontinental";
export const missingCupId = "qa028-national-pending";
export const mainCupEdition = "qa:028/continental:2027";
export const secondaryCupEdition = "qa:028/secondary:2027";
export const globalCupEdition = "qa:028/intercontinental:2027";
export const mainCupName = "Taça Continental QA";
export const secondaryCupName = "Taça Continental Secundária QA";
export const globalCupName = "Taça Intercontinental QA";
export const missingCupName = "Copa Nacional QA sem calendário";
export const finalLegId = "qa:028/fase/final:volta";

const cupGroup = { id: "main", name: "Grupo de teste", participantClubIds: [managerClub, ...opponents] };
const incompleteGroup = { id: "incomplete", name: "Grupo com confronto em aberto", participantClubIds: [managerClub, ...opponents.slice(0, 2)] };
const interleavedGroup = { ...incompleteGroup, id: "interleaved", name: "Grupo com critérios intercalados" };
const cupRule = (value: boolean) => ({ status: "approved" as const, value, decisionRef: "qa-task028", rationale: "Fixture sintética" });
function cupFinal(legsPerTie: number, extraTime = false) {
  return {
    id: "final", name: "Final", format: "knockout" as const, groups: [], knockout: {
      legsPerTie, extraTime: cupRule(extraTime), penalties: cupRule(true), awayGoals: cupRule(false)
    }
  };
}
const mainCupPhases = [
  { id: "groups", name: "Fase de grupos", format: "round_robin" as const, groups: [cupGroup],
    roundRobin: { legsPerPairing: 1, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0,
      tiebreakers: ["goal_difference" as const, "goals_for" as const] } },
  { id: "partial", name: "Grupo com turno pendente", format: "round_robin" as const, groups: [incompleteGroup],
    roundRobin: { legsPerPairing: 2, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0,
      headToHeadPolicy: "exactly_two_clubs" as const, incompleteHeadToHead: "continue_other_tiebreakers" as const,
      tiebreakers: ["head_to_head_points" as const, "goal_difference" as const] } },
  { id: "rules", name: "Grupo com ordem intercalada", format: "round_robin" as const, groups: [interleavedGroup],
    roundRobin: { legsPerPairing: 2, pointsForWin: 3, pointsForDraw: 1, pointsForLoss: 0,
      headToHeadPolicy: "exactly_two_clubs" as const, incompleteHeadToHead: "continue_other_tiebreakers" as const,
      tiebreakers: ["head_to_head_points" as const, "goal_difference" as const, "head_to_head_goal_difference" as const] } },
  cupFinal(2, true), { ...cupFinal(1), id: "supercup", name: "Confronto aguardando definição" }
];

const navigationCompetitions = [
  { competitionId: "annual", name: "Liga Anual QA", scope: "national", countryId: homeCountry,
    editionId: annualEdition, editionName: "Liga Anual QA 2027", kind: "league" },
  ...[2026, 2027].map(year => ({
    competitionId: "crossed", name: "Liga Cruzada QA", scope: "national", countryId: foreignCountry,
    editionId: `crossed-${year}`, editionName: `Liga Cruzada QA ${year}/${String(year + 1).slice(-2)}`, kind: "league"
  })),
  { competitionId: mainCupId, name: mainCupName, scope: "continental", region: "Confederação QA",
    editionId: mainCupEdition, editionName: mainCupName + " 2027", kind: "cup", phases: mainCupPhases },
  { competitionId: secondaryCupId, name: secondaryCupName, scope: "continental", region: "Confederação QA",
    editionId: secondaryCupEdition, editionName: secondaryCupName + " 2027", kind: "cup", phases: [cupFinal(1)] },
  { competitionId: globalCupId, name: globalCupName, scope: "intercontinental", editionId: globalCupEdition,
    editionName: globalCupName + " 2027", kind: "cup", phases: [cupFinal(1)], neutralMatchIds: ["qa:028/cup:global"] },
  { competitionId: missingCupId, name: missingCupName, scope: "national", countryId: foreignCountry, kind: "cup" }
] as const;

export const teamNames: Readonly<Record<string, string>> = {
  "alignment-0-0": "Northvale FC",
  "alignment-0-1": "União Atlética",
  "alignment-0-2": "União Atlética",
  "alignment-0-3": "Clube Esportivo do Vale das Montanhas e dos Pinheiros",
  "alignment-1-0": "Atlântico FC",
  "alignment-1-1": "Ferroviários do Norte",
  "alignment-1-2": "Estrela Costeira",
  "alignment-1-3": "Marítimo do Sul"
};

export interface SportsQaAccount { id: string; login: string; password: string }
export interface SportsQaCareer extends SaveContext { clubId: string; managerName: string }
type Composition = ReturnType<typeof createBackendComposition>;
type SeededMatch = ScheduledMatch & { score?: readonly [number, number] };
type SeededResult = { points: number; goalsFor: number; goalsAgainst: number; wins: number; draws: number; losses: number; awayGoals: number };

type CatalogFixture = Record<string, unknown> & {
  paises: [
    Record<string, unknown> & {
      divisoes: [(Record<string, unknown> & { clubes: Array<Record<string, unknown>> }), (Record<string, unknown> & { clubes: Array<Record<string, unknown>> })];
    }
  ];
};

/** Optional larger valid squad for consumers such as030; undefined preserves028 bytes. */
export function expandSportsQaRoster(document: CatalogFixture, playersPerClub?: number): CatalogFixture {
  if (playersPerClub === undefined) return document;
  if (!Number.isInteger(playersPerClub) || playersPerClub < 16 || playersPerClub > 50) throw new Error("Massa QA exige entre 16 e 50 profissionais por clube.");
  const slots = formations.find(formation => formation.id === "4-3-3")!.slots;
  for (const country of document.paises) for (const division of country.divisoes) for (const club of division.clubes) {
    const originals = club.jogadores as Record<string, unknown>[];
    if (!Array.isArray(originals) || !originals.length) throw new Error("Clube QA sem modelo de atleta.");
    club.jogadores = Array.from({ length: playersPerClub }, (_, index) => {
      const position = slots[index % slots.length]!.position;
      const template = originals.find(player => position === "GK" ? player.posicao === "GK" : player.posicao !== "GK") ?? originals[0]!;
      return { ...structuredClone(template), id: `${String(club.id)}-professional-${index}`, clube_id: club.id,
        indice_origem: index, nome: `Profissional QA ${String(club.id)} ${index}`, posicao: position,
        posicoes_secundarias: [], overall: 60, overall_por_posicao: { [position]: 60 } };
    });
  }
  return document;
}

const annualPairs = [
  [[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]],
  [[1, 0], [3, 2]], [[2, 0], [3, 1]], [[3, 0], [2, 1]]
] as const;

function definition(crossed: boolean, year: number): AlignmentDefinition {
  const config = alignmentDefinition(crossed ? "crossed" : "annual", year);
  const phase = config.edition.phases[0]!;
  const group = phase.groups[0]!;
  phase.name = crossed ? "Turno e returno" : "Liga de teste";
  group.name = "Grupo único";
  phase.roundRobin!.tiebreakers = ["goal_difference", "goals_for", "wins"];
  if (crossed && year === 2027) {
    const dates = ["2027-08-01", "2027-10-01", "2027-12-31", "2028-01-01", "2028-04-01", "2028-06-01"];
    config.datedMatches = config.datedMatches!.map(match => ({ ...match, date: dates[match.round - 1]! }));
  }
  if (!crossed) {
    const dates = ["2027-01-10", "2027-01-20", "2027-08-10", "2027-09-10", "2027-11-20", "2027-12-31"];
    const clubs = [managerClub, ...opponents];
    config.datedMatches = annualPairs.flatMap((pairings, round) => pairings.map(([home, away], index) => ({
      id: `qa028:annual:${round + 1}/${index + 1}`, editionId: annualEdition, phaseId: phase.id,
      groupId: group.id, round: round + 1, date: dates[round]!, home: clubs[home]!, away: clubs[away]!
    })));
  }
  return config;
}

export const annualFixtureMatches = definition(false, 2027).datedMatches!;
export const rainMatch = annualFixtureMatches[4]!;
export const pendingMatch = annualFixtureMatches[6]!;

const competitionSeeding = [
  { id: mainCupEdition, competitionId: mainCupId, phaseId: "final" },
  { id: secondaryCupEdition, competitionId: secondaryCupId, phaseId: "final" },
  { id: globalCupEdition, competitionId: globalCupId, phaseId: "final" }
] as const;

function cupMatches(): CalendarFixture[] {
  const group = { editionId: mainCupEdition, competitionId: mainCupId, phaseId: "groups", groupId: "main",
    round: 1, leg: 1, window: { startDate: "2027-01-01", endDate: "2027-01-01" } };
  const final = { editionId: mainCupEdition, competitionId: mainCupId, phaseId: "final", round: 1,
    window: { startDate: "2027-01-02", endDate: "2027-01-03" } };
  const [other, third] = opponents;
  const tiebreakerResults = [
    ["partial", "incomplete", managerClub, other, 1, 0], ["partial", "incomplete", other, third, 3, 0],
    ["rules", "interleaved", managerClub, other, 3, 0], ["rules", "interleaved", other, managerClub, 1, 0],
    ["rules", "interleaved", managerClub, third, 1, 0], ["rules", "interleaved", other, third, 6, 0]
  ] as const;
  return [
    ...tiebreakerResults.map(([phaseId,groupId,homeClubId,awayClubId,homeGoals,awayGoals], index): CalendarFixture => {
      const date = "2026-12-" + (20 + index);
      return { editionId: mainCupEdition, competitionId: mainCupId, matchId: `qa:028/${phaseId}:${index}`,
        phaseId, groupId, round: index - (phaseId === "rules" ? 2 : 0) + 1, leg: index === 3 ? 2 : 1,
        homeClubId, awayClubId, status: "confirmed", plannedDate: date, effectiveDate: date,
        result: { homeGoals, awayGoals }, venueId: "qa028-cup", window: { startDate: date, endDate: date } };
    }),
    { ...group, matchId: "qa:028/group:1", homeClubId: managerClub, awayClubId: opponents[2],
      status: "confirmed", plannedDate: "2027-01-01", effectiveDate: "2027-01-01", result: { homeGoals: 2, awayGoals: 0 },
      venueId: "qa028-cup" },
    { ...group, matchId: "qa:028/group:2", homeClubId: opponents[0], awayClubId: opponents[1],
      status: "confirmed", plannedDate: "2027-01-01", effectiveDate: "2027-01-01", result: { homeGoals: 1, awayGoals: 0 },
      venueId: "qa028-cup-other" },
    { ...final, matchId: "qa:028/fase/final:ida", leg: 1, homeClubId: managerClub, awayClubId: opponents[0],
      status: "confirmed", plannedDate: "2027-01-02", effectiveDate: "2027-01-02", result: { homeGoals: 2, awayGoals: 1 },
      venueId: "qa028-cup" },
    { ...final, matchId: finalLegId, leg: 2, homeClubId: opponents[0], awayClubId: managerClub,
      status: "confirmed", plannedDate: "2027-01-03", effectiveDate: "2027-01-03",
      result: { homeGoals: 1, awayGoals: 0, extraTime: { homeGoals: 0, awayGoals: 0 },
        penalties: { homeGoals: 5, awayGoals: 4 } }, venueId: "qa028-cup-other" },
    { ...final, round: 2, matchId: "qa:028/extra:ida", leg: 1, homeClubId: opponents[1], awayClubId: opponents[2],
      status: "confirmed", plannedDate: "2027-01-02", effectiveDate: "2027-01-02", venueId: "qa028-extra",
      result: { homeGoals: 2, awayGoals: 1 } },
    { ...final, round: 2, matchId: "qa:028/extra:volta", leg: 2, homeClubId: opponents[2], awayClubId: opponents[1],
      status: "confirmed", plannedDate: "2027-01-03", effectiveDate: "2027-01-03", venueId: "qa028-extra",
      result: { homeGoals: 1, awayGoals: 0, extraTime: { homeGoals: 1, awayGoals: 0 } } },
    { editionId: secondaryCupEdition, competitionId: secondaryCupId, phaseId: "final", round: 1, leg: 1,
      matchId: "qa:028/cup:secondary", homeClubId: opponents[2], awayClubId: opponents[1], status: "scheduled",
      plannedDate: "2027-10-14", window: { startDate: "2027-10-14", endDate: "2027-10-14" }, venueId: "qa028-cup" },
    { editionId: globalCupEdition, competitionId: globalCupId, phaseId: "final", round: 1, leg: 1,
      matchId: "qa:028/cup:global", homeClubId: "alignment-1-0", awayClubId: opponents[1], status: "scheduled",
      plannedDate: "2027-11-14", window: { startDate: "2027-11-14", endDate: "2027-11-14" }, venueId: "qa028-cup" }
  ];
}

export function standingsFromScores(matches: readonly SeededMatch[]) {
  const stats = new Map<string, SeededResult>([managerClub, ...opponents].map(id => [id, {
    points: 0, goalsFor: 0, goalsAgainst: 0, wins: 0, draws: 0, losses: 0, awayGoals: 0
  }]));
  for (const { home, away, score } of matches) {
    if (!score) continue;
    for (const [id, scored, conceded, visitor] of [[home, score[0], score[1], false], [away, score[1], score[0], true]] as const) {
      const row = stats.get(id)!;
      row.goalsFor += scored;
      row.goalsAgainst += conceded;
      if (visitor) row.awayGoals += scored;
      if (scored > conceded) { row.points += 3; row.wins++; }
      else if (scored === conceded) { row.points++; row.draws++; }
      else row.losses++;
    }
  }
  return [...stats.entries()].map(([clubId, row]) => ({
    clubId, ...row, played: row.wins + row.draws + row.losses, goalDifference: row.goalsFor - row.goalsAgainst
  })).sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || b.wins - a.wins || a.clubId.localeCompare(b.clubId))
    .map((row, index) => ({ ...row, position: index + 1 }));
}

const scoreSets = {
  middle: [[1, 0], [2, 0], [0, 0], [3, 1]],
  first: [[3, 0], [2, 0], [0, 0], [3, 1]],
  last: [[0, 4], [2, 0], [0, 3], [3, 1]]
} as const;

export class SportsQaFixture {
  private readonly ownedAccounts = new Set<string>();
  readonly composition: Composition;

  private constructor(readonly pool: Pool, readonly runtime: Pool, readonly catalogVersion: string) {
    this.composition = createBackendComposition("test");
  }

  static async prepare(rootMetadata: Record<string, unknown> = {}, playersPerClub?: number, amendCatalog?: (document: CatalogFixture) => void) {
    const settings = readTestDatabaseSettings();
    const pool = createPostgresPool(settings.migratorUrl, 2);
    const runtime = createPostgresPool(settings.runtimeUrl, 2);
    let fixture: SportsQaFixture | undefined;
    try {
      await verifyDatabaseIdentity(pool, "test", "futebas_migrator");
      await verifyDatabaseIdentity(runtime, "test", "futebas_app");
      const document = JSON.parse(await readFile("backend/tests/fixtures/catalog/catalog-alignment-v1.json", "utf8")) as CatalogFixture;
      expandSportsQaRoster(document, playersPerClub);
      amendCatalog?.(document);
      const [country] = document.paises;
      const crossed = country.divisoes.pop()!;
      for (const club of crossed.clubes) club.pais_id = foreignCountry;
      const abroad = { ...country, id: foreignCountry, pais: "Atlântida", divisoes: [crossed] };
      for (const club of [...country.divisoes.flatMap(row => row.clubes), ...crossed.clubes]) {
        club.clube = teamNames[String(club.id)]!;
      }
      const input = { ...document, sports_navigation_v1: { competitions: navigationCompetitions }, ...rootMetadata, paises: [country, abroad],
        _fixture: { id: "qa-task028-consultas-v1", kind: "synthetic-test-only", fullCatalogEligible: false } };
      const raw = Buffer.from(JSON.stringify(input), "utf8");
      const catalogVersion = createHash("sha256").update(raw).digest("hex");
      const validation = validateCatalog(input);
      await new ImportCatalog(new PostgresCatalogStore(pool, runtime, false)).execute({
        sourceSha256: catalogVersion, sourceFile: "integration-test/qa-task028-consultas", sourceBytes: raw.length,
        format: validation.document.formato
      }, validation.document, false);
      await new PostgresIdentityReconciliationStore(pool).initializeAssignments(catalogVersion);
      for (const [cross, year] of [[false, 2027], [true, 2026], [true, 2027]] as const) {
        const alignment = definition(cross, year);
        await pool.query("INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition) " +
          "VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING",
        [catalogVersion, cross ? crossedDivision : annualDivision, alignment.edition.seasonLabel, JSON.stringify(alignment)]);
      }
      await new PostgresWorldBasePreparation(pool).prepare(catalogVersion);
      fixture = new SportsQaFixture(pool, runtime, catalogVersion);
      await fixture.composition.verifyRuntimeDatabase();
      return fixture;
    } catch (error) {
      await Promise.allSettled([fixture?.composition.close(), pool.end(), runtime.end()]);
      throw error;
    }
  }

  async createAccount(): Promise<SportsQaAccount> {
    await verifyDatabaseIdentity(this.pool, "test", "futebas_migrator");
    const login = "qa028_" + randomUUID().replaceAll("-", "");
    const password = randomBytes(24).toString("base64url") + "C9!";
    const settings = readTestDatabaseSettings();
    const auth = createAuthApplication(new PostgresAuthStore(this.pool), nodePasswordHasher,
      createNodeAuthCrypto(settings.runtimeUrl), { sessionTtlSeconds: 43_200, loginWindowSeconds: 900, loginMaxFailures: 8 });
    await auth.createInitialAccount(login, password);
    const { rows } = await this.pool.query<{ account_id: string }>(
      "SELECT account_id FROM account_credentials WHERE login_normalized=$1", [login]);
    const id = rows[0]?.account_id;
    if (!id) throw new Error("A conta sintética de QA não foi criada.");
    this.ownedAccounts.add(id);
    return { id, login, password };
  }

  async createCareer(account: SportsQaAccount, managerName: string, slotNumber: number, clubId = managerClub): Promise<SportsQaCareer> {
    if (!this.ownedAccounts.has(account.id)) throw new Error("Carreira de outra conta na fixture TASK-028.");
    const result = await this.composition.savesApplication.create(account.id, randomUUID(), {
      managerName, clubId, slotNumber, catalogVersion: this.catalogVersion
    });
    return { accountId: account.id, saveId: result.save.id, clubId, managerName };
  }

  async advance(career: SportsQaCareer, target: string) {
    const { worldAdvance } = this.composition;
    const initial = await worldAdvance.state(career);
    const request = await worldAdvance.requestUntilForTest(career, randomUUID(), BigInt(initial.revision), target, initial.worldDate);
    return request.job?.id;
  }

  async seedLeague(career: SportsQaCareer, place: keyof typeof scoreSets) {
    const expectedMatches: SeededMatch[] = annualFixtureMatches.map((match, index) => index < 4
      ? { ...match, date: index < 2 ? "2027-01-01" : "2027-01-02", score: scoreSets[place][index] }
      : match);
    const expectedTable = standingsFromScores(expectedMatches);
    await this.inCareer(career, async client => {
      for (const match of expectedMatches) {
        if (!match.score) continue;
        const changed = await client.query("UPDATE save_world_matches SET match_date=$5,state='confirmed',home_goals=$6,away_goals=$7," +
          "result_origin='pre_entry_simulation_v1' WHERE account_id=$1 AND save_id=$2 AND edition_id=$3 AND match_id=$4",
        [career.accountId, career.saveId, annualEdition, match.id, match.date, ...match.score]);
        if (changed.rowCount !== 1) throw new Error("O jogo sintético não pertence a esta edição.");
      }
      const result = await client.query("UPDATE save_world_standings SET table_rows=$4::jsonb " +
        "WHERE account_id=$1 AND save_id=$2 AND edition_id=$3 AND phase_id='league' AND group_id='all'",
      [career.accountId, career.saveId, annualEdition, JSON.stringify(expectedTable)]);
      if (result.rowCount !== 1) throw new Error("A classificação sintética não pertence a esta edição.");
    });
    return { expectedMatches, expectedTable };
  }

  async publishCalendar(career: SportsQaCareer, worldDate: string, withCups = false, rainWindow?: CalendarFixture["window"]) {
    const scheduled: CalendarFixture[] = [rainMatch, pendingMatch].map(match => ({
      editionId: match.editionId, matchId: match.id, competitionId: "annual", phaseId: match.phaseId,
      groupId: match.groupId, round: match.round, leg: match.round > 3 ? 2 : 1,
      homeClubId: match.home, awayClubId: match.away, status: "scheduled", plannedDate: match.date,
      venueId: "qa028-stadium", window: match === rainMatch && rainWindow !== undefined ? rainWindow
        : { startDate: match.date, endDate: match.date.slice(0, 8) + "15" }
    }));
    if (withCups) await this.seedCupEditions(career);
    const fixtures = [...scheduled, ...(withCups ? cupMatches() : [])];
    const venueIds = new Set(fixtures.flatMap(item => item.venueId ? [item.venueId] : []));
    const input: CalendarInput = {
      scope: { accountId: career.accountId, saveId: career.saveId }, catalogVersion: this.catalogVersion,
      worldDate, fixtures, venues: [...venueIds].map(id => ({ id, physicalId: id })),
      waitingPhases: withCups ? [{ editionId: mainCupEdition, phaseId: "supercup", predecessorPhaseIds: ["final"] }] : [],
      policy: { version: "1", source: "qa-task028", restDays: 0, allowPartial: true, searchBudget: 300 }
    };
    return this.composition.competitionCalendarScheduler.publish(career, {
      key: randomUUID(), expectedRevision: 0, input
    });
  }

  private async seedCupEditions(career: SportsQaCareer) {
    await this.inCareer(career, async client => {
      for (const cup of competitionSeeding) {
        const league = definition(false, 2027).edition;
        const phases = cup.id === mainCupEdition ? mainCupPhases : [cupFinal(1)];
        const cupDefinition: AlignmentDefinition = {
          edition: { ...league, id: cup.id, competitionId: cup.competitionId, format: cup.id === mainCupEdition ? "mixed" : "knockout",
            phases, participantRoutes: [{ id: "qa", slots: "all", source: { kind: "club_ids",
              clubIds: cup.id === globalCupEdition ? ["alignment-1-0", opponents[1]] : [managerClub, ...opponents] } }] }
        };
        await client.query("INSERT INTO save_world_editions(account_id,save_id,edition_id,division_id,definition) VALUES($1,$2,$3,$4,$5)",
          [career.accountId, career.saveId, cup.id, annualDivision, JSON.stringify(cupDefinition)]);
      }
      const rows = standingsFromScores([
        { ...annualFixtureMatches[0]!, home: managerClub, away: opponents[2], score: [2, 0] },
        { ...annualFixtureMatches[1]!, home: opponents[0], away: opponents[1], score: [1, 0] }
      ]);
      await client.query("INSERT INTO save_world_standings(account_id,save_id,edition_id,phase_id,group_id,table_rows) " +
        "VALUES($1,$2,$3,'groups','main',$4)",
      [career.accountId, career.saveId, mainCupEdition, JSON.stringify(rows)]);
    });
  }

  reschedule(career: SportsQaCareer, revision: number, match: Pick<ScheduledMatch, "editionId" | "id">, date: string | null, reason: string) {
    return this.composition.competitionCalendarScheduler.reschedule(career, {
      key: randomUUID(), expectedRevision: revision, match: { editionId: match.editionId, matchId: match.id }, date, reason
    });
  }

  async expireSessions(account: SportsQaAccount) {
    if (!this.ownedAccounts.has(account.id)) throw new Error("Sessão fora da conta sintética autorizada.");
    const result = await this.pool.query(
      "UPDATE auth_sessions SET created_at=clock_timestamp()-interval '2 minutes', " +
      "expires_at=clock_timestamp()-interval '1 minute' WHERE account_id=$1 AND revoked_at IS NULL", [account.id]);
    return result.rowCount ?? 0;
  }

  async inCareer<T>(career: SportsQaCareer, operation: (client: PoolClient) => Promise<T>): Promise<T> {
    if (!this.ownedAccounts.has(career.accountId)) throw new Error("Mudança fora da conta sintética autorizada.");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const row = await client.query("SELECT 1 FROM saves WHERE account_id=$1 AND id=$2 AND catalog_version_sha256=$3 FOR UPDATE",
        [career.accountId, career.saveId, this.catalogVersion]);
      if (row.rowCount !== 1) throw new Error("O save não pertence à fixture sintética.");
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async close() {
    try {
      await verifyDatabaseIdentity(this.pool, "test", "futebas_migrator");
      if (this.ownedAccounts.size) {
        const ids = [...this.ownedAccounts];
        const running = await this.pool.query("SELECT 1 FROM save_world_initializations WHERE account_id=ANY($1::uuid[]) " +
          "AND status IN ('pending','running') LIMIT 1", [ids]);
        if (running.rowCount) throw new Error("Fixtures sintéticas ainda em preparação. Dados mantidos para diagnóstico.");
        await this.pool.query("DELETE FROM save_recovery_copies WHERE source_account_id=ANY($1::uuid[])", [ids]);
        await this.pool.query("DELETE FROM accounts WHERE id=ANY($1::uuid[])", [ids]);
      }
    } finally {
      await Promise.allSettled([this.composition.close(), this.runtime.end(), this.pool.end()]);
    }
  }
}
