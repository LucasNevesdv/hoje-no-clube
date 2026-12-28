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
  failed = false,
  activeElapsedMs = 0
) => failed ? 1500 : active(status)
  ? activeElapsedMs < 2000 ? 100 : activeElapsedMs < 10000 ? 250 : 500
  : 1500;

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
  let activeSince: number | null = null;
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
        const now = Date.now();
        if (active(status)) activeSince ??= now;
        else if (!failed) activeSince = null;
        const delay = requested ? 0 : worldTimePollDelayMs(status, failed,
          activeSince === null ? 0 : now - activeSince);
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
const conflictMessage = "O calendário foi atualizado por outra operação. Revise a data atual antes de avançar novamente.";

type WorldTimeJobStatus = NonNullable<WorldTimeState["job"]>["status"];

export function shouldRefreshWorldTimeView(previousDate: string | null, nextDate: string,
  previousStatus: WorldTimeJobStatus | null, nextStatus: WorldTimeJobStatus | null): boolean {
  if (active(nextStatus)) return false;
  return (previousDate !== null && nextDate > previousDate) ||
    (active(previousStatus) && (nextStatus === "completed" || nextStatus === "manual_stop"));
}

export function worldTimeProgressText(input: {
  busy: boolean;
  status: WorldTimeJobStatus | null;
  targetDate: string | null;
  viewRefreshPending: boolean;
}): string | null {
  if (input.viewRefreshPending) return "Dia confirmado. Atualizando calendário e financeiro...";
  if (input.busy) return input.targetDate
    ? `Enviando solicitação para ${civilDate(input.targetDate)}...`
    : "Enviando solicitação de avanço...";
  if (!input.targetDate) return null;
  if (input.status === "accepted")
    return `Avançando para ${civilDate(input.targetDate)}: solicitação aceita, aguardando o worker iniciar.`;
  if (input.status === "running")
    return `Avançando para ${civilDate(input.targetDate)}: processamento do dia em andamento.`;
  if (input.status === "recoverable")
    return `Avançando para ${civilDate(input.targetDate)}: aguardando retomada automática do mesmo job.`;
  return null;
}

export function continueActionDisabled(input: {
  busy: boolean;
  hasPending: boolean;
  hasState: boolean;
  nextMatchBlocked: boolean;
  jobActive: boolean;
  diagnostic: boolean;
  viewRefreshPending: boolean;
  viewRefreshFailed: boolean;
}): boolean {
  return input.busy || input.viewRefreshPending || input.viewRefreshFailed ||
    (!input.hasPending && (!input.hasState || input.nextMatchBlocked || input.jobActive || input.diagnostic));
}

type ContinueResult = { job: WorldTimeState["job"]; noCommitment: boolean; alertsUpdated: boolean };
type ContinueCommand = { key: string; expectedRevision: string; expectedWorldDate: string };
type ContinueSubmission =
  | { kind: "submitted"; result: ContinueResult; latest: WorldTimeState; command: ContinueCommand }
  | { kind: "conflict"; latest: WorldTimeState };

/** Submit one click once; on an ordinary revision conflict, refresh state without replaying it. */
export async function submitContinueOnce(input: {
  command: ContinueCommand;
  post(command: ContinueCommand): Promise<ContinueResult>;
  readState(): Promise<WorldTimeState>;
}): Promise<ContinueSubmission> {
  try {
    const result = await input.post(input.command);
    return { kind: "submitted", result, latest: await input.readState(), command: input.command };
  } catch (cause) {
    if (!(cause instanceof SavesApiError) || cause.code !== "career_changed") throw cause;
    return { kind: "conflict", latest: await input.readState() };
  }
}

export function WorldTimeControls({ saveId, initialWorldDate, onUpdated }: {
  saveId: string; initialWorldDate: string | null; onUpdated(): Promise<void>
}) {
  const [state, setState] = useState<WorldTimeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [submittingTarget, setSubmittingTarget] = useState<string | null>(null);
  const [viewRefreshError, setViewRefreshError] = useState<"career" | "finance" | null>(null);
  const [viewRefreshPending, setViewRefreshPending] = useState(false);
  const [refreshedJobId, setRefreshedJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<ContinueCommand | null>(null);
  const pendingRetry = useRef<{ jobId: string; key: string } | null>(null);
  const refreshSequence = useRef(0);
  const refreshedJobIdRef = useRef<string | null>(null);
  const inFlightJobRefresh = useRef<{ jobId: string; promise: Promise<void> } | null>(null);
  const previousStatus = useRef<WorldTimeJobStatus | null>(null);
  const observedWorldDate = useRef<string | null>(initialWorldDate);
  const observedRevision = useRef<string | null>(null);
  const pollNow = useRef<() => void>(() => undefined);
  const onUpdatedRef = useRef(onUpdated);
  useEffect(() => { onUpdatedRef.current = onUpdated; }, [onUpdated]);
  const refreshView = async (jobId?: string) => {
    if (jobId && refreshedJobIdRef.current === jobId && !viewRefreshError) return;
    if (jobId && inFlightJobRefresh.current?.jobId === jobId) return inFlightJobRefresh.current.promise;
    const sequence = ++refreshSequence.current;
    setViewRefreshPending(true);
    const update = onUpdatedRef.current;
    const work = (async () => {
      try {
        await update();
        if (sequence === refreshSequence.current) {
          setViewRefreshError(null);
          if (jobId) { refreshedJobIdRef.current = jobId; setRefreshedJobId(jobId); }
        }
      } catch (cause) {
        if (sequence === refreshSequence.current)
          setViewRefreshError(cause instanceof Error && cause.message === "finance-refresh-failed" ? "finance" : "career");
      } finally { if (sequence === refreshSequence.current) setViewRefreshPending(false); }
    })();
    if (jobId) inFlightJobRefresh.current = { jobId, promise: work };
    try { await work; }
    finally { if (inFlightJobRefresh.current?.promise === work) inFlightJobRefresh.current = null; }
  };
  useEffect(() => {
    refreshSequence.current += 1;
    refreshedJobIdRef.current = null;
    inFlightJobRefresh.current = null;
    pending.current = null;
    pendingRetry.current = null;
    previousStatus.current = null;
    observedWorldDate.current = initialWorldDate;
    observedRevision.current = null;
    setRefreshedJobId(null);
    setViewRefreshError(null);
    setViewRefreshPending(false);
  }, [saveId]);
  useEffect(() => {
    const scheduler = createWorldTimePollScheduler({ poll: async () => {
      if (stopped) return null;
      try {
        const result = await request<WorldTimeState>(`/saves/${encodeURIComponent(saveId)}/world-time`);
        if (stopped) return null;
        if ((observedWorldDate.current !== null && result.worldDate < observedWorldDate.current) ||
          (observedRevision.current !== null && BigInt(result.revision) < BigInt(observedRevision.current)))
          return previousStatus.current;
        const priorDate = observedWorldDate.current;
        observedWorldDate.current = result.worldDate;
        observedRevision.current = result.revision;
        setState(result); setError(current => current === conflictMessage ? current : null);
        const status = result.job?.status ?? null;
        const needsRefresh = shouldRefreshWorldTimeView(priorDate, result.worldDate, previousStatus.current, status);
        previousStatus.current = status;
        if (needsRefresh) await refreshView(result.job?.id);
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
    if (!state || busy || viewRefreshPending || viewRefreshError || (active(state.job?.status) && !pending.current)) return;
    setBusy(true); setError(null);
    setSubmittingTarget(nextCivilDate(state.worldDate));
    pending.current ??= { key: crypto.randomUUID(), expectedRevision: state.revision, expectedWorldDate: state.worldDate };
    try {
      const submitted = await submitContinueOnce({
        command: pending.current,
        post: command => request<ContinueResult>(`/saves/${encodeURIComponent(saveId)}/world-time/continue`, {
          method: "POST", headers: { "content-type": "application/json", "idempotency-key": command.key },
          body: JSON.stringify({ expectedRevision: command.expectedRevision, expectedWorldDate: command.expectedWorldDate })
        }),
        readState: () => request<WorldTimeState>(`/saves/${encodeURIComponent(saveId)}/world-time`)
      });
      if (submitted.kind === "conflict") {
        setState(submitted.latest);
        pending.current = null;
        setError(conflictMessage);
        previousStatus.current = submitted.latest.job?.status ?? null;
        if (submitted.latest.worldDate !== state.worldDate && submitted.latest.job &&
            (submitted.latest.job.status === "completed" || submitted.latest.job.status === "manual_stop")) {
          await refreshView(submitted.latest.job.id);
        }
        pollNow.current();
        return;
      }
      const { result, latest } = submitted;
      setState(latest);
      pending.current = null;
      const completedImmediately = result.job &&
        (latest.job?.status === "completed" || latest.job?.status === "manual_stop");
      previousStatus.current = latest.job?.status ?? result.job?.status ?? null;
      if (completedImmediately) await refreshView(result.job!.id);
      else if (result.alertsUpdated) await refreshView();
      pollNow.current();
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
  const advancing = busy || jobActive || viewRefreshPending;
  const actionDisabled = continueActionDisabled({
    busy, hasPending, hasState: state !== null,
    nextMatchBlocked: state?.nextMatch !== null && state?.nextMatch !== undefined && state.nextMatch.date <= state.worldDate,
    jobActive, diagnostic: state?.job?.status === "diagnostic",
    viewRefreshPending, viewRefreshFailed: viewRefreshError !== null
  });
  const targetDate = submittingTarget ?? (jobActive || viewRefreshPending
    ? state?.job?.targetDate ?? null : state ? nextCivilDate(state.worldDate) : null);
  const statusText = worldTimeProgressText({ busy, status: state?.job?.status ?? null,
    targetDate, viewRefreshPending }) ??
    (state?.job?.status === "completed" && refreshedJobId === state.job.id && !viewRefreshPending && !viewRefreshError
      ? "Avanço confirmado. Calendário e financeiro atualizados." : null);
  return <section className="career-world-time" aria-label="Calendário da carreira" aria-busy={!state && !error || advancing}>
    <div className="career-world-time-summary">
      <h2>Calendário da carreira</h2>
      {!state && !error && <p role="status">Consultando calendário e próximos compromissos...</p>}
      {state && <p>Próximo dia a processar: {civilDate(nextCivilDate(state.worldDate))}</p>}
      {state && <p>{state.nextCommitment ? `${state.nextCommitment.kind === "match" ? "Próximo jogo" : state.nextCommitment.kind === "finance" ? "Próximo vencimento" : currentAlert ? "Alerta contratual para registrar" : "Próximo alerta contratual"}: ${civilDate(state.nextCommitment.date)}` : "Ainda não há próximo compromisso confirmado."}</p>}
    </div>
    {advancing && targetDate && <div className="career-world-time-progress">
      <p role="status" aria-live="polite">{statusText}</p>
      <div className="career-world-time-progress-track" role="progressbar" aria-label={`Processamento do dia ${civilDate(targetDate)}`} aria-valuetext={statusText ?? "Processamento do dia em andamento."} />
    </div>}
    {statusText && (!advancing || !targetDate) && <p role="status" aria-live="polite">{statusText}</p>}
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
      disabled={actionDisabled}>
      {busy ? "Consultando solicitação" : hasPending ? "Retomar solicitação" : !state && !error ? "Consultando calendário" : active(state?.job?.status) ? "Avançando calendário" : currentAlert ? "Registrar alerta" : "Avançar um dia"}
    </button>
    {state?.job?.status === "recoverable" && <button type="button" className="secondary-button" onClick={() => void retryRecoverable()} disabled={busy}>Tentar novamente</button>}
    {!!state?.contractAlerts.length && <div><h3>Contratos próximos do vencimento</h3><ul>
      {state.contractAlerts.map(alert => <li key={`${alert.occurrenceId}:${alert.endsOn}`}>{alert.name} · até {civilDate(alert.endsOn)}</li>)}
    </ul></div>}
  </section>;
}
