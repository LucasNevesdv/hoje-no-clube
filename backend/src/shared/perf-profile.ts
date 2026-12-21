import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { AsyncLocalStorage } from "node:async_hooks";

type Sample = { calls: number; totalMs: number; maxMs: number; rows: number };
const file = process.env.FUTEBAS_PERF_PROFILE_FILE;
const samples = new Map<string, Sample>();
const stages = new AsyncLocalStorage<string>();

export async function profile<T>(name: string, action: () => Promise<T>, rows = 0): Promise<T> {
  if (!file) return action();
  const start = performance.now();
  const label = name.startsWith("uow.") ? `${name}:${stages.getStore() ?? "other"}` : name;
  const run = () => name.startsWith("worker.") || name.startsWith("world.") ? stages.run(name, action) : action();
  try { return await run(); }
  finally {
    const elapsed = performance.now() - start;
    const sample = samples.get(label) ?? { calls: 0, totalMs: 0, maxMs: 0, rows: 0 };
    sample.calls += 1;
    sample.totalMs += elapsed;
    sample.maxMs = Math.max(sample.maxMs, elapsed);
    sample.rows += rows;
    samples.set(label, sample);
  }
}

export function flushProfile(): void {
  if (!file) return;
  writeFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), note: "Inclusive timings; nested labels must not be summed", samples: Object.fromEntries(samples) }, null, 2)}\n`, { flag: "wx" });
}
