import { describe, expect, it, vi } from "vitest";
import { SavesApiError } from "../../src/api/saves-api.js";
import { adoptedStateFollowUp, createWorldTimePollScheduler, submitContinueWithFreshRevision, worldTimePollDelayMs } from "../../src/features/home/world-time-controls.js";

type WorldTimeState = Awaited<ReturnType<Parameters<typeof submitContinueWithFreshRevision>[0]["readState"]>>;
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
  it.each(["accepted", "running", "recoverable"] as const)("polls active %s jobs with a bounded short delay", status => {
    expect(worldTimePollDelayMs(status)).toBe(250);
  });

  it.each([null, "completed", "manual_stop", "diagnostic"] as const)("keeps idle cadence for %s jobs", status => {
    expect(worldTimePollDelayMs(status)).toBe(1500);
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

  it("refetches and retries once with a fresh key and revision while preserving one-day advancement", async () => {
    const post = vi.fn()
      .mockRejectedValueOnce(new SavesApiError("career_changed", 409))
      .mockResolvedValueOnce(accepted);
    const retryCommand = vi.fn();
    const readState = vi.fn().mockResolvedValueOnce(state()).mockResolvedValueOnce(state({ job: accepted.job }));
    const result = await submitContinueWithFreshRevision({
      worldDate: "2027-07-01", command: { key: "poll-key", expectedRevision: "50" },
      newKey: () => "fresh-key", onRetryCommand: retryCommand, post, readState
    });

    expect(result.kind).toBe("submitted");
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls).toEqual([[{ key: "poll-key", expectedRevision: "50" }], [{ key: "fresh-key", expectedRevision: "51" }]]);
    expect(readState).toHaveBeenCalledTimes(2);
    expect(retryCommand).toHaveBeenCalledWith({ key: "fresh-key", expectedRevision: "51" });
    expect(result.latest.job?.targetDate).toBe("2027-07-02");
  });

  it.each([
    ["the day already advanced", state({ worldDate: "2027-07-02", revision: "51" })],
    ["another worker owns an active job", state({ revision: "51", job: accepted.job })]
  ])("adopts current state without a second POST when %s", async (_reason, latest) => {
    const post = vi.fn().mockRejectedValueOnce(new SavesApiError("career_changed", 409));
    const readState = vi.fn().mockResolvedValueOnce(latest);
    const result = await submitContinueWithFreshRevision({
      worldDate: "2027-07-01", command: { key: "poll-key", expectedRevision: "50" },
      newKey: () => "must-not-be-used", post, readState
    });

    expect(result).toEqual({ kind: "adopted", latest });
    expect(post).toHaveBeenCalledTimes(1);
    expect(readState).toHaveBeenCalledTimes(1);
  });

  it("does not retry a career_changed response when refetch shows no revision change", async () => {
    const post = vi.fn().mockRejectedValue(new SavesApiError("career_changed", 409));
    const readState = vi.fn().mockResolvedValue(state({ revision: "50" }));
    await expect(submitContinueWithFreshRevision({
      worldDate: "2027-07-01", command: { key: "poll-key", expectedRevision: "50" },
      newKey: () => "must-not-be-used", post, readState
    })).rejects.toMatchObject({ code: "career_changed" });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("tracks an adopted active job so the poll can refresh views after completion", () => {
    const latest = state({ job: { ...accepted.job, status: "running" } });
    expect(adoptedStateFollowUp(latest, "2027-07-01")).toEqual({ trackedStatus: "running", refreshJobId: null });
  });

  it.each(["completed", "manual_stop"] as const)("refreshes views when an adopted job has already reached %s", status => {
    const latest = state({ worldDate: "2027-07-02", job: { ...accepted.job, status } });
    expect(adoptedStateFollowUp(latest, "2027-07-01")).toEqual({ trackedStatus: null, refreshJobId: "job-1" });
  });
});
