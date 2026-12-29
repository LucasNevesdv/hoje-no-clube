import type { SportsMatch } from "./sports-contract.js";

/** Legacy label in the published 2027 alignment. Group identifiers and other labels are preserved. */
export function sportsGroupName(name: string) {
  return name === "Classifica??o geral" ? "Classificação geral" : name;
}

const legLabels = { single: "Jogo único", first: "Ida", second: "Volta" };

export function matchPhaseLabel(match: SportsMatch) {
  return [match.phaseName, match.round && "Rodada " + match.round, match.legKind && legLabels[match.legKind]]
    .filter(Boolean).join(" · ");
}
