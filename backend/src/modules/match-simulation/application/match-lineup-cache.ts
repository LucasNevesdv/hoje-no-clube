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
  private readonly assessments: BoundedMatchCache<Adaptations>;

  constructor(private readonly maxEntries = 256, maxBytes = 8 * 1024 * 1024, ttlMs = 120_000,
    private readonly fingerprint: (material: string) => string = material => material) {
    const adaptationBytes = Math.floor(maxBytes / 4);
    this.recommendations = new BoundedMatchCache(maxEntries, maxBytes - adaptationBytes, ttlMs);
    this.assessments = new BoundedMatchCache(maxEntries * 26, adaptationBytes, ttlMs);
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
      const materials = new Map(input.players.map(player => [player, adaptationMaterial(player)]));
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
      const activeAssessments = new Map<AssessmentPlayer, Adaptations>();
      const value = recommendLineup(input, (player, position) => {
        let row = activeAssessments.get(player);
        if (!row) {
          const playerKey = JSON.stringify([key, player.occurrenceId]);
          const playerMaterial = this.fingerprint(JSON.stringify(materials.get(player)));
          const cached = this.assessments.get(playerKey, now);
          if (cached?.material === playerMaterial) row = cached.value;
          else {
            row = {};
            this.assessments.put(playerKey, playerMaterial, row,
              2 * (playerKey.length + playerMaterial.length) + 192 + positions.length * 64, now);
          }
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
      metrics.recommendations++;
      this.recommendations.put(key, material, value, 2 * (key.length + material.length + JSON.stringify(value).length), now);
      return value;
    };
  }
}
