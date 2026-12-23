import { useEffect, useRef, useState } from "react";
import { request, SavesApiError } from "../../api/saves-api.js";

interface WorldTimeState {
  worldDate: string; revision: string;
  nextMatch: { id: string; date: string } | null;
  nextCommitment: { date: string; kind: "match" | "finance" | "contract" } | null;
  job: { id: string; worldDate: string; targetDate: string; status: "accepted" | "running" | "recoverable" | "diagnostic" | "completed" | "manual_stop"; steps: number } | null;
  contractAlerts: Array<{ occurrenceId: string; name: string; thresholdDate: string; endsOn: string }>;
}
const active = (status: NonNullable<WorldTimeState["job"]>["status"] | undefined | null) => status === "accepted" || status === "running" || status === "recoverable";
export const worldTimePollDelayMs = (
  status: NonNullable<WorldTimeState["job"]>["status"] | undefined | null,
  failed = false
) => failed ? 1500 : active(status) ? 250 : 1500;

export function createWorldTimePollScheduler(input: {
  poll(): Promise<NonNullable<WorldTimeState["job"]>["status"] | null>;
  schedule?(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  cancel?(timer: ReturnType<typeof setTimeout>): void;
}) {
  const schedule = input.schedule ?? ((callback, delay) => setTimeout(callback, delay));
  const cancel = input.cancel ?? (timer => clearTimeout(timer));
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let requested = false;
  let stopped = false;
  const queue = (delay: number) => {
    if (stopped) return;
    if (timer) cancel(timer);
    timer = schedule(() => { timer = null; void run(); }, delay);
  };
  const run = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    let status: NonNullable<WorldTimeState["job"]>["status"] | null = null;
    let failed = false;
    try { status = await input.poll(); }
    catch { failed = true; }
    finally {
      inFlight = false;
      if (!stopped) {
        const delay = requested ? 0 : worldTimePollDelayMs(status, failed);
        requested = false;
        queue(delay);
      }
    }
  };
  return {
    start: () => { void run(); },
    requestNow: () => {
      if (stopped) return;
      if (inFlight) { requested = true; return; }
      queue(0);
    },
    stop: () => { stopped = true; requested = false; if (timer) cancel(timer); timer = null; }
  };
}
const civilDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
  ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : value;
const nextCivilDate = (value: string) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

type ContinueResult = { job: WorldTimeState["job"]; noCommitment: boolean; alertsUpdated: boolean };
type ContinueCommand = { key: string; expectedRevision: string };
type ContinueSubmission =
  | { kind: "submitted"; result: ContinueResult; latest: WorldTimeState; command: ContinueCommand }
  | { kind: "adopted"; latest: WorldTimeState };

export function adoptedStateFollowUp(latest: WorldTimeState, attemptedWorldDate: string): {
  trackedStatus: NonNullable<WorldTimeState["job"]>["status"] | null;
  refreshJobId: string | null;
} {
  const job = latest.job;
  return {
    trackedStatus: job && active(job.status) ? job.status : null,
    refreshJobId: job && latest.worldDate !== attemptedWorldDate &&
      (job.status === "completed" || job.status === "manual_stop") ? job.id : null
  };
}

/**
 * A recurring worker may revise a ready save between the polling GET and the
 * click. Retry that stale-revision conflict once, but only while the same day
 * is still current and no other advance is active.
 */
export async function submitContinueWithFreshRevision(input: {
  worldDate: string;
  command: ContinueCommand;
  newKey(): string;
  onRetryCommand?(command: ContinueCommand): void;
  post(command: ContinueCommand): Promise<ContinueResult>;
  readState(): Promise<WorldTimeState>;
}): Promise<ContinueSubmission> {
  try {
    const result = await input.post(input.command);
    return { kind: "submitted", result, latest: await input.readState(), command: input.command };
  } catch (cause) {
    if (!(cause instanceof SavesApiError) || cause.code !== "career_changed") throw cause;
    const latest = await input.readState();
    if (latest.worldDate !== input.worldDate || active(latest.job?.status)) {
      return { kind: "adopted", latest };
    }
    if (latest.revision === input.command.expectedRevision) throw cause;
    const command = { key: input.newKey(), expectedRevision: latest.revision };
    input.onRetryCommand?.(command);
    const result = await input.post(command);
    return { kind: "submitted", result, latest: await input.readState(), command };
  }
}

export function WorldTimeControls({ saveId, onUpdated }: { saveId: string; onUpdated(): Promise<void> }) {
  const [state, setState] = useState<WorldTimeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [submittingTarget, setSubmittingTarget] = useState<string | null>(null);
  const [viewRefreshError, setViewRefreshError] = useState<"career" | "finance" | null>(null);
  const [viewRefreshPending, setViewRefreshPending] = useState(false);
  const [refreshedJobId, setRefreshedJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<{ key: string; expectedRevision: string } | null>(null);
  const pendingRetry = useRef<{ jobId: string; key: string } | null>(null);
  const previousStatus = useRef<string | null>(null);
  const pollNow = useRef<() => void>(() => undefined);
  const onUpdatedRef = useRef(onUpdated);
  useEffect(() => { onUpdatedRef.current = onUpdated; }, [onUpdated]);
  const refreshView = async (jobId?: string) => {
    setViewRefreshPending(true);
    try { await onUpdatedRef.current(); setViewRefreshError(null); if (jobId) setRefreshedJobId(jobId); }
    catch (cause) { setViewRefreshError(cause instanceof Error && cause.message === "finance-refresh-failed" ? "finance" : "career"); }
    finally { setViewRefreshPending(false); }
  };
  useEffect(() => { pending.current = null; pendingRetry.current = null; previousStatus.current = null; setRefreshedJobId(null); }, [saveId]);
  useEffect(() => {
    const scheduler = createWorldTimePollScheduler({ poll: async () => {
      if (stopped) return null;
      try {
        const result = await request<WorldTimeState>(`/saves/${encodeURIComponent(saveId)}/world-time`);
        if (stopped) return null;
        setState(result); setError(null);
        const status = result.job?.status ?? null;
        const completedAfterActive = previousStatus.current && active(previousStatus.current as NonNullable<WorldTimeState["job"]>["status"]) &&
          (status === "completed" || status === "manual_stop");
        previousStatus.current = status;
        if (completedAfterActive && result.job) await refreshView(result.job.id);
        return status;
      } catch (cause) {
        if (!stopped) setError(cause instanceof SavesApiError && cause.code === "network_unavailable"
          ? "Sem conexão. Tente consultar novamente." : "Não foi possível consultar o calendário.");
        throw cause;
      }
    }});
    let stopped = false;
    pollNow.current = scheduler.requestNow;
    scheduler.start();
    return () => { stopped = true; scheduler.stop(); pollNow.current = () => undefined; };
  }, [saveId]);
  const continueCareer = async () => {
    if (!state || busy || (active(state.job?.status) && !pending.current)) return;
    setBusy(true); setError(null);
    setSubmittingTarget(nextCivilDate(state.worldDate));
    pending.current ??= { key: crypto.randomUUID(), expectedRevision: state.revision };
    try {
      const submitted = await submitContinueWithFreshRevision({
        worldDate: state.worldDate, command: pending.current, newKey: () => crypto.randomUUID(),
        onRetryCommand: command => { pending.current = command; },
        post: command => request<ContinueResult>(`/saves/${encodeURIComponent(saveId)}/world-time/continue`, {
          method: "POST", headers: { "content-type": "application/json", "idempotency-key": command.key },
          body: JSON.stringify({ expectedRevision: command.expectedRevision })
        }),
        readState: () => request<WorldTimeState>(`/saves/${encodeURIComponent(saveId)}/world-time`)
      });
      if (submitted.kind === "adopted") {
        setState(submitted.latest);
        pending.current = null;
        const followUp = adoptedStateFollowUp(submitted.latest, state.worldDate);
        previousStatus.current = followUp.trackedStatus;
        if (followUp.refreshJobId) await refreshView(followUp.refreshJobId);
        return;
      }
      const { result, latest } = submitted;
      pending.current = submitted.command;
      if (result.job && active(result.job.status)) previousStatus.current = result.job.status;
      setState(latest);
      pollNow.current();
      pending.current = null;
      if (result.alertsUpdated) await refreshView();
      if (result.job && (latest.job?.status === "completed" || latest.job?.status === "manual_stop")) {
        pending.current = null; await refreshView(result.job.id);
      }
    } catch (cause) {
      if (cause instanceof SavesApiError && cause.code === "network_unavailable") setError("A resposta não chegou. Tente novamente para recuperar o mesmo avanço.");
      else { pending.current = null; setError("O calendário mudou ou a solicitação não pôde começar. Atualize e tente novamente."); }
    } finally { setBusy(false); setSubmittingTarget(null); }
  };
  const retryRecoverable = async () => {
    if (busy || state?.job?.status !== "recoverable") return;
    setBusy(true); setError(null);
    if (pendingRetry.current?.jobId !== state.job.id) pendingRetry.current = { jobId: state.job.id, key: crypto.randomUUID() };
    setSubmittingTarget(state.job.targetDate);
    try {
      await request(`/saves/${encodeURIComponent(saveId)}/world-time/jobs/${encodeURIComponent(pendingRetry.current.jobId)}/retry`, {
        method: "POST", headers: { "idempotency-key": pendingRetry.current.key }
      });
      const latest = await request<WorldTimeState>(`/saves/${encodeURIComponent(saveId)}/world-time`);
      setState(latest);
      pollNow.current();
      pendingRetry.current = null;
    } catch (cause) {
      if (cause instanceof SavesApiError && cause.code === "network_unavailable") setError("A resposta não chegou. Tente novamente para retomar o mesmo avanço.");
      else { pendingRetry.current = null; setError("Não foi possível retomar este avanço. Atualize o calendário para conferir o estado."); }
    } finally { setBusy(false); setSubmittingTarget(null); }
  };
  const currentAlert = state?.nextCommitment?.kind === "contract" && state.nextCommitment.date === state.worldDate;
  const hasPending = pending.current !== null;
  const jobActive = !!state?.job && active(state.job.status);
  const advancing = busy || jobActive;
  const targetDate = submittingTarget ?? (jobActive ? state.job!.targetDate : state ? nextCivilDate(state.worldDate) : null);
  const statusText = busy && targetDate
    ? `Avançando para ${civilDate(targetDate)}...`
    : state?.job?.status === "recoverable"
      ? `O avanço para ${civilDate(state.job.targetDate)} será retomado automaticamente.`
      : jobActive && targetDate
        ? `Avançando para ${civilDate(targetDate)}...`
          : state?.job?.status === "completed" && refreshedJobId === state.job.id && !viewRefreshPending && !viewRefreshError
            ? "Avanço confirmado. Calendário e financeiro atualizados."
            : state?.job?.status === "completed" && refreshedJobId !== state.job.id && viewRefreshPending
              ? "Dia confirmado. Atualizando calendário e financeiro..."
            : null;
  return <section className="career-world-time" aria-label="Calendário da carreira" aria-busy={!state && !error || advancing}>
    <h2>Calendário da carreira</h2>
    {!state && !error && <p role="status">Consultando calendário e próximos compromissos...</p>}
    {state && <p>Próximo dia a processar: {civilDate(nextCivilDate(state.worldDate))}</p>}
    {state && <p>{state.nextCommitment ? `${state.nextCommitment.kind === "match" ? "Próximo jogo" : state.nextCommitment.kind === "finance" ? "Próximo vencimento" : currentAlert ? "Alerta contratual para registrar" : "Próximo alerta contratual"}: ${civilDate(state.nextCommitment.date)}` : "Ainda não há próximo compromisso confirmado."}</p>}
    {advancing && targetDate && <div className="career-world-time-progress">
      <p role="status" aria-live="polite">{statusText}</p>
      <div className="career-world-time-progress-track" role="progressbar" aria-label={`Processamento do dia ${civilDate(targetDate)}`} aria-valuetext="Processamento em andamento" />
    </div>}
    {!advancing && statusText && <p role="status" aria-live="polite">{statusText}</p>}
    {state?.job?.status === "manual_stop" && <p role="status">Próximo jogo alcançado. Confirme sua escalação antes de iniciar a partida.</p>}
    {state?.job?.status === "diagnostic" && <p role="alert">O avanço precisa de conferência. Os dados confirmados foram preservados.</p>}
    {error && <p role="alert">{error}</p>}
    {viewRefreshError && <p role="alert">{viewRefreshError === "finance"
      ? "O dia foi confirmado, mas o financeiro não respondeu. Atualize o extrato sem repetir o avanço."
      : "O dia foi confirmado, mas os dados da carreira não atualizaram. Tente atualizar sem repetir o avanço."}</p>}
    {viewRefreshError && <button type="button" className="secondary-button" onClick={() => void refreshView(state?.job?.id)}>
      {viewRefreshError === "finance" ? "Atualizar financeiro" : "Atualizar dados da carreira"}
    </button>}
    <button type="button" className="primary-button" onClick={() => void continueCareer()}
      disabled={busy || (!hasPending && (!state ||
        (state.nextMatch !== null && state.nextMatch.date <= state.worldDate) ||
        active(state?.job?.status) || state?.job?.status === "diagnostic"))}>
      {busy ? "Consultando solicitação" : hasPending ? "Retomar solicitação" : !state && !error ? "Consultando calendário" : active(state?.job?.status) ? "Avançando calendário" : currentAlert ? "Registrar alerta" : "Avançar um dia"}
    </button>
    {state?.job?.status === "recoverable" && <button type="button" className="secondary-button" onClick={() => void retryRecoverable()} disabled={busy}>Tentar novamente</button>}
    {!!state?.contractAlerts.length && <div><h3>Contratos próximos do vencimento</h3><ul>
      {state.contractAlerts.map(alert => <li key={`${alert.occurrenceId}:${alert.endsOn}`}>{alert.name} · até {civilDate(alert.endsOn)}</li>)}
    </ul></div>}
  </section>;
}
