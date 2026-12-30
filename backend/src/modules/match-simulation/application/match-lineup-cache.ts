import { recommendLineup, type AssessPosition } from "../../tactics/domain/coach-selection.js";
import { adaptationScore, adaptationMaterial, maximumPositionOverall, type AssessmentPlayer } from "../../tactics/domain/player-assessment.js";
import { object, positions, type Position } from "../../tactics/domain/lineup.js";
import type { MatchLineupSelector } from "./load-tactics-match-input.js";
import type { MatchDayIdentity } from "./match-day-preparation.js";

export interface MatchLineupCacheMetrics {
  recommendations: number;
  hits: number;
  invalidated: number;
  adaptations: number;
  adaptationHits: number;
}

type Adaptations = Partial<Record<Position, ReturnType<AssessPosition>>>;
type PlayerAssessment = { material: string; positions: Adaptations };

interface Entry<T> {
  material: string;
  value: T;
  size: number;
  expiresAt: number;
}

class BoundedMatchCache<T> {
  private readonly entries = new Map<string, Entry<T>>();
  private bytes = 0;

  constructor(private readonly maxEntries: number, private readonly maxBytes: number, private readonly ttlMs: number) {}

  get(key: string, now: number): Entry<T> | undefined {
    const entry = this.entries.get(key);
    if (entry) {
      this.remove(key);
      if (entry.expiresAt > now) {
        this.entries.set(key, entry);
        this.bytes += entry.size;
        return entry;
      }
    }
    return undefined;
  }

  put(key: string, material: string, value: T, size: number, now: number): void {
    if (this.maxEntries <= 0 || size > this.maxBytes) return;
    this.remove(key);
    while (this.entries.size >= this.maxEntries || this.bytes + size > this.maxBytes) {
      this.remove(this.entries.keys().next().value!);
    }
    this.entries.set(key, { material, value, size, expiresAt: now + this.ttlMs });
    this.bytes += size;
  }

  private remove(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.bytes -= entry.size;
  }
}

/** Reuses only derived positional scores and recommendations after live eligibility is evaluated for a fixture. */
export class MatchLineupCache {
  private readonly recommendations: BoundedMatchCache<ReturnType<MatchLineupSelector>>;
  private readonly assessments: BoundedMatchCache<Map<string, PlayerAssessment>>;

  constructor(private readonly maxEntries = 256, maxBytes = 8 * 1024 * 1024, ttlMs = 120_000,
    private readonly fingerprint: (material: string) => string = material => material) {
    const adaptationBytes = Math.floor(maxBytes / 4);
    this.recommendations = new BoundedMatchCache(maxEntries, maxBytes - adaptationBytes, ttlMs);
    this.assessments = new BoundedMatchCache(maxEntries, adaptationBytes, ttlMs);
  }

  selector(day: MatchDayIdentity, versions: string, metrics: MatchLineupCacheMetrics): MatchLineupSelector {
    const prefix = [day.scope.accountId, day.scope.saveId, day.catalogVersion, versions];
    return (input, clubId) => {
      if (this.maxEntries <= 0) {
        metrics.recommendations++;
        return recommendLineup(input, (player, position) => {
          metrics.adaptations++;
          return adaptationScore(player, position);
        }, maximumPositionOverall);
      }
      const key = JSON.stringify([...prefix, clubId]);
      const materials = new Map(input.players.map(player => [player, JSON.stringify(adaptationMaterial(player))]));
      const material = this.fingerprint(JSON.stringify([input.preferredFormation, input.preferredStyle, input.rosterOrder,
        input.players.map(player => [player.occurrenceId, player.clubId, player.contract !== null,
          object(player.initialState).condicao_fisica, materials.get(player)])]));
      const now = performance.now();
      const existing = this.recommendations.get(key, now);
      if (existing?.material === material) {
        metrics.hits++;
        return existing.value;
      }
      if (existing) metrics.invalidated++;
      // Eligibility has already selected this match's players. Retain a club at
      // a time so a first visit need not hash, insert and evict one LRU per player.
      const lastClub = this.assessments.get(key, now)?.value;
      const nextClub = new Map<string, PlayerAssessment>();
      let assessmentBytes = 2 * key.length;
      const activeAssessments = new Map<AssessmentPlayer, Adaptations>();
      // Equal rating inputs imply the same role and projected overall at a position.
      // Athlete identity, availability and fitness still participate in the lineup.
      const equivalent = new Map<string, Adaptations>();
      const value = recommendLineup(input, (player, position) => {
        let row = activeAssessments.get(player);
        if (!row) {
          const playerMaterial = materials.get(player)!;
          const cached = lastClub?.get(player.occurrenceId);
          row = cached?.material === playerMaterial ? cached.positions : equivalent.get(playerMaterial) ?? {};
          equivalent.set(playerMaterial, row);
          nextClub.set(player.occurrenceId, { material: playerMaterial, positions: row });
          assessmentBytes += 2 * (player.occurrenceId.length + playerMaterial.length) + 192 + positions.length * 64;
          activeAssessments.set(player, row);
        }
        const found = row[position];
        if (found) {
          metrics.adaptationHits++;
          return found;
        }
        const { projectedOverall, role } = adaptationScore(player, position);
        metrics.adaptations++;
        return row[position] = { projectedOverall, role };
      }, maximumPositionOverall);
      this.assessments.put(key, "", nextClub, assessmentBytes, now);
      metrics.recommendations++;
      this.recommendations.put(key, material, value, 2 * (key.length + material.length + JSON.stringify(value).length), now);
      return value;
    };
  }
}
