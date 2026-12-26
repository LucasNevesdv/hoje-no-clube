import { describe, expect, it, vi } from "vitest";
import { SavesApiError } from "../../src/api/saves-api.js";
import { continueActionDisabled, createWorldTimePollScheduler, shouldRefreshWorldTimeView,
  submitContinueOnce, worldTimePollDelayMs, worldTimeProgressText } from "../../src/features/home/world-time-controls.js";

type WorldTimeState = Awaited<ReturnType<Parameters<typeof submitContinueOnce>[0]["readState"]>>;
const state = (overrides: Partial<WorldTimeState> = {}): WorldTimeState => ({
  worldDate: "2027-07-01",
  revision: "51",
  nextMatch: null,
  nextCommitment: null,
  job: null,
  contractAlerts: [],
  ...overrides
});
const accepted = { job: { id: "job-1", worldDate: "2027-07-01", targetDate: "2027-07-02", status: "accepted" as const, steps: 0 }, noCommitment: false, alertsUpdated: false };

describe("world-time stale revision recovery", () => {
  it("blocks another advance while confirmed career data is refreshing or failed to refresh", () => {
    const available = { busy: false, hasPending: false, hasState: true, nextMatchBlocked: false,
      jobActive: false, diagnostic: false, viewRefreshPending: false, viewRefreshFailed: false };
    expect(continueActionDisabled(available)).toBe(false);
    expect(continueActionDisabled({ ...available, viewRefreshPending: true })).toBe(true);
    expect(continueActionDisabled({ ...available, viewRefreshFailed: true })).toBe(true);
  });
  it("announces the real world-advance stages without inventing a percentage", () => {
    const targetDate = "2027-07-02";
    expect(worldTimeProgressText({ busy: true, status: null, targetDate, viewRefreshPending: false }))
      .toBe("Enviando solicitação para 02/07/2027...");
    expect(worldTimeProgressText({ busy: false, status: "accepted", targetDate, viewRefreshPending: false }))
      .toBe("Avançando para 02/07/2027: solicitação aceita, aguardando o worker iniciar.");
    expect(worldTimeProgressText({ busy: false, status: "running", targetDate, viewRefreshPending: false }))
      .toBe("Avançando para 02/07/2027: processamento do dia em andamento.");
    expect(worldTimeProgressText({ busy: false, status: "recoverable", targetDate, viewRefreshPending: false }))
      .toBe("Avançando para 02/07/2027: aguardando retomada automática do mesmo job.");
    expect(worldTimeProgressText({ busy: false, status: "completed", targetDate, viewRefreshPending: true }))
      .toBe("Dia confirmado. Atualizando calendário e financeiro...");
    expect(worldTimeProgressText({ busy: false, status: "completed", targetDate: null, viewRefreshPending: false }))
      .toBeNull();
  });

  it.each(["accepted", "running", "recoverable"] as const)("polls active %s jobs with a bounded short delay", status => {
    expect(worldTimePollDelayMs(status)).toBe(100);
    expect(worldTimePollDelayMs(status, false, 2000)).toBe(250);
    expect(worldTimePollDelayMs(status, false, 10000)).toBe(500);
  });

  it.each([null, "completed", "manual_stop", "diagnostic"] as const)("keeps idle cadence for %s jobs", status => {
    expect(worldTimePollDelayMs(status)).toBe(1500);
  });

  it('refreshes an observer when another tab finishes between idle polls', () => {
    expect(shouldRefreshWorldTimeView('2027-07-01','2027-07-02','completed','completed')).toBe(true);
    expect(shouldRefreshWorldTimeView('2027-07-01','2027-07-01','completed','completed')).toBe(false);
    expect(shouldRefreshWorldTimeView('2027-07-01','2027-07-02','completed','running')).toBe(false);
    expect(shouldRefreshWorldTimeView('2027-07-01','2027-07-01','running','completed')).toBe(true);
  });

  it("backs off a failed active-job fetch to the idle cadence", async () => {
    vi.useFakeTimers();
    const poll = vi.fn().mockRejectedValueOnce(new Error("temporary network failure")).mockResolvedValue(null);
    const scheduler = createWorldTimePollScheduler({ poll });
    scheduler.start();
    expect(poll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1499);
    expect(poll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(poll).toHaveBeenCalledTimes(2);
    scheduler.stop();
    vi.useRealTimers();
  });

  it("coalesces immediate requests while a poll is in flight and never overlaps", async () => {
    vi.useFakeTimers();
    let resolveFirst!: (status: "running") => void;
    let concurrent = 0;
    let maxConcurrent = 0;
    const poll = vi.fn(async () => {
      concurrent++;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      if (poll.mock.calls.length === 1)
        await new Promise<void>(resolve => { resolveFirst = () => resolve(); });
      concurrent--;
      return "running" as const;
    });
    const scheduler = createWorldTimePollScheduler({ poll });
    scheduler.start();
    scheduler.requestNow();
    scheduler.requestNow();
    expect(poll).toHaveBeenCalledTimes(1);
    resolveFirst("running");
    await vi.advanceTimersByTimeAsync(0);
    expect(poll).toHaveBeenCalledTimes(2);
    expect(maxConcurrent).toBe(1);
    scheduler.stop();
    vi.useRealTimers();
  });

  it("refreshes the calendar after career_changed and never sends a second POST", async () => {
    const post = vi.fn().mockRejectedValueOnce(new SavesApiError("career_changed", 409));
    const latest = state({ revision: "51", job: accepted.job });
    const readState = vi.fn().mockResolvedValueOnce(latest);
    const result = await submitContinueOnce({
      command: { key: "poll-key", expectedRevision: "50", expectedWorldDate: "2027-07-01" }, post, readState
    });

    expect(result).toEqual({ kind: "conflict", latest });
    expect(post).toHaveBeenCalledTimes(1);
    expect(readState).toHaveBeenCalledTimes(1);
  });

  it("submits a successful click once and reads the resulting state", async () => {
    const post = vi.fn().mockResolvedValue(accepted);
    const latest = state({ job: accepted.job });
    const readState = vi.fn().mockResolvedValue(latest);
    const command = { key: "poll-key", expectedRevision: "50", expectedWorldDate: "2027-07-01" };
    const result = await submitContinueOnce({ command, post, readState });
    expect(result).toEqual({ kind: "submitted", result: accepted, latest, command });
    expect(post).toHaveBeenCalledTimes(1);
    expect(readState).toHaveBeenCalledTimes(1);
  });
});
