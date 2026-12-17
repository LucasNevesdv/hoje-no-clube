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
const civilDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
  ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : value;

export function WorldTimeControls({ saveId, saveWorldDate, saveRevision, onUpdated }: {
  saveId: string; saveWorldDate: string | null; saveRevision: string; onUpdated(): void;
}) {
  const [state, setState] = useState<WorldTimeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<{ key: string; expectedRevision: string } | null>(null);
  const previousStatus = useRef<string | null>(null);
  useEffect(() => { pending.current = null; previousStatus.current = null; }, [saveId]);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = async () => {
      try {
        const result = await request<WorldTimeState>(`/saves/${encodeURIComponent(saveId)}/world-time`);
        if (cancelled) return;
        setState(result); setError(null);
        const status = result.job?.status ?? null;
        const hadActiveJob = active(previousStatus.current as NonNullable<WorldTimeState["job"]>["status"] | null);
        const saveIsBehind = (saveWorldDate !== null && result.worldDate > saveWorldDate) ||
          BigInt(result.revision) > BigInt(saveRevision);
        previousStatus.current = status;
        // The detail may have loaded before the first calendar request saw the job finish.
        if ((status === "completed" || status === "manual_stop") && (hadActiveJob || saveIsBehind)) onUpdated();
      } catch (cause) {
        if (!cancelled) setError(cause instanceof SavesApiError && cause.code === "network_unavailable"
          ? "Sem conexão. Tente consultar novamente." : "Não foi possível consultar o calendário.");
      } finally { if (!cancelled) timer = setTimeout(refresh, 1500); }
    };
    void refresh();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [saveId, saveWorldDate, saveRevision, onUpdated]);
  const continueCareer = async () => {
    if (!state || busy || (active(state.job?.status) && !pending.current)) return;
    setBusy(true); setError(null);
    pending.current ??= { key: crypto.randomUUID(), expectedRevision: state.revision };
    try {
      const result = await request<{ job: WorldTimeState["job"]; noCommitment: boolean; alertsUpdated: boolean }>(`/saves/${encodeURIComponent(saveId)}/world-time/continue`, {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": pending.current.key },
        body: JSON.stringify({ expectedRevision: pending.current.expectedRevision })
      });
      if (result.job && active(result.job.status)) previousStatus.current = result.job.status;
      const latest = await request<WorldTimeState>(`/saves/${encodeURIComponent(saveId)}/world-time`);
      setState(latest);
      pending.current = null;
      if (result.alertsUpdated) onUpdated();
      if (result.job && (latest.job?.status === "completed" || latest.job?.status === "manual_stop")) {
        pending.current = null; onUpdated();
      }
    } catch (cause) {
      if (cause instanceof SavesApiError && cause.code === "network_unavailable") setError("A resposta não chegou. Tente novamente para recuperar o mesmo avanço.");
      else { pending.current = null; setError("O calendário mudou ou a solicitação não pôde começar. Atualize e tente novamente."); }
    } finally { setBusy(false); }
  };
  const currentAlert = state?.nextCommitment?.kind === "contract" && state.nextCommitment.date === state.worldDate;
  const hasPending = pending.current !== null;
  return <section className="career-world-time" aria-label="Calendário da carreira" aria-busy={!state && !error}>
    <h2>Calendário da carreira</h2>
    {!state && !error && <p role="status">Consultando calendário e próximos compromissos...</p>}
    {state && <p>{state.nextCommitment ? `${state.nextCommitment.kind === "match" ? "Próximo jogo" : state.nextCommitment.kind === "finance" ? "Próximo vencimento" : currentAlert ? "Alerta contratual para registrar" : "Próximo alerta contratual"}: ${civilDate(state.nextCommitment.date)}` : "Ainda não há próximo compromisso confirmado."}</p>}
    {state?.job && active(state.job.status) && <p role="status">Avançando calendário · dia confirmado {civilDate(state.job.worldDate)}</p>}
    {state?.job?.status === "manual_stop" && <p role="status">Próximo jogo alcançado. Confirme sua escalação antes de iniciar a partida.</p>}
    {state?.job?.status === "completed" && <p role="status">Sua carreira foi atualizada.</p>}
    {state?.job?.status === "diagnostic" && <p role="alert">O avanço precisa de conferência. Os dados confirmados foram preservados.</p>}
    {error && <p role="alert">{error}</p>}
    <button type="button" className="primary-button" onClick={() => void continueCareer()}
      disabled={busy || (!hasPending && (!state?.nextCommitment ||
        (state.nextCommitment.kind === "match" && state.nextCommitment.date <= state.worldDate) ||
        active(state?.job?.status) || state?.job?.status === "diagnostic"))}>
      {busy ? "Consultando solicitação" : hasPending ? "Retomar solicitação" : !state && !error ? "Consultando calendário" : active(state?.job?.status) ? "Avançando calendário" : currentAlert ? "Registrar alerta" : "Continuar"}
    </button>
    {!!state?.contractAlerts.length && <div><h3>Contratos próximos do vencimento</h3><ul>
      {state.contractAlerts.map(alert => <li key={`${alert.occurrenceId}:${alert.endsOn}`}>{alert.name} · até {civilDate(alert.endsOn)}</li>)}
    </ul></div>}
  </section>;
}
