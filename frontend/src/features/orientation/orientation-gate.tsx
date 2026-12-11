import { useEffect, useRef, useState, type ReactNode } from "react";

interface OrientationGateProps {
  children: ReactNode;
}

function phoneNeedsLandscape(): boolean {
  if (typeof window === "undefined") return false;
  const portrait = window.matchMedia("(orientation: portrait)").matches;
  const narrowViewport = window.matchMedia("(max-width: 900px)").matches;
  const touchDevice = navigator.maxTouchPoints > 0;
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const noHover = window.matchMedia("(hover: none)").matches;
  const phoneSizedScreen = Math.min(window.screen.width, window.screen.height) <= 900
    && Math.max(window.screen.width, window.screen.height) <= 1400;

  return portrait && narrowViewport && phoneSizedScreen && touchDevice && (coarsePointer || noHover);
}

export function OrientationGate({ children }: OrientationGateProps) {
  const [blocked, setBlocked] = useState(phoneNeedsLandscape);
  const blockedRef = useRef(blocked);
  const contentRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const update = () => {
      const nextBlocked = phoneNeedsLandscape();
      if (nextBlocked && !blockedRef.current) {
        const active = document.activeElement;
        if (active instanceof HTMLElement && contentRef.current?.contains(active)) previousFocus.current = active;
      }
      blockedRef.current = nextBlocked;
      setBlocked(nextBlocked);
    };
    const queries = ["(orientation: portrait)", "(max-width: 900px)", "(pointer: coarse)", "(hover: none)"]
      .map((query) => window.matchMedia(query));
    for (const query of queries) query.addEventListener("change", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    update();

    return () => {
      for (const query of queries) query.removeEventListener("change", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  useEffect(() => {
    if (blocked) {
      dialogRef.current?.focus();
      return;
    }
    const previous = previousFocus.current;
    previousFocus.current = null;
    if (previous?.isConnected) previous.focus();
  }, [blocked]);

  return (
    <div className="orientation-shell">
      <div ref={contentRef} className={`orientation-content${blocked ? " orientation-content--blocked" : ""}`} inert={blocked} aria-hidden={blocked}>
        {children}
      </div>
      {blocked && (
        <section ref={dialogRef} tabIndex={-1} className="orientation-gate" role="dialog" aria-modal="true" aria-labelledby="orientation-heading" aria-describedby="orientation-description">
          <div className="orientation-gate-card">
            <svg className="orientation-phone-art" viewBox="0 0 128 112" role="img" aria-label="Ilustração de um celular girando para a posição horizontal">
              <path className="orientation-turn-arrow" d="M27 33a38 38 0 0 1 68-12l8 8m0-17v17H86" />
              <g className="orientation-phone">
                <rect x="31" y="43" width="66" height="40" rx="8" />
                <path d="M40 52h48v21H40z" />
                <circle cx="90" cy="63" r="1.7" />
              </g>
              <path className="orientation-field-line" d="M49 57v11m16-11v11m16-11v11M49 62.5h32" />
            </svg>
            <p className="orientation-eyebrow">Dia de jogo</p>
            <h1 id="orientation-heading">Gire o celular para jogar</h1>
            <p id="orientation-description">Use a tela na horizontal para acessar sua carreira.</p>
          </div>
        </section>
      )}
    </div>
  );
}
