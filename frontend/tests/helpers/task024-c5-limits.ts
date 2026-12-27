export function task024LimitMs(phase: string, closingEffects: number,
  dailyLimitMs = 1_500, boundaryLimitMs = 10_000): number {
  return closingEffects > 0 && (phase.startsWith('rollover_') || phase.startsWith('month_end_'))
    ? boundaryLimitMs : dailyLimitMs;
}

export function task024WithinLimit(elapsedMs: number, phase: string, closingEffects: number,
  dailyLimitMs = 1_500, boundaryLimitMs = 10_000): boolean {
  return Number.isFinite(elapsedMs) &&
    elapsedMs <= task024LimitMs(phase, closingEffects, dailyLimitMs, boundaryLimitMs);
}
