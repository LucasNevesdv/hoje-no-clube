import type {
  CatalogReferenceIndex,
  CompetitionEdition,
  CompetitionPhase,
  EvidenceClaim,
  MoneyAmount,
  ParticipantRoute,
  PyramidLevelReference,
  SportsCatalogDocument,
  ValidationIssue
} from "./model.js";
import { LEAGUE_TIEBREAKERS, SPORTS_CATALOG_SCHEMA_VERSION } from "./model.js";

type ObjectValue = Record<string, unknown>;

function isObject(value: unknown): value is ObjectValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) > 0;
}

export function isDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function unique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

function resolvedClaimValue<T>(claim: EvidenceClaim<T>): T | undefined {
  return claim.status === "confirmed" || claim.status === "approved" || claim.status === "adapted"
    ? claim.value
    : undefined;
}

function issue(path: string, code: string, message: string): ValidationIssue {
  return { path, code, message };
}

function validateSource(source: unknown, path: string): ValidationIssue[] {
  if (!isObject(source)) return [issue(path, "source.object", "A fonte deve ser um objeto.")];
  const problems: ValidationIssue[] = [];
  if (typeof source.url !== "string" || !/^https?:\/\//i.test(source.url)) {
    problems.push(issue(`${path}.url`, "source.url", "A fonte precisa de uma URL HTTP(S)."));
  }
  if (!nonEmpty(source.edition)) {
    problems.push(issue(`${path}.edition`, "source.edition", "Informe a edição consultada."));
  }
  if (!isDateOnly(source.consultedAt)) {
    problems.push(issue(`${path}.consultedAt`, "source.date", "Use a data consultada no formato AAAA-MM-DD."));
  }
  if (!["high", "medium", "low"].includes(String(source.confidence))) {
    problems.push(issue(`${path}.confidence`, "source.confidence", "Confiança deve ser high, medium ou low."));
  }
  return problems;
}

function validateClaim(
  value: unknown,
  path: string,
  validateValue?: (claimedValue: unknown, valuePath: string) => ValidationIssue[]
): ValidationIssue[] {
  if (!isObject(value)) return [issue(path, "claim.object", "O campo precisa declarar seu estado de evidência.")];
  const problems: ValidationIssue[] = [];
  switch (value.status) {
    case "confirmed": {
      if (!("value" in value)) problems.push(issue(`${path}.value`, "claim.value", "Uma informação confirmada exige valor."));
      if (!Array.isArray(value.sources) || value.sources.length === 0) {
        problems.push(issue(`${path}.sources`, "claim.sources", "Uma informação confirmada exige ao menos uma fonte."));
      } else {
        value.sources.forEach((source, index) => problems.push(...validateSource(source, `${path}.sources[${index}]`)));
      }
      if (validateValue && "value" in value) problems.push(...validateValue(value.value, `${path}.value`));
      break;
    }
    case "approved":
    case "adapted":
      if (!("value" in value)) problems.push(issue(`${path}.value`, "claim.value", "Uma regra aprovada exige valor."));
      if (!nonEmpty(value.decisionRef) || !nonEmpty(value.rationale)) {
        problems.push(issue(path, "claim.decision", "Registre a decisão de origem e a justificativa."));
      }
      if (validateValue && "value" in value) problems.push(...validateValue(value.value, `${path}.value`));
      break;
    case "pending":
      if (!/^((DAT|CON)-\d{3})$/.test(String(value.ownerTask)) || !nonEmpty(value.missing)) {
        problems.push(issue(path, "claim.pending", "Campo pendente precisa apontar a task DAT/CON e descrever o que falta."));
      }
      if ("value" in value) problems.push(issue(`${path}.value`, "claim.pending-value", "Campo pendente não pode carregar um valor tratado como confirmado."));
      break;
    case "unknown":
      if (!nonEmpty(value.reason)) problems.push(issue(`${path}.reason`, "claim.unknown", "Campo desconhecido precisa explicar a ausência."));
      if ("value" in value) problems.push(issue(`${path}.value`, "claim.unknown-value", "Campo desconhecido não pode ser convertido em um valor padrão."));
      break;
    default:
      problems.push(issue(`${path}.status`, "claim.status", "Estado deve ser confirmed, approved, adapted, pending ou unknown."));
  }
  return problems;
}

function validateKnownReferenceClaim(
  claim: unknown,
  path: string,
  knownIds: ReadonlySet<string>
): ValidationIssue[] {
  return validateClaim(claim, path, (value, valuePath) => {
    if (!nonEmpty(value) || !knownIds.has(value)) {
      return [issue(valuePath, "reference.missing", `A referência '${String(value)}' não existe no catálogo relacionado.`)];
    }
    return [];
  });
}

function validateDateRange(value: unknown, path: string): ValidationIssue[] {
  if (!isObject(value)) return [issue(path, "date-range.object", "Período precisa ser um objeto de datas.")];
  if (!isDateOnly(value.startDate) || !isDateOnly(value.endDate)) {
    return [issue(path, "date-range.date", "Período usa datas ISO AAAA-MM-DD válidas.")];
  }
  if (value.startDate > value.endDate) {
    return [issue(path, "date-range.order", "A data inicial deve ser anterior ou igual à final.")];
  }
  return [];
}

function validateMoney(value: unknown, path: string): ValidationIssue[] {
  if (!isObject(value)) return [issue(path, "money.object", "Prêmio precisa declarar moeda e unidades menores inteiras.")];
  const problems: ValidationIssue[] = [];
  if (!nonEmpty(value.currency)) problems.push(issue(`${path}.currency`, "money.currency", "Informe a moeda."));
  if (!Number.isSafeInteger(value.minorUnits) || Number(value.minorUnits) < 0) {
    problems.push(issue(`${path}.minorUnits`, "money.minor-units", "Valor deve ser um inteiro não negativo em centavos/unidades menores."));
  }
  return problems;
}

function validateMoneyClaim(
  claim: unknown,
  path: string,
  collection: "single" | "position-awards" | "phase-awards"
): ValidationIssue[] {
  return validateClaim(claim, path, (value, valuePath) => {
    if (collection === "single") return validateMoney(value, valuePath);
    if (!Array.isArray(value)) return [issue(valuePath, "awards.array", "Prêmios precisam ser uma lista explícita; use pending quando ainda não pesquisados.")];
    const problems: ValidationIssue[] = [];
    const seen = new Set<string>();
    value.forEach((award: unknown, index: number) => {
      const awardPath = `${valuePath}[${index}]`;
      if (!isObject(award)) {
        problems.push(issue(awardPath, "award.object", "Cada prêmio precisa ser um objeto."));
        return;
      }
      const key = collection === "position-awards" ? "position" : "phaseId";
      const keyValue = award[key];
      if (collection === "position-awards" && !isPositiveInteger(keyValue)) {
        problems.push(issue(`${awardPath}.position`, "award.position", "Colocação deve ser um inteiro positivo."));
      }
      if (collection === "phase-awards" && !nonEmpty(keyValue)) {
        problems.push(issue(`${awardPath}.phaseId`, "award.phase", "Prêmio de avanço precisa referenciar uma fase."));
      }
      if (nonEmpty(keyValue)) {
        if (seen.has(keyValue)) problems.push(issue(`${awardPath}.${key}`, "award.duplicate", "Não repita o critério de premiação."));
        seen.add(keyValue);
      }
      problems.push(...validateMoney(award.amount, `${awardPath}.amount`));
    });
    return problems;
  });
}

function validatePyramidLevel(
  value: PyramidLevelReference,
  path: string,
  references: CatalogReferenceIndex
): ValidationIssue[] {
  const problems: ValidationIssue[] = [];
  if (!references.countries.has(value.countryId)) {
    problems.push(issue(`${path}.countryId`, "reference.country", `País '${value.countryId}' não existe no catálogo.`));
  }
  if (!isPositiveInteger(value.pyramidLevel)) {
    problems.push(issue(`${path}.pyramidLevel`, "division.level", "Nível de pirâmide deve ser inteiro positivo."));
  }
  if (!Array.isArray(value.sourceDivisionRecordIds) || value.sourceDivisionRecordIds.length === 0) {
    problems.push(issue(`${path}.sourceDivisionRecordIds`, "division.records", "Informe ao menos um registro de divisão do catálogo."));
  } else {
    if (!unique(value.sourceDivisionRecordIds)) {
      problems.push(issue(`${path}.sourceDivisionRecordIds`, "division.duplicate", "Não repita registros de divisão."));
    }
    value.sourceDivisionRecordIds.forEach((id, index) => {
      const division = references.divisions.get(id);
      if (!division) {
        problems.push(issue(`${path}.sourceDivisionRecordIds[${index}]`, "reference.division", `Registro de divisão '${id}' não existe no catálogo.`));
      } else if (division.countryId !== value.countryId || division.pyramidLevel !== value.pyramidLevel) {
        problems.push(issue(`${path}.sourceDivisionRecordIds[${index}]`, "division.level-mismatch", "Registros agrupados precisam pertencer ao mesmo país e nível; registros paralelos permanecem IDs distintos dentro do nível."));
      }
    });
  }
  return problems;
}

function validateParticipantRoute(
  route: ParticipantRoute,
  path: string,
  competition: SportsCatalogDocument["competitions"][number],
  competitionIds: ReadonlySet<string>,
  editionsById: ReadonlyMap<string, CompetitionEdition>,
  phaseIdsByEdition: ReadonlyMap<string, ReadonlySet<string>>,
  references: CatalogReferenceIndex
): ValidationIssue[] {
  const problems: ValidationIssue[] = [];
  const allClubs = route.source.kind === "all_country_catalog_clubs";
  if (route.slots !== "all" && !isPositiveInteger(route.slots)) {
    problems.push(issue(`${path}.slots`, "participants.slots", "Vagas devem ser positivas ou 'all' para uma regra aprovada de todos os clubes."));
  }
  if (route.slots === "all" && !allClubs) {
    problems.push(issue(`${path}.slots`, "participants.all", "Somente a rota explícita de todos os clubes do país pode usar 'all'."));
  }
  switch (route.source.kind) {
    case "catalog_division":
      if (!references.divisions.has(route.source.sourceDivisionRecordId)) {
        problems.push(issue(`${path}.source.sourceDivisionRecordId`, "reference.division", "A divisão de origem não está no catálogo ativo."));
      }
      break;
    case "all_country_catalog_clubs":
      if (!references.countries.has(route.source.countryId)) {
        problems.push(issue(`${path}.source.countryId`, "reference.country", "O país não está no catálogo ativo."));
      }
      if (route.source.approvalRef !== "official-scope-19.1") {
        problems.push(issue(`${path}.source.approvalRef`, "participants.approval", "A regra ampla para copa nacional precisa apontar para a decisão de escopo aprovada."));
      }
      if (competition.scope !== "national" || competition.kind !== "national_cup" || competition.countryId !== route.source.countryId) {
        problems.push(issue(path, "participants.national-cup", "A regra aprovada de todos os clubes só se aplica à copa nacional do mesmo país; supercopas e vagas continentais usam elegibilidade própria."));
      }
      break;
    case "club_ids":
      if (route.source.clubIds.length === 0 || !unique(route.source.clubIds)) {
        problems.push(issue(`${path}.source.clubIds`, "participants.club-list", "Informe IDs de clubes únicos."));
      }
      route.source.clubIds.forEach((id, index) => {
        if (!references.clubs.has(id)) problems.push(issue(`${path}.source.clubIds[${index}]`, "reference.club", `Clube '${id}' não existe no catálogo ativo.`));
      });
      if (route.slots !== "all" && route.slots > route.source.clubIds.length) {
        problems.push(issue(`${path}.slots`, "participants.slot-count", "O número de vagas supera os clubes explicitamente informados."));
      }
      break;
    case "competition_winner":
      if (!competitionIds.has(route.source.sourceCompetitionId)) {
        problems.push(issue(`${path}.source.sourceCompetitionId`, "reference.competition", "A competição qualificadora não existe neste catálogo."));
      }
      problems.push(...validateSourceEdition(route.source.sourceCompetitionId, route.source.sourceEditionId, `${path}.source`, editionsById));
      if (route.slots !== 1) problems.push(issue(`${path}.slots`, "participants.winner-slot", "A rota de campeão fornece uma vaga."));
      break;
    case "league_positions":
      problems.push(...validateQualificationSource(route.source, `${path}.source`, competitionIds, editionsById, phaseIdsByEdition));
      if (route.slots !== route.source.positions.length) {
        problems.push(issue(`${path}.slots`, "participants.positions", "As vagas precisam corresponder às posições explicitadas."));
      }
      break;
    case "phase_finishers":
      if (!competitionIds.has(route.source.sourceCompetitionId)) {
        problems.push(issue(`${path}.source.sourceCompetitionId`, "reference.competition", "A competição de origem não existe neste catálogo."));
      }
      problems.push(...validateSourceEdition(route.source.sourceCompetitionId, route.source.sourceEditionId, `${path}.source`, editionsById));
      if (!phaseIdsByEdition.get(route.source.sourceEditionId)?.has(route.source.sourcePhaseId)) {
        problems.push(issue(`${path}.source.sourcePhaseId`, "reference.phase", "A fase de origem não existe na competição indicada."));
      }
      if (route.slots !== route.source.finishes.length || route.source.finishes.length === 0) {
        problems.push(issue(`${path}.slots`, "participants.finishes", "Informe uma vaga para cada colocação qualificadora."));
      }
      break;
    default:
      problems.push(issue(`${path}.source.kind`, "participants.source", "Tipo de origem de participantes não suportado."));
  }
  if (competition.scope !== "national" && allClubs) {
    problems.push(issue(path, "participants.continental-eligibility", "Competição continental/intercontinental precisa de critérios próprios de elegibilidade."));
  }
  return problems;
}

function validateQualificationSource(
  source: Extract<ParticipantRoute["source"], { kind: "league_positions" }> | Extract<CompetitionEdition["qualifications"][number]["source"], { kind: "league_positions" }>,
  path: string,
  competitionIds: ReadonlySet<string>,
  editionsById: ReadonlyMap<string, CompetitionEdition>,
  phaseIdsByEdition: ReadonlyMap<string, ReadonlySet<string>>
): ValidationIssue[] {
  const problems: ValidationIssue[] = [];
  if (!competitionIds.has(source.sourceCompetitionId)) {
    problems.push(issue(`${path}.sourceCompetitionId`, "reference.competition", "A competição que gera as vagas não existe."));
  }
  problems.push(...validateSourceEdition(source.sourceCompetitionId, source.sourceEditionId, path, editionsById));
  if (!phaseIdsByEdition.get(source.sourceEditionId)?.has(source.sourcePhaseId)) {
    problems.push(issue(`${path}.sourcePhaseId`, "reference.phase", "A fase que gera as vagas não existe."));
  }
  if (source.positions.length === 0 || !source.positions.every(isPositiveInteger) || !unique(source.positions.map(String))) {
    problems.push(issue(`${path}.positions`, "qualification.positions", "Posições devem ser inteiros positivos e sem repetição."));
  }
  return problems;
}

function validateSourceEdition(
  competitionId: string,
  editionId: string,
  path: string,
  editionsById: ReadonlyMap<string, CompetitionEdition>
): ValidationIssue[] {
  const edition = editionsById.get(editionId);
  if (!edition) return [issue(`${path}.sourceEditionId`, "reference.edition", "Edição de origem não existe.")];
  if (edition.competitionId !== competitionId) {
    return [issue(`${path}.sourceEditionId`, "reference.edition-competition", "A edição informada pertence a outra competição.")];
  }
  return [];
}

export function validatePhase(phase: CompetitionPhase, path: string): ValidationIssue[] {
  const problems: ValidationIssue[] = [];
  if (!nonEmpty(phase.id) || !nonEmpty(phase.name)) {
    problems.push(issue(path, "phase.identity", "Fase precisa de ID e nome."));
  }
  if (!Array.isArray(phase.groups)) {
    problems.push(issue(`${path}.groups`, "phase.groups", "Fases declaram uma lista de grupos, ainda que vazia."));
  } else {
    const groupIds = phase.groups.map((group) => group.id);
    if (!unique(groupIds)) problems.push(issue(`${path}.groups`, "phase.group-duplicate", "IDs de grupos devem ser únicos na fase."));
    for (const [index, group] of phase.groups.entries()) {
      if (!nonEmpty(group.id) || !nonEmpty(group.name)) {
        problems.push(issue(`${path}.groups[${index}]`, "group.identity", "Grupo precisa de ID e nome."));
      }
      if (group.parentGroupId && !groupIds.includes(group.parentGroupId)) {
        problems.push(issue(`${path}.groups[${index}].parentGroupId`, "group.parent", "Subgrupo aponta para um grupo pai inexistente."));
      }
      if (group.parentGroupId === group.id) {
        problems.push(issue(`${path}.groups[${index}].parentGroupId`, "group.self-parent", "Grupo não pode ser pai de si mesmo."));
      }
    }
    const parentById = new Map(phase.groups.map((group) => [group.id, group.parentGroupId]));
    const checking = new Set<string>();
    const checked = new Set<string>();
    const visitParent = (id: string): void => {
      if (checking.has(id)) {
        problems.push(issue(`${path}.groups`, "group.parent-cycle", "Relações entre grupo e subgrupo não podem formar ciclos."));
        return;
      }
      if (checked.has(id)) return;
      checking.add(id);
      const parentId = parentById.get(id);
      if (parentId) visitParent(parentId);
      checking.delete(id);
      checked.add(id);
    };
    for (const id of parentById.keys()) visitParent(id);
  }
  if (phase.format === "round_robin") {
    if (!phase.roundRobin || phase.knockout) {
      problems.push(issue(path, "phase.round-robin", "Fase de pontos corridos exige somente sua configuração roundRobin."));
    } else {
      const rules = phase.roundRobin;
      if (!isPositiveInteger(rules.legsPerPairing)) problems.push(issue(`${path}.roundRobin.legsPerPairing`, "round-robin.legs", "Turnos/partidas por confronto devem ser positivos."));
      if (![rules.pointsForWin, rules.pointsForDraw, rules.pointsForLoss].every((value) => Number.isSafeInteger(value) && value >= 0) || !(rules.pointsForWin > rules.pointsForDraw && rules.pointsForDraw >= rules.pointsForLoss)) {
        problems.push(issue(`${path}.roundRobin.points`, "round-robin.points", "Pontos por vitória, empate e derrota devem estar ordenados e ser inteiros não negativos."));
      }
      if (!Array.isArray(rules.tiebreakers) || rules.tiebreakers.length === 0 || !unique(rules.tiebreakers) ||
          rules.tiebreakers.some(criterion => !LEAGUE_TIEBREAKERS.includes(criterion))) {
        problems.push(issue(`${path}.roundRobin.tiebreakers`, "round-robin.tiebreakers", "Critérios de desempate precisam estar ordenados e sem duplicatas."));
      }
      if (rules.headToHeadPolicy !== undefined && !["all_tied_clubs","exactly_two_clubs"].includes(rules.headToHeadPolicy))
        problems.push(issue(`${path}.roundRobin.headToHeadPolicy`, "round-robin.head-to-head", "Política de confronto direto desconhecida."));
      if (rules.incompleteHeadToHead !== undefined && !["continue_other_tiebreakers","share_position_after_preceding"].includes(rules.incompleteHeadToHead))
        problems.push(issue(`${path}.roundRobin.incompleteHeadToHead`, "round-robin.incomplete-head-to-head", "Política de confronto incompleto desconhecida."));
      if (rules.returnHomePolicy !== undefined && !["reverse", "as_published"].includes(rules.returnHomePolicy))
        problems.push(issue(`${path}.roundRobin.returnHomePolicy`, "round-robin.return-home", "Política de mando no returno desconhecida."));
    }
  } else if (phase.format === "knockout") {
    if (!phase.knockout || phase.roundRobin) {
      problems.push(issue(path, "phase.knockout", "Fase eliminatória exige somente sua configuração knockout."));
    } else {
      if (![1, 2].includes(phase.knockout.legsPerTie)) {
        problems.push(issue(`${path}.knockout.legsPerTie`, "knockout.legs", "Confrontos devem ser jogo único ou ida e volta."));
      }
      problems.push(...validateClaim(phase.knockout.extraTime, `${path}.knockout.extraTime`));
      problems.push(...validateClaim(phase.knockout.penalties, `${path}.knockout.penalties`));
      problems.push(...validateClaim(phase.knockout.awayGoals, `${path}.knockout.awayGoals`));
    }
  } else {
    problems.push(issue(`${path}.format`, "phase.format", "Fase deve ser round_robin ou knockout."));
  }
  return problems;
}

export function validatePhaseGraphs(edition: {
  phases: readonly CompetitionPhase[]; transitions: Readonly<CompetitionEdition["transitions"]>
}, path: string): ValidationIssue[] {
  const problems: ValidationIssue[] = [];
  const phases = new Map(edition.phases.map((phase) => [phase.id, phase]));
  const graph = new Map<string, string[]>();
  for (const [index, transition] of edition.transitions.entries()) {
    const transitionPath = `${path}.transitions[${index}]`;
    const from = phases.get(transition.fromPhaseId);
    const to = phases.get(transition.toPhaseId);
    if (!from || !to) {
      problems.push(issue(transitionPath, "transition.phase-reference", "Transição aponta para fase inexistente."));
      continue;
    }
    if (transition.fromPhaseId === transition.toPhaseId) {
      problems.push(issue(transitionPath, "transition.self", "Fase não pode avançar para si mesma."));
    }
    if (!isPositiveInteger(transition.advancingEntrants)) {
      problems.push(issue(`${transitionPath}.advancingEntrants`, "transition.count", "A quantidade que avança deve ser positiva."));
    }
    if (transition.selection.kind === "table_positions") {
      if (from.format !== "round_robin") problems.push(issue(`${transitionPath}.selection`, "transition.format", "Classificação por posições exige uma fase de pontos corridos."));
      if (transition.selection.positions.length !== transition.advancingEntrants || !transition.selection.positions.every(isPositiveInteger) || !unique(transition.selection.positions.map(String))) {
        problems.push(issue(`${transitionPath}.selection.positions`, "transition.positions", "As posições únicas devem corresponder ao número de classificados."));
      }
    } else if (transition.selection.kind === "group_winners") {
      if (from.groups.length === 0) problems.push(issue(`${transitionPath}.selection`, "transition.groups", "Vencedores de grupos exigem grupos declarados na fase."));
      if (transition.advancingEntrants < from.groups.filter((group) => !group.parentGroupId).length) {
        problems.push(issue(`${transitionPath}.advancingEntrants`, "transition.group-count", "A quantidade não comporta ao menos um vencedor por grupo principal."));
      }
    } else if (transition.selection.kind === "phase_winners" || transition.selection.kind === "phase_finishers") {
      if (from.format !== "knockout") problems.push(issue(`${transitionPath}.selection`, "transition.format", "Classificações por resultado da fase exigem mata-mata."));
      if (transition.selection.kind === "phase_finishers" && transition.selection.finishes.length !== transition.advancingEntrants) {
        problems.push(issue(`${transitionPath}.selection.finishes`, "transition.finishers", "O número de colocados deve corresponder às vagas."));
      }
    }
    graph.set(transition.fromPhaseId, [...(graph.get(transition.fromPhaseId) ?? []), transition.toPhaseId]);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) {
      problems.push(issue(`${path}.transitions`, "transition.cycle", "As transições entre fases não podem formar ciclos."));
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const next of graph.get(id) ?? []) visit(next);
    visiting.delete(id);
    visited.add(id);
  };
  for (const phaseId of phases.keys()) visit(phaseId);
  return problems;
}

function validateEditionCalendar(edition: CompetitionEdition, path: string): ValidationIssue[] {
  const calendar = edition.calendar;
  const problems: ValidationIssue[] = [];
  if (calendar.kind === "annual" && calendar.startYear !== calendar.endYear) {
    problems.push(issue(`${path}.calendar`, "calendar.annual-years", "Temporada anual usa o mesmo ano inicial e final."));
  }
  if (calendar.kind === "cross_year" && calendar.endYear !== calendar.startYear + 1) {
    problems.push(issue(`${path}.calendar`, "calendar.cross-year-years", "Temporada cruzada termina no ano civil seguinte."));
  }
  if (!isPositiveInteger(calendar.startYear) || !isPositiveInteger(calendar.endYear)) {
    problems.push(issue(`${path}.calendar`, "calendar.year", "Anos de temporada devem ser inteiros positivos."));
  }
  problems.push(...validateClaim(calendar.officialStart, `${path}.calendar.officialStart`, (value, valuePath) =>
    isDateOnly(value) ? [] : [issue(valuePath, "calendar.date", "Data oficial precisa usar AAAA-MM-DD ou estar pendente/desconhecida.")]
  ));
  problems.push(...validateClaim(calendar.officialEnd, `${path}.calendar.officialEnd`, (value, valuePath) =>
    isDateOnly(value) ? [] : [issue(valuePath, "calendar.date", "Data oficial precisa usar AAAA-MM-DD ou estar pendente/desconhecida.")]
  ));
  const knownStart = resolvedClaimValue(calendar.officialStart);
  const knownEnd = resolvedClaimValue(calendar.officialEnd);
  if (typeof knownStart === "string" && typeof knownEnd === "string" && knownStart > knownEnd) {
    problems.push(issue(`${path}.calendar`, "calendar.date-order", "O início da edição deve preceder seu encerramento."));
  }
  for (const [field, date] of [["officialStart", knownStart], ["officialEnd", knownEnd]] as const) {
    if (typeof date === "string" && isDateOnly(date)) {
      const year = Number(date.slice(0, 4));
      if (year < calendar.startYear || year > calendar.endYear) {
        problems.push(issue(`${path}.calendar.${field}`, "calendar.date-year", "Data confirmada deve pertencer aos anos declarados na temporada."));
      }
    }
  }
  problems.push(...validateClaim(calendar.transferWindows, `${path}.calendar.transferWindows`, (value, valuePath) => {
    if (!Array.isArray(value)) return [issue(valuePath, "transfer-windows.array", "Janelas de transferência precisam ser uma lista ou permanecer pendentes.")];
    return value.flatMap((window, index) => {
      const windowPath = `${valuePath}[${index}]`;
      const errors = validateDateRange(window, windowPath);
      if (isObject(window) && !nonEmpty(window.name)) errors.push(issue(`${windowPath}.name`, "transfer-windows.name", "Cada janela precisa de nome."));
      return errors;
    });
  }));
  const phaseIds = new Set(edition.phases.map((phase) => phase.id));
  problems.push(...validateClaim(calendar.phasePeriods, `${path}.calendar.phasePeriods`, (value, valuePath) => {
    if (!Array.isArray(value)) return [issue(valuePath, "calendar.periods", "Períodos das fases precisam ser lista ou permanecer pendentes.")];
    return value.flatMap((entry, index) => {
      const entryPath = `${valuePath}[${index}]`;
      if (!isObject(entry)) return [issue(entryPath, "calendar.period.object", "Período de fase inválido.")];
      const errors = validateDateRange(entry.period, `${entryPath}.period`);
      if (!phaseIds.has(String(entry.phaseId))) errors.push(issue(`${entryPath}.phaseId`, "calendar.phase", "Período aponta para fase inexistente."));
      return errors;
    });
  }));
  return problems;
}

function validateAwards(edition: CompetitionEdition, path: string): ValidationIssue[] {
  const problems: ValidationIssue[] = [];
  if (edition.leagueAwards) {
    if (edition.leagueAwards.paymentTiming !== "edition_end") {
      problems.push(issue(`${path}.leagueAwards.paymentTiming`, "awards.league-timing", "Premiação de liga é devida no encerramento da própria edição."));
    }
    problems.push(...validateMoneyClaim(edition.leagueAwards.byFinalPosition, `${path}.leagueAwards.byFinalPosition`, "position-awards"));
  }
  if (edition.cupAwards) {
    problems.push(...validateMoneyClaim(edition.cupAwards.perWin, `${path}.cupAwards.perWin`, "single"));
    problems.push(...validateMoneyClaim(edition.cupAwards.byPhaseAdvance, `${path}.cupAwards.byPhaseAdvance`, "phase-awards"));
    const phaseIds = new Set(edition.phases.map((phase) => phase.id));
    const claim = edition.cupAwards.byPhaseAdvance as EvidenceClaim<Array<{ phaseId: string; amount: MoneyAmount }>>;
    if (claim.status === "confirmed" || claim.status === "approved" || claim.status === "adapted") {
      claim.value.forEach((award, index) => {
        if (!phaseIds.has(award.phaseId)) problems.push(issue(`${path}.cupAwards.byPhaseAdvance.value[${index}].phaseId`, "awards.phase", "Prêmio aponta para fase inexistente."));
      });
    }
  }
  return problems;
}

function validateMovement(
  rule: CompetitionEdition["promotionRelegation"][number],
  path: string,
  references: CatalogReferenceIndex,
  edition: CompetitionEdition
): ValidationIssue[] {
  const problems: ValidationIssue[] = [];
  problems.push(...validatePyramidLevel(rule.from, `${path}.from`, references));
  problems.push(...validatePyramidLevel(rule.to, `${path}.to`, references));
  if (rule.from.countryId !== rule.to.countryId) problems.push(issue(path, "movement.country", "Movimentação esportiva precisa ficar na mesma pirâmide nacional."));
  if (!isPositiveInteger(rule.count)) problems.push(issue(`${path}.count`, "movement.count", "Quantidade de acessos/rebaixamentos deve ser positiva."));
  if (rule.direction === "promotion" && rule.from.pyramidLevel <= rule.to.pyramidLevel) {
    problems.push(issue(path, "movement.direction", "A promoção vai de nível numericamente inferior para nível superior."));
  }
  if (rule.direction === "relegation" && rule.from.pyramidLevel >= rule.to.pyramidLevel) {
    problems.push(issue(path, "movement.direction", "O rebaixamento vai de nível numericamente superior para nível inferior."));
  }
  if (rule.selector.kind === "semifinalists") {
    const phaseId = rule.selector.phaseId;
    if (!edition.phases.some((phase) => phase.id === phaseId && phase.format === "knockout")) {
      problems.push(issue(`${path}.selector.phaseId`, "movement.phase", "Seleção por semifinalistas precisa apontar para uma fase eliminatória existente."));
    }
  }
  if (rule.selector.kind === "configured_group_comparison" && rule.selector.criteria.length === 0) {
    problems.push(issue(`${path}.selector.criteria`, "movement.criteria", "Comparação de grupos desiguais precisa de critérios configurados."));
  }
  if (rule.evidence.status === "approved_closed_interface_adaptation" && rule.count !== 4) {
    problems.push(issue(`${path}.count`, "movement.closed-interface-quota", "A adaptação aprovada para interface fechada é de quatro promovidos/rebaixados."));
  }
  if (rule.evidence.status === "confirmed") {
    rule.evidence.sources.forEach((source, index) => problems.push(...validateSource(source, `${path}.evidence.sources[${index}]`)));
  }
  if (rule.evidence.status === "pending" && (!/^((DAT|CON)-\d{3})$/.test(rule.evidence.ownerTask) || !nonEmpty(rule.evidence.missing))) {
    problems.push(issue(`${path}.evidence`, "movement.owner", "Regra pendente deve apontar para uma task DAT/CON e descrever a lacuna."));
  }
  return problems;
}

function validateHistoryFact(record: SportsCatalogDocument["history"][number], path: string): ValidationIssue[] {
  const fact = record.fact as unknown;
  if (!isObject(fact)) return [issue(`${path}.fact`, "history.fact", "Fato histórico precisa declarar known, unknown ou simulated.")];
  if (fact.status === "unknown") {
    const problems: ValidationIssue[] = [];
    if (!nonEmpty(fact.reason)) problems.push(issue(`${path}.fact.reason`, "history.unknown-reason", "Dado desconhecido precisa indicar a lacuna."));
    if ("value" in fact) problems.push(issue(`${path}.fact.value`, "history.unknown-value", "Dado desconhecido não pode ser preenchido com zero ou outro valor."));
    return problems;
  }
  if (fact.status === "known") {
    const problems = validateClaim({ status: "confirmed", value: fact.value, sources: fact.sources }, `${path}.fact`);
    if (typeof fact.value === "number" && (!Number.isFinite(fact.value) || fact.value < 0)) {
      problems.push(issue(`${path}.fact.value`, "history.value", "Estatística histórica conhecida deve ser finita e não negativa."));
    }
    return problems;
  }
  if (fact.status === "simulated") {
    const problems: ValidationIssue[] = [];
    if (!nonEmpty(fact.saveId)) problems.push(issue(`${path}.fact.saveId`, "history.save", "Resultado simulado pertence a um save identificado."));
    if (!("value" in fact)) problems.push(issue(`${path}.fact.value`, "history.simulated-value", "Resultado simulado precisa guardar o valor produzido."));
    if (typeof fact.value === "number" && (!Number.isFinite(fact.value) || fact.value < 0)) {
      problems.push(issue(`${path}.fact.value`, "history.value", "Estatística simulada deve ser finita e não negativa."));
    }
    return problems;
  }
  return [issue(`${path}.fact.status`, "history.status", "Estado histórico deve ser known, unknown ou simulated.")];
}

function validateSportsCatalogDocumentUnchecked(
  input: unknown,
  references: CatalogReferenceIndex
): ValidationIssue[] {
  if (!isObject(input)) return [issue("$", "catalog.object", "Catálogo esportivo precisa ser um objeto.")];
  const document = input as unknown as SportsCatalogDocument;
  const problems: ValidationIssue[] = [];
  if (document.schemaVersion !== SPORTS_CATALOG_SCHEMA_VERSION) {
    problems.push(issue("schemaVersion", "catalog.schema-version", `Use ${SPORTS_CATALOG_SCHEMA_VERSION}.`));
  }
  if (!/^[0-9a-f]{64}$/.test(document.sourceCatalogSha256)) {
    problems.push(issue("sourceCatalogSha256", "catalog.source-hash", "Informe o SHA-256 do catálogo de referência."));
  }
  for (const key of ["confederations", "associations", "countryAssociationMappings", "competitions", "editions", "history"] as const) {
    if (!Array.isArray(document[key])) problems.push(issue(key, "catalog.array", `${key} precisa ser uma lista.`));
  }
  if (problems.length > 0) return problems;

  const confederationIds = new Set<string>();
  document.confederations.forEach((record, index) => {
    const path = `confederations[${index}]`;
    if (!nonEmpty(record.id) || !nonEmpty(record.name)) problems.push(issue(path, "confederation.identity", "Confederação precisa de ID e nome."));
    if (confederationIds.has(record.id)) problems.push(issue(`${path}.id`, "confederation.duplicate", "ID de confederação duplicado."));
    confederationIds.add(record.id);
    problems.push(...validateClaim(record.evidence, `${path}.evidence`));
  });

  const associationIds = new Set<string>();
  const associationById = new Map(document.associations.map((record) => [record.id, record]));
  document.associations.forEach((record, index) => {
    const path = `associations[${index}]`;
    if (!nonEmpty(record.id) || !nonEmpty(record.name)) problems.push(issue(path, "association.identity", "Associação precisa de ID e nome."));
    if (associationIds.has(record.id)) problems.push(issue(`${path}.id`, "association.duplicate", "ID de associação duplicado."));
    associationIds.add(record.id);
    problems.push(...validateKnownReferenceClaim(record.confederationId, `${path}.confederationId`, confederationIds));
    const members = record.memberCountryIds;
    problems.push(...validateClaim(members, `${path}.memberCountryIds`, (value, valuePath) => {
      if (!Array.isArray(value)) return [issue(valuePath, "association.members", "Países membros precisam ser lista ou ficar pendentes.")];
      const errors: ValidationIssue[] = [];
      value.forEach((countryId, memberIndex) => {
        if (typeof countryId !== "string" || !references.countries.has(countryId)) errors.push(issue(`${valuePath}[${memberIndex}]`, "reference.country", "Associação referencia país fora do catálogo."));
      });
      if (!unique(value.map(String))) errors.push(issue(valuePath, "association.member-duplicate", "Não repita países associados."));
      return errors;
    }));
    record.sources.forEach((source, sourceIndex) => problems.push(...validateSource(source, `${path}.sources[${sourceIndex}]`)));
  });

  const countryAssociationById = new Map<string, string>();
  document.countryAssociationMappings.forEach((mapping, index) => {
    const path = `countryAssociationMappings[${index}]`;
    if (!references.countries.has(mapping.countryId)) problems.push(issue(`${path}.countryId`, "reference.country", `País '${mapping.countryId}' não existe no catálogo.`));
    problems.push(...validateKnownReferenceClaim(mapping.associationId, `${path}.associationId`, associationIds));
    if (mapping.associationId.status !== "pending" && mapping.associationId.status !== "unknown") {
      countryAssociationById.set(mapping.countryId, mapping.associationId.value);
      const association = associationById.get(mapping.associationId.value);
      if (association?.memberCountryIds.status === "confirmed" && !association.memberCountryIds.value.includes(mapping.countryId)) {
        problems.push(issue(`${path}.associationId`, "association.membership-mismatch", "País não consta entre os membros confirmados da associação."));
      }
    }
  });

  const competitionIds = new Set<string>();
  const competitionById = new Map(document.competitions.map((record) => [record.id, record]));
  document.competitions.forEach((competition, index) => {
    const path = `competitions[${index}]`;
    if (!nonEmpty(competition.id) || !nonEmpty(competition.name)) problems.push(issue(path, "competition.identity", "Competição precisa de ID e nome."));
    if (competitionIds.has(competition.id)) problems.push(issue(`${path}.id`, "competition.duplicate", "ID de competição duplicado."));
    competitionIds.add(competition.id);
    if (competition.scope === "national") {
      if (!competition.countryId || !references.countries.has(competition.countryId)) problems.push(issue(`${path}.countryId`, "competition.country", "Competição nacional exige país existente no catálogo."));
      if (competition.associationId.status !== "pending" && competition.associationId.status !== "unknown" && competition.countryId && !countryAssociationById.has(competition.countryId)) {
        problems.push(issue(`${path}.associationId`, "competition.association-mapping", "Associação nacional deve estar vinculada ao país por uma decisão/fonte registrada."));
      }
      if (competition.countryId && countryAssociationById.has(competition.countryId) && competition.associationId.status !== "pending" && competition.associationId.status !== "unknown" && countryAssociationById.get(competition.countryId) !== competition.associationId.value) {
        problems.push(issue(`${path}.associationId`, "competition.association", "Associação organizadora diverge da associação mapeada para o país."));
      }
    } else if (competition.countryId) {
      problems.push(issue(`${path}.countryId`, "competition.scope", "Competição continental/intercontinental não usa país como autoridade organizadora."));
    }
    if (competition.kind === "intercontinental" && competition.scope !== "intercontinental") {
      problems.push(issue(`${path}.scope`, "competition.kind-scope", "Competição intercontinental precisa declarar esse escopo."));
    }
    if (competition.scope === "national" && ["continental_main", "continental_secondary", "intercontinental"].includes(competition.kind)) {
      problems.push(issue(`${path}.kind`, "competition.kind-scope", "Competição nacional não pode usar categoria continental/intercontinental."));
    }
    if (competition.scope === "continental" && !["continental_main", "continental_secondary"].includes(competition.kind)) {
      problems.push(issue(`${path}.kind`, "competition.kind-scope", "Escopo continental usa categoria continental principal ou secundária."));
    }
    if (competition.scope === "intercontinental" && competition.kind !== "intercontinental") {
      problems.push(issue(`${path}.kind`, "competition.kind-scope", "Escopo intercontinental usa sua categoria própria."));
    }
    if ((competition.kind === "continental_main" || competition.kind === "continental_secondary") && competition.scope !== "continental") {
      problems.push(issue(`${path}.scope`, "competition.kind-scope", "Competição continental precisa declarar esse escopo."));
    }
    problems.push(...validateKnownReferenceClaim(competition.associationId, `${path}.associationId`, associationIds));
    problems.push(...validateKnownReferenceClaim(competition.confederationId, `${path}.confederationId`, confederationIds));
    if (competition.scope === "national" && competition.associationId.status !== "pending" && competition.associationId.status !== "unknown") {
      const association = associationById.get(competition.associationId.value);
      if (association?.confederationId.status !== "pending" && association?.confederationId.status !== "unknown" && competition.confederationId.status !== "pending" && competition.confederationId.status !== "unknown" && association?.confederationId.value !== competition.confederationId.value) {
        problems.push(issue(`${path}.confederationId`, "competition.confederation-membership", "Confederação deve corresponder à associação vinculada, nunca à geografia do país."));
      }
      if (association && (association.confederationId.status === "pending" || association.confederationId.status === "unknown") && competition.confederationId.status !== "pending" && competition.confederationId.status !== "unknown") {
        problems.push(issue(`${path}.confederationId`, "competition.confederation-source", "Resolva a confederação pela associação antes de confirmar esse campo."));
      }
    }
    problems.push(...validateClaim(competition.existence, `${path}.existence`, (value, valuePath) =>
      ["real", "approved_game_adaptation"].includes(String(value)) ? [] : [issue(valuePath, "competition.existence", "Existência precisa distinguir competição real de adaptação aprovada.")]
    ));
    if (competition.existence.status === "confirmed" && competition.existence.value !== "real") {
      problems.push(issue(`${path}.existence`, "competition.existence-status", "Competição real confirmada deve usar valor real."));
    }
    if (competition.existence.status === "adapted" && competition.existence.value !== "approved_game_adaptation") {
      problems.push(issue(`${path}.existence`, "competition.adaptation-status", "Adaptação aprovada precisa ser identificada como adaptação."));
    }
    if (competition.scope !== "national" && competition.existence.status === "adapted") {
      problems.push(issue(`${path}.existence`, "competition.continental-adaptation", "Competição continental/intercontinental precisa existir na realidade."));
    }
    if (competition.scope === "continental" || competition.scope === "intercontinental") {
      if (competition.confederationId.status === "pending" || competition.confederationId.status === "unknown") {
        problems.push(issue(`${path}.confederationId`, "competition.confederation", "Competição continental exige confederação identificada pela associação esportiva antes da confirmação."));
      }
    }
  });

  const phaseIdsByEdition = new Map<string, ReadonlySet<string>>();
  const editionsById = new Map<string, CompetitionEdition>();
  document.editions.forEach((edition) => {
    phaseIdsByEdition.set(edition.id, new Set(edition.phases.map((phase) => phase.id)));
    editionsById.set(edition.id, edition);
  });
  document.editions.forEach((edition, index) => {
    const path = `editions[${index}]`;
    const competition = competitionById.get(edition.competitionId);
    if (!competition) problems.push(issue(`${path}.competitionId`, "reference.competition", "Edição referencia competição inexistente."));
    if (competition && (competition.existence.status === "pending" || competition.existence.status === "unknown")) {
      problems.push(issue(`${path}.competitionId`, "competition.edition-unconfirmed", "Edição não pode ser cadastrada antes de confirmar a existência da competição ou registrar adaptação aprovada."));
    }
    if (!nonEmpty(edition.id) || !nonEmpty(edition.seasonLabel)) problems.push(issue(path, "edition.identity", "Edição precisa de ID e temporada."));
    if (editionsById.get(edition.id) !== edition && document.editions.some((other, otherIndex) => otherIndex < index && other.id === edition.id)) {
      problems.push(issue(`${path}.id`, "edition.duplicate", "ID de edição duplicado."));
    }
    problems.push(...validateEditionCalendar(edition, path));
    if (edition.divisionLevel) problems.push(...validatePyramidLevel(edition.divisionLevel, `${path}.divisionLevel`, references));
    if (edition.participantRoutes.length === 0) problems.push(issue(`${path}.participantRoutes`, "participants.required", "Edição precisa declarar como os participantes entram, mesmo que a regra permaneça pendente."));
    edition.participantRoutes.forEach((route, routeIndex) => {
      if (!competition) return;
      problems.push(...validateParticipantRoute(route, `${path}.participantRoutes[${routeIndex}]`, competition, competitionIds, editionsById, phaseIdsByEdition, references));
    });
    const phaseIds = edition.phases.map((phase) => phase.id);
    if (!unique(phaseIds)) problems.push(issue(`${path}.phases`, "phase.duplicate", "IDs de fase devem ser únicos na edição."));
    edition.phases.forEach((phase, phaseIndex) => {
      const phasePath = `${path}.phases[${phaseIndex}]`;
      problems.push(...validatePhase(phase, phasePath));
      phase.groups.forEach((group, groupIndex) => {
        for (const [recordIndex, divisionId] of (group.sourceDivisionRecordIds ?? []).entries()) {
          const source = references.divisions.get(divisionId);
          if (!source) problems.push(issue(`${phasePath}.groups[${groupIndex}].sourceDivisionRecordIds[${recordIndex}]`, "reference.division", `Divisão '${divisionId}' não existe.`));
          if (source && edition.divisionLevel && (source.countryId !== edition.divisionLevel.countryId || source.pyramidLevel !== edition.divisionLevel.pyramidLevel || !edition.divisionLevel.sourceDivisionRecordIds.includes(divisionId))) {
            problems.push(issue(`${phasePath}.groups[${groupIndex}].sourceDivisionRecordIds[${recordIndex}]`, "group.level", "Grupo precisa referenciar um registro mantido no mesmo nível de pirâmide da edição."));
          }
        }
        for (const [clubIndex, clubId] of (group.participantClubIds ?? []).entries()) {
          if (!references.clubs.has(clubId)) problems.push(issue(`${phasePath}.groups[${groupIndex}].participantClubIds[${clubIndex}]`, "reference.club", `Clube '${clubId}' não existe.`));
        }
      });
    });
    const actualFormats = new Set(edition.phases.map((phase) => phase.format));
    const expectedFormat = actualFormats.size > 1 ? "mixed" : actualFormats.values().next().value;
    if (expectedFormat && edition.format !== expectedFormat) problems.push(issue(`${path}.format`, "edition.format-mismatch", "Formato geral precisa corresponder aos formatos das fases declaradas."));
    problems.push(...validatePhaseGraphs(edition, path));
    for (const [qualificationIndex, qualification] of edition.qualifications.entries()) {
      const qualificationPath = `${path}.qualifications[${qualificationIndex}]`;
      if (!competitionIds.has(qualification.targetCompetitionId)) problems.push(issue(`${qualificationPath}.targetCompetitionId`, "reference.competition", "Destino da vaga não existe no catálogo."));
      if (!isPositiveInteger(qualification.slots)) problems.push(issue(`${qualificationPath}.slots`, "qualification.slots", "Quantidade de vagas deve ser positiva."));
      const source = qualification.source;
      if (source.kind === "competition_winner") {
        if (!competitionIds.has(source.sourceCompetitionId)) problems.push(issue(`${qualificationPath}.source.sourceCompetitionId`, "reference.competition", "Competição que gera a vaga não existe."));
        problems.push(...validateSourceEdition(source.sourceCompetitionId, source.sourceEditionId, `${qualificationPath}.source`, editionsById));
        if (qualification.slots !== 1) problems.push(issue(`${qualificationPath}.slots`, "qualification.winner", "Vaga de campeão gera uma classificação."));
      } else if (source.kind === "league_positions") {
        problems.push(...validateQualificationSource(source, `${qualificationPath}.source`, competitionIds, editionsById, phaseIdsByEdition));
        if (qualification.slots !== source.positions.length) problems.push(issue(`${qualificationPath}.slots`, "qualification.position-slots", "Número de vagas precisa corresponder às posições listadas."));
      } else if (source.kind === "phase_finishers") {
        if (!competitionIds.has(source.sourceCompetitionId)) problems.push(issue(`${qualificationPath}.source.sourceCompetitionId`, "reference.competition", "Competição de origem não existe."));
        problems.push(...validateSourceEdition(source.sourceCompetitionId, source.sourceEditionId, `${qualificationPath}.source`, editionsById));
        if (!phaseIdsByEdition.get(source.sourceEditionId)?.has(source.sourcePhaseId)) problems.push(issue(`${qualificationPath}.source.sourcePhaseId`, "reference.phase", "Fase da edição de origem não existe."));
        if (qualification.slots !== source.finishes.length || source.finishes.length === 0) problems.push(issue(`${qualificationPath}.slots`, "qualification.finishers", "Informe uma vaga para cada colocação de mata-mata."));
      }
    }
    edition.promotionRelegation.forEach((rule, ruleIndex) => problems.push(...validateMovement(rule, `${path}.promotionRelegation[${ruleIndex}]`, references, edition)));
    if (competition?.kind === "league" && !edition.leagueAwards) problems.push(issue(`${path}.leagueAwards`, "awards.league-required", "Liga declara premiação ao encerramento, ainda que os valores estejam pendentes."));
    if (["national_cup", "league_cup", "super_cup", "continental_main", "continental_secondary", "intercontinental"].includes(competition?.kind ?? "") && !edition.cupAwards) {
      problems.push(issue(`${path}.cupAwards`, "awards.cup-required", "Copa declara prêmios por vitória e avanço, ainda que os valores estejam pendentes."));
    }
    problems.push(...validateAwards(edition, path));
    const discipline = edition.discipline as unknown as Record<string, unknown>;
    if (discipline.yellowCardsForSuspension !== 3 || discipline.redCardSuspensionMatches !== 1 || discipline.secondYellowDismissalSuspensionMatches !== 1 || discipline.suspensionCompetitionScope !== "same_competition" || discipline.secondYellowDismissalCountsTowardAggregate !== false || discipline.secondYellowDismissalPreservesPriorBalance !== true || discipline.directRedPreservesPriorYellowBalance !== true || discipline.resetYellowCountWhenThresholdReached !== true || discipline.resetAtEditionStart !== true || discipline.resetAtPhaseChange !== false || discipline.approvedBy !== "D01") {
      problems.push(issue(`${path}.discipline`, "discipline.policy", "A disciplina deve refletir a regra aprovada: três amarelos ou um vermelho, uma partida na mesma competição e reset apenas na nova edição."));
    }
    problems.push(...validateClaim(edition.substitutions, `${path}.substitutions`, (value, valuePath) => {
      if (!isObject(value)) return [issue(valuePath, "substitutions.object", "Limites de substituição precisam ser objeto ou permanecer pendentes.")];
      const fields = ["regularTimeSubstitutions", "regularTimeWindows", "extraTimeSubstitutions"] as const;
      const errors: ValidationIssue[] = [];
      for (const field of fields) if (!Number.isSafeInteger(value[field]) || Number(value[field]) < 0) errors.push(issue(`${valuePath}.${field}`, "substitutions.count", "Limites devem ser inteiros não negativos."));
      if (typeof value.extraTimeWindow !== "boolean") errors.push(issue(`${valuePath}.extraTimeWindow`, "substitutions.window", "Declare se há janela adicional na prorrogação."));
      return errors;
    }));
  });

  const historyIds = new Set<string>();
  document.history.forEach((record, index) => {
    const path = `history[${index}]`;
    if (!nonEmpty(record.id) || !nonEmpty(record.metric)) problems.push(issue(path, "history.identity", "Registro histórico precisa de ID e métrica."));
    if (historyIds.has(record.id)) problems.push(issue(`${path}.id`, "history.duplicate", "ID de registro histórico duplicado."));
    historyIds.add(record.id);
    if (record.subject.kind === "club" && !references.clubs.has(record.subject.clubId)) problems.push(issue(`${path}.subject.clubId`, "reference.club", "Clube histórico não existe no catálogo."));
    if (record.subject.kind === "player") {
      if (!references.playerOccurrences.has(record.subject.occurrenceId)) problems.push(issue(`${path}.subject.occurrenceId`, "reference.player", "Ocorrência de pessoa não existe no catálogo."));
      if (record.subject.personId && !references.personIds.has(record.subject.personId)) problems.push(issue(`${path}.subject.personId`, "reference.person", "Identidade de pessoa não existe na projeção atual."));
    }
    if (record.competitionId && !competitionIds.has(record.competitionId)) problems.push(issue(`${path}.competitionId`, "reference.competition", "Competição histórica não existe no catálogo."));
    problems.push(...validateHistoryFact(record, path));
  });
  return problems;
}

export function validateSportsCatalogDocument(
  input: unknown,
  references: CatalogReferenceIndex
): ValidationIssue[] {
  try {
    return validateSportsCatalogDocumentUnchecked(input, references);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "estrutura inválida";
    return [issue("$", "catalog.malformed", `Estrutura incompatível com o contrato: ${detail}`)];
  }
}
