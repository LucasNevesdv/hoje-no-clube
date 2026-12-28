import { useEffect, useRef, useState } from "react";
import { request, SavesApiError, type SaveView } from "../../api/saves-api.js";
import type { SportsContext } from "./sports-contract.js";
export type {
  CalendarResponse, CompetitionsResponse, EditionResponse, MatchResponse, SportsClub, SportsCompetition,
  SportsMatch, SportsStanding, SportsSummary, SportsTie
} from "./sports-contract.js";

interface ResponseWithContext { context: SportsContext }
interface Result<T> { key: string; queryKey: string; data?: T; error?: string }

export function useSports<T extends ResponseWithContext>(save: SaveView, path: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<T>>();
  const epoch = useRef<{ identity: string; endpoint: string; value: string }>(null);
  const identity = [save.id, save.club.id, save.catalogVersion, save.worldDate, save.revision].join("|");
  const queryKey = identity + "|" + path;
  const key = queryKey + "|" + attempt;

  useEffect(() => {
    function focus() { if (document.visibilityState === "visible") setAttempt(value => value + 1); }
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const url = "/saves/" + encodeURIComponent(save.id) + "/world/" + path;
    const endpoint = path.split("?")[0]!;
    const saved = epoch.current;
    const entry = saved?.identity === identity && saved.endpoint === endpoint ? saved.value : undefined;
    const pagination = /[?&](?:page|pendingPage)=/.test(path);
    const token = pagination ? entry : undefined;
    const run = (snapshot?: string) => request<T>(url + (snapshot ? (url.includes("?") ? "&" : "?") + "snapshot=" + snapshot : ""),
      { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]) });
    void (async () => {
      try {
        let data: T;
        try { data = await run(token); }
        catch (error) {
          if (!token || !(error instanceof SavesApiError) || error.code !== "sports_snapshot_changed") throw error;
          data = await run();
        }
        if (controller.signal.aborted || data.context.saveId !== save.id || data.context.catalogVersion !== save.catalogVersion) return;
        if (save.revision && BigInt(data.context.saveRevision) < BigInt(save.revision)) {
          setResult({ key, queryKey, error: "Os dados esportivos foram atualizados. Consulte novamente." });
          return;
        }
        epoch.current = { identity, endpoint, value: data.context.snapshot };
        setResult({ key, queryKey, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key, queryKey, error: message(error) });
      }
    })();
    return () => controller.abort();
  }, [identity,key,path,queryKey,save.catalogVersion,save.id,save.revision]);
  return { data: result?.queryKey === queryKey ? result.data : undefined, error: result?.key === key ? result.error : undefined,
    retry: () => setAttempt(value => value + 1) };
}

function message(error: unknown) {
  if (error instanceof SavesApiError) {
    if (error.code === "career_calendar_processing") return "O calendário está sendo processado. Consulte novamente após o avanço.";
    if (error.code === "sports_edition_not_found") return "Esta edição está indisponível nesta carreira.";
    if (error.code === "sports_match_not_found") return "Esta partida está indisponível nesta carreira.";
    if (error.code === "invalid_sports_filter") return "O filtro selecionado não está disponível nesta edição.";
  }
  return "Não foi possível consultar os dados esportivos.";
}
