import { exposureLoad, initialHealth, validateHealth, type PlayerInjury } from "../../player-health/domain/model.js";
import { MatchSimulationError, supportedMatchVersions, type MatchAggregate, type MatchInput, type MatchPhysicalEffect } from "./model.js";
import { checkAggregateFacts } from "./aggregate-integrity.js";
import { isRecord } from "./timeline-integrity.js";

type Versions = Pick<MatchInput, "engineVersion" | "parametersVersion">;
type PhysicalRow = readonly [side: 0 | 1, occurrence: string, person: string | null, seconds: number,
  endurance: number, intensityBps: number, position: string, injury?: PlayerInjury];
export type CompactMatchAggregate = Versions & Omit<MatchAggregate, "physicalEffects"> & {
  readonly schemaVersion: 1 | 2;
  readonly physical?: readonly PhysicalRow[];
};
export function encodeMatchAggregate(versions: Versions, aggregate: MatchAggregate): CompactMatchAggregate {
  const { physicalEffects, ...facts } = aggregate;
  return { schemaVersion: versions.engineVersion < 4 ? 1 : 2, ...versions, ...facts,
    ...(physicalEffects && { physical: physicalEffects.map((effect): PhysicalRow => {
      const row = [effect.side === "home" ? 0 : 1, effect.occurrenceId, effect.personId === effect.occurrenceId ? null : effect.personId,
        effect.participationSeconds, effect.exposure.endurance, effect.exposure.intensityBps, effect.exposure.position] as const;
      return effect.injury ? [...row, effect.injury] : row;
    }) }) };
}
function invalid(): never { throw new MatchSimulationError("match_aggregate_invalid", "Agregado compacto inválido."); }
/** No timeline is constructed; tuples expand once at the consumer boundary. */
export function decodeMatchAggregate(value: unknown, input?: MatchInput): MatchAggregate {
  if (!isRecord(value) || !supportedMatchVersions(value.engineVersion, value.parametersVersion) ||
      value.schemaVersion !== (Number(value.engineVersion) < 4 ? 1 : 2) || !Array.isArray(value.cards) || !Array.isArray(value.injuries)) invalid();
  const { physical } = value;
  if (Number(value.engineVersion) < 4) { if (physical !== undefined) invalid(); return checkAggregateFacts(value, Number(value.engineVersion), undefined, input); }
  if (!Array.isArray(physical)) invalid();
  const seen = new Set<string>();
  const physicalEffects = physical.map((row): MatchPhysicalEffect => {
    if (!Array.isArray(row) || (row.length !== 7 && row.length !== 8) || (row[0] !== 0 && row[0] !== 1) ||
        typeof row[1] !== "string" || !row[1].trim() || (row[2] !== null && (typeof row[2] !== "string" || !row[2].trim())) ||
        seen.has(row[1]) || !Number.isSafeInteger(row[3]) || row[3] <= 0 || row[3] > 7200) invalid();
    seen.add(row[1]);
    const effect: MatchPhysicalEffect = { side: row[0] === 0 ? "home" : "away", occurrenceId: row[1], personId: row[2] ?? row[1],
      participationSeconds: row[3], minutes: Math.floor(row[3] / 60), exposure: {
        minutes: Math.floor(row[3] / 60), endurance: row[4], intensityBps: row[5], position: row[6] },
      ...(row[7] && { injury: row[7] }) };
    try {
      exposureLoad(effect.exposure);
      if (effect.injury) validateHealth({ ...initialHealth(effect.personId, effect.injury.startedOn), injury: effect.injury });
    } catch { invalid(); }
    return effect;
  });
  return checkAggregateFacts(value, Number(value.engineVersion), physicalEffects, input);
}
