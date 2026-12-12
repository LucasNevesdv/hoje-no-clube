import { loadCrestIndex } from "../../api/crest-api.js";
import { useEffect, useState } from "react";
import { resolveCrest, type CrestReference } from "./crest-index.js";
import "./club-crest.css";

interface ClubCrestProps { catalogVersion: string | null; clubId: string; name: string; size?: number; standalone?: boolean }
export function ClubCrest({ catalogVersion, clubId, name, size = 40, standalone = false }: ClubCrestProps) {
  const identity = `${catalogVersion}:${clubId}`;
  const [state, setState] = useState<{ identity: string; reference: CrestReference | { status: "error"; url: null } } | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    if (!catalogVersion) return;
    loadCrestIndex(catalogVersion).then(index => {
      if (current) setState({ identity, reference: index ? resolveCrest(index, catalogVersion, clubId) : { status: "unmapped", url: null } });
    }).catch(() => { if (current) setState({ identity, reference: {status:"error",url:null} }); });
    return () => { current = false; };
  }, [identity, catalogVersion, clubId]);
  const reference = state?.identity === identity ? state.reference : null;
  const url = reference?.url ?? null;
  const status = url && failedUrl === url ? "error" : reference?.status ?? "loading";
  const words = name.trim().split(/\s+/);
  const monogram = (words.length > 1 ? `${words[0][0]}${words.at(-1)![0]}` : name.slice(0,2)).toLocaleUpperCase("pt-BR");
  return <span className="club-crest" data-club-id={clubId} data-crest-status={status}
    style={{width:`var(--crest-size, ${size}px)`,height:`var(--crest-size, ${size}px)`}} role={standalone ? "img" : undefined} aria-label={standalone ? name : undefined} aria-hidden={!standalone}>
    {status === "available" && url ? <img key={url} src={url} alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => setFailedUrl(url)} />
      : <span className="club-crest-neutral">{monogram || "FC"}</span>}
  </span>;
}
