/** Legacy label in the published 2027 alignment. Group identifiers and other labels are preserved. */
export function sportsGroupName(name: string) {
  return name === "Classifica??o geral" ? "Classificação geral" : name;
}
