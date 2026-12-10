export type IdentityDecisionType =
  | "same_person"
  | "different_people"
  | "incorrect_reference"
  | "pending_evidence";

export type IdentityEvidenceCategory =
  | "identity_record"
  | "stable_identifier"
  | "name_only"
  | "estimated_attribute"
  | "position"
  | "approximate_age"
  | "other";

export interface IdentityEvidence {
  category: IdentityEvidenceCategory;
  source: string;
  reference: string;
  description: string;
  conclusive: boolean;
}

export interface IdentityOccurrence {
  occurrenceId: string;
  name: string;
  countryId: string | null;
  divisionId: string | null;
  clubId: string | null;
  previousClubId: string | null;
  isFree: boolean;
  birthDate: string | null;
  baseAge2026: number | null;
  heightCm: number | null;
  weightKg: number | null;
  primaryPosition: string;
  secondaryPositions: string[];
  dataOrigin: Record<string, unknown>;
  extraFields: Record<string, unknown>;
}

export interface CandidateSignals {
  exactNormalizedName: boolean;
  sharedAuditReferences: string[];
  sameBirthDate: boolean | null;
  differentBirthDates: boolean;
  sameCountry: boolean | null;
  sameSourceClub: boolean | null;
  sharedReferenceValues: Array<{ field: string; value: string }>;
  sharedPositionCodes: string[];
  notes: string[];
}

export interface IdentityCandidateDraft {
  leftOccurrenceId: string;
  rightOccurrenceId: string;
  normalizedName: string | null;
  candidateSources: Array<"normalized_name" | "reused_audit_reference">;
  signals: CandidateSignals;
}

export interface IdentityReferenceGroup {
  source: string;
  value: string;
  occurrenceIds: string[];
}

export interface CandidateFilters {
  countryId?: string;
  clubId?: string;
  status?: IdentityDecisionType | "undecided";
  page: number;
  pageSize: number;
}

export interface RecordIdentityDecisionInput {
  candidateId: string;
  decision: IdentityDecisionType;
  justification: string;
  evidence: IdentityEvidence[];
  incorrectOccurrenceId?: string;
  validLinkOccurrenceId?: string;
  linkReference?: string;
}

export interface CatalogIdentitySnapshot {
  sourceSha256: string;
  sourceFile: string;
  occurrenceCount: number;
}

const nonConclusiveCategories = new Set<IdentityEvidenceCategory>([
  "name_only",
  "estimated_attribute",
  "position",
  "approximate_age"
]);

export function normalizeIdentityName(name: string): string {
  const mapped = name.replace(/[øØłŁđĐðÐß]/g, (character) => ({
    ø: "o",
    Ø: "O",
    ł: "l",
    Ł: "L",
    đ: "d",
    Đ: "D",
    ð: "d",
    Ð: "D",
    ß: "ss"
  })[character] ?? character);
  return mapped
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function sharedReferenceValues(
  left: IdentityOccurrence,
  right: IdentityOccurrence
): Array<{ field: string; value: string }> {
  const referenceKey = /(?:ref|external|source|sofi|fc26|eafc)/i;
  const values = (occurrence: IdentityOccurrence): Map<string, string> => {
    const found = new Map<string, string>();
    for (const source of [occurrence.extraFields, occurrence.dataOrigin]) {
      for (const [field, value] of Object.entries(source)) {
        if (!referenceKey.test(field) || value === null || value === undefined) continue;
        if (typeof value === "string" || typeof value === "number") {
          found.set(field, String(value).trim());
        }
      }
    }
    return found;
  };
  const leftValues = values(left);
  const rightValues = values(right);
  return [...leftValues]
    .filter(([field, value]) => value && rightValues.get(field) === value)
    .map(([field, value]) => ({ field, value }))
    .sort((a, b) => a.field.localeCompare(b.field) || a.value.localeCompare(b.value));
}

function signalsFor(
  left: IdentityOccurrence,
  right: IdentityOccurrence,
  exactNormalizedName: boolean,
  auditReferences: string[] = []
): CandidateSignals {
  const sameBirthDate = left.birthDate && right.birthDate
    ? left.birthDate === right.birthDate
    : null;
  const sameCountry = left.countryId && right.countryId
    ? left.countryId === right.countryId
    : null;
  const leftClub = left.clubId ?? left.previousClubId;
  const rightClub = right.clubId ?? right.previousClubId;
  const sameSourceClub = leftClub && rightClub ? leftClub === rightClub : null;
  const sharedPositionCodes = [
    left.primaryPosition,
    ...left.secondaryPositions
  ].filter((position) => [right.primaryPosition, ...right.secondaryPositions].includes(position));
  const notes = [
    "Sinais servem apenas para priorizar revisão e não confirmam identidade.",
    "Datas biográficas e atributos da base podem ser estimados."
  ];
  if (auditReferences.length > 0) {
    notes.push("A auditoria registra referência FC26 reutilizada; essa referência pode estar errada ou compartilhada e não confirma identidade.");
  }
  if (!exactNormalizedName) {
    notes.push("Este candidato foi gerado por referência de auditoria compartilhada apesar de os nomes normalizados diferirem.");
  }
  if (leftClub && rightClub && leftClub !== rightClub) {
    notes.push("As ocorrências apontam para clubes de origem diferentes; vínculo precisa de decisão explícita.");
  }
  return {
    exactNormalizedName,
    sharedAuditReferences: [...new Set(auditReferences)].sort(),
    sameBirthDate,
    differentBirthDates: Boolean(left.birthDate && right.birthDate && left.birthDate !== right.birthDate),
    sameCountry,
    sameSourceClub,
    sharedReferenceValues: sharedReferenceValues(left, right),
    sharedPositionCodes: [...new Set(sharedPositionCodes)].sort(),
    notes
  };
}

export function buildIdentityCandidates(
  occurrences: IdentityOccurrence[],
  filters: Pick<CandidateFilters, "countryId" | "clubId"> = {},
  referenceGroups: IdentityReferenceGroup[] = []
): IdentityCandidateDraft[] {
  const byName = new Map<string, IdentityOccurrence[]>();
  for (const occurrence of occurrences) {
    const normalizedName = normalizeIdentityName(occurrence.name);
    if (!normalizedName) continue;
    const group = byName.get(normalizedName) ?? [];
    group.push(occurrence);
    byName.set(normalizedName, group);
  }

  const candidatesByPair = new Map<string, IdentityCandidateDraft>();
  const inFilters = (left: IdentityOccurrence, right: IdentityOccurrence): boolean => {
    const leftOriginClub = left.clubId ?? left.previousClubId;
    const rightOriginClub = right.clubId ?? right.previousClubId;
    return (!filters.countryId || left.countryId === filters.countryId || right.countryId === filters.countryId) &&
      (!filters.clubId || leftOriginClub === filters.clubId || rightOriginClub === filters.clubId);
  };
  const addPair = (
    left: IdentityOccurrence,
    right: IdentityOccurrence,
    source: "normalized_name" | "reused_audit_reference",
    referenceValue?: string
  ): void => {
    if (!inFilters(left, right)) return;
    const leftId = left.occurrenceId < right.occurrenceId ? left.occurrenceId : right.occurrenceId;
    const rightId = left.occurrenceId < right.occurrenceId ? right.occurrenceId : left.occurrenceId;
    const pairKey = `${leftId}\u0000${rightId}`;
    const candidate = candidatesByPair.get(pairKey);
    const exactNormalizedName = normalizeIdentityName(left.name) === normalizeIdentityName(right.name);
    const auditReferences = [...(candidate?.signals.sharedAuditReferences ?? [])];
    if (source === "reused_audit_reference" && referenceValue) auditReferences.push(referenceValue);
    const candidateSources = new Set(candidate?.candidateSources ?? []);
    candidateSources.add(source);
    const normalizedName = exactNormalizedName ? normalizeIdentityName(left.name) : null;
    const leftOccurrence = leftId === left.occurrenceId ? left : right;
    const rightOccurrence = leftId === left.occurrenceId ? right : left;
    const signals = signalsFor(leftOccurrence, rightOccurrence, exactNormalizedName, auditReferences);
    const previousReferences = candidate?.signals.sharedReferenceValues ?? [];
    const fieldValues = source === "reused_audit_reference" && referenceValue
      ? [...previousReferences, { field: "futebas_auditoria_enriquecimento.json", value: referenceValue }]
      : previousReferences;
    signals.sharedReferenceValues = [...new Map(
      [...sharedReferenceValues(leftOccurrence, rightOccurrence), ...fieldValues]
        .map((item) => [`${item.field}\u0000${item.value}`, item])
    ).values()].sort((a, b) => a.field.localeCompare(b.field) || a.value.localeCompare(b.value));
    candidatesByPair.set(pairKey, {
      leftOccurrenceId: leftId,
      rightOccurrenceId: rightId,
      normalizedName,
      candidateSources: [...candidateSources].sort(),
      signals
    });
  };

  for (const group of byName.values()) {
    if (group.length < 2) continue;
    const ordered = [...group].sort((a, b) => a.occurrenceId.localeCompare(b.occurrenceId));
    for (let leftIndex = 0; leftIndex < ordered.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < ordered.length; rightIndex += 1) {
        const left = ordered[leftIndex];
        const right = ordered[rightIndex];
        if (!left || !right) continue;
        addPair(left, right, "normalized_name");
      }
    }
  }

  const occurrenceById = new Map(occurrences.map((occurrence) => [occurrence.occurrenceId, occurrence]));
  for (const referenceGroup of referenceGroups) {
    const group = [...new Set(referenceGroup.occurrenceIds)]
      .map((occurrenceId) => occurrenceById.get(occurrenceId))
      .filter((occurrence): occurrence is IdentityOccurrence => occurrence !== undefined)
      .sort((a, b) => a.occurrenceId.localeCompare(b.occurrenceId));
    for (let leftIndex = 0; leftIndex < group.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < group.length; rightIndex += 1) {
        const left = group[leftIndex];
        const right = group[rightIndex];
        if (left && right) addPair(left, right, "reused_audit_reference", referenceGroup.value);
      }
    }
  }

  return [...candidatesByPair.values()].sort((a, b) =>
    (a.normalizedName ?? "").localeCompare(b.normalizedName ?? "") ||
    a.leftOccurrenceId.localeCompare(b.leftOccurrenceId) ||
    a.rightOccurrenceId.localeCompare(b.rightOccurrenceId)
  );
}

export function validateIdentityDecision(input: RecordIdentityDecisionInput): void {
  if (!input.candidateId.trim()) throw new Error("candidateId é obrigatório.");
  if (input.justification.trim().length < 8) {
    throw new Error("A justificativa precisa ter ao menos 8 caracteres.");
  }
  if (!Array.isArray(input.evidence) || input.evidence.length === 0) {
    throw new Error("Registre ao menos um item de evidência, inclusive para manter o caso pendente.");
  }
  for (const evidence of input.evidence) {
    if (!evidence.source.trim() || !evidence.reference.trim() || !evidence.description.trim()) {
      throw new Error("Cada evidência precisa informar fonte, referência e descrição.");
    }
    if (evidence.conclusive && nonConclusiveCategories.has(evidence.category)) {
      throw new Error(
        "Nome, atributo estimado, posição e idade aproximada não podem ser registrados como evidência conclusiva."
      );
    }
  }
  if (
    (input.decision === "same_person" ||
      input.decision === "different_people" ||
      input.decision === "incorrect_reference") &&
    !input.evidence.some((evidence) => evidence.conclusive)
  ) {
    throw new Error("Esta decisão exige ao menos uma evidência conclusiva documentada; sem ela, mantenha o caso pendente.");
  }
  if (input.decision === "incorrect_reference" && !input.incorrectOccurrenceId?.trim()) {
    throw new Error("A decisão de referência incorreta precisa identificar a ocorrência afetada.");
  }
  if (input.validLinkOccurrenceId && !input.linkReference?.trim()) {
    throw new Error("A escolha de vínculo válido precisa informar a referência temporal do catálogo.");
  }
  if (input.decision === "incorrect_reference" && !input.linkReference?.trim()) {
    throw new Error("A decisão de referência incorreta precisa informar a referência temporal avaliada.");
  }
}
