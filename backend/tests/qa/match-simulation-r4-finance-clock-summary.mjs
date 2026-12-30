import assert from "node:assert/strict";
import console from "node:console";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const [directory, label, head, port, output] = process.argv.slice(2);
assert.match(label, /^r4-[a-z0-9-]+$/);
assert.match(head, /^[a-f0-9]{40}$/);
assert(["55457", "55458", "55462"].includes(port));
function file(suffix) {
  const content = readFileSync(join(directory, `clock-${label}-${suffix}`));
  return content[0] === 0xff && content[1] === 0xfe ? content.toString("utf16le", 2) : content.toString("utf8");
}
const browser = JSON.parse(file("browser.json"));
const runner = file("browser.log");
const worker = file("worker.ndjson");
assert(/HTTP 5xx no backend: 0 esperado\(s\), 0 inesperado\(s\)\./.test(runner), "Monitor HTTP sem confirmação de zero 5xx");
assert(browser.samples.length > 0);

function byJob(log, marker) {
  const output = new Map();
  for (const line of log.split(/\r?\n/)) {
    const offset = line.indexOf(marker + " ");
    if (offset === -1) continue;
    const event = JSON.parse(line.slice(offset + marker.length + 1));
    output.set(event.jobId, event);
  }
  return output;
}

const accepted = byJob(runner, "FUTEBAS_C5_JOB_ACCEPTED");
const claims = byJob(worker, "FUTEBAS_C5_CLAIM_END");
const commits = byJob(worker, "FUTEBAS_C5_ATOMIC_END");
const details = byJob(worker, "FUTEBAS_C5_DAY_COMMIT");
const elapsed = (start, end) => Date.parse(end) - Date.parse(start);
const stageEvents = marker => worker.split(/\r?\n/).filter(line => line.startsWith(marker + " "))
  .map(line => JSON.parse(line.slice(marker.length + 1)));
const signals = stageEvents("FUTEBAS_C5_QUEUE_SIGNAL");
const phases = stageEvents("FUTEBAS_C5_PHASE_END");
function describeQueue(acceptance, claim) {
  if (!signals.length) return undefined;
  const request = Date.parse(acceptance.requestStartedAt);
  const acceptedAt = Date.parse(acceptance.acceptedAt);
  const claimedAt = Date.parse(claim.startedAt);
  // Notifications are deliberately anonymous. Report every observed signal in the
  // request window rather than attributing an unrelated wake to this job.
  return {
    listenerReady: signals.some(signal => signal.event === "listening" && Date.parse(signal.at) <= request),
    notifications: signals.filter(signal => signal.event === "notification" &&
      Date.parse(signal.at) >= request && Date.parse(signal.at) <= claimedAt)
      .map(signal => ({ afterApiMs: Date.parse(signal.at) - acceptedAt, busy: signal.busy })),
    phasesDuringWait: phases.flatMap(phase => {
      const overlap = Math.min(claimedAt, Date.parse(phase.endedAt)) - Math.max(acceptedAt, Date.parse(phase.startedAt));
      return overlap > 0 ? [{ phase: phase.phase, overlapMs: overlap }] : [];
    })
  };
}
const rows = browser.samples.map(sample => {
  const acceptance = accepted.get(sample.jobId), claim = claims.get(sample.jobId);
  const transaction = commits.get(sample.jobId), finance = details.get(sample.jobId);
  assert(acceptance && claim && transaction?.dayCommitted && finance);
  assert.equal(transaction.date, sample.date);
  assert.equal(finance.date, sample.date);
  assert.equal(sample.status, 202);
  assert.equal(sample.display.date, sample.date);
  assert(sample.fullMs !== null);
  const publicSample = { ...sample };
  delete publicSample.jobId;
  const apiToClaimStartMs = elapsed(acceptance.acceptedAt, claim.startedAt);
  const apiToTransactionStartMs = elapsed(acceptance.acceptedAt, transaction.startedAt);
  const requestToClaimStartMs = elapsed(acceptance.requestStartedAt, claim.startedAt);
  assert(requestToClaimStartMs >= 0);
  const instrumentedMs = finance.readMs + finance.calculationMs + finance.writeMs;
  const paired = sample.combinedMs ?? sample.fullMs;
  return { ...publicSample, endToEndMs: paired,
    apiRequestMs: acceptance.requestMs, requestToClaimStartMs, apiToClaimStartMs, apiToTransactionStartMs,
    queue: describeQueue(acceptance, claim),
    browserAcceptedToCentralMs: sample.acceptedMs === null ? null : sample.fullMs - sample.acceptedMs,
    claimMs: claim.claimMs, transactionMs: transaction.totalMs, commitMs: transaction.commitMs,
    readMs: finance.readMs, calculationMs: finance.calculationMs, writeMs: finance.writeMs,
    instrumentedNonOverlappingMs: instrumentedMs, transactionResidualMs: transaction.totalMs - transaction.commitMs - instrumentedMs,
    readStages: finance.readStages, calculationStages: finance.calculationStages, writeStages: finance.writeStages };
});
const summary = { head, source: label, port: Number(port), catalog: browser.catalogVersion,
  chromium: "Playwright chromium", http5xx: 0, samples: rows };
writeFileSync(output, JSON.stringify(summary, null, 2) + "\n", { flag: "wx" });
console.info(JSON.stringify({ label, count: rows.length, http5xx: 0 }));
