import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { lastPathFor, loadSystem, onSwitchSystem, onSystemReady, SYSTEMS, type SystemId } from "@/lib/systems";

/**
 * Tela de passagem entre os dois sistemas: cobre a tela com a marca do destino,
 * carrega o código dele enquanto anima e só sai quando a primeira tela do destino já está desenhada.
 */
const MIN_MS = 720;      // tempo mínimo da marca na tela (não "pisca")
const MAX_MS = 6000;     // nunca prende a pessoa: sai mesmo se algo demorar

type Phase = "idle" | "in" | "out";

export function SystemTransition() {
  const navigate = useNavigate();
  const [to, setTo] = useState<SystemId | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const busy = useRef(false);

  useEffect(() => onSwitchSystem(async (target) => {
    if (busy.current) return;
    busy.current = true;
    setTo(target);
    setPhase("in");
    const started = performance.now();
    let readyResolve: () => void = () => {};
    const ready = new Promise<void>((r) => { readyResolve = r; });
    const off = onSystemReady((id) => { if (id === target) readyResolve(); });
    try { await loadSystem[target](); } catch { /* segue: a rota mostra o erro se houver */ }
    const wait = MIN_MS - (performance.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    navigate(lastPathFor(target));
    await Promise.race([ready, new Promise((r) => setTimeout(r, MAX_MS))]);
    off();
    setPhase("out");
    setTimeout(() => { setPhase("idle"); setTo(null); busy.current = false; }, 420);
  }), [navigate]);

  if (!to || phase === "idle") return null;
  const info = SYSTEMS[to];
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      aria-label={`Abrindo ${info.name}`}
      data-phase={phase}
      className={`sys-veil sys-veil--${to}`}
    >
      {to === "arena" ? (
        <div className="sys-veil__stripes" aria-hidden>
          <span /><span /><span />
        </div>
      ) : (
        <div className="sys-veil__glow" aria-hidden />
      )}
      <div className="sys-veil__center">
        <img
          src={to === "arena" ? "/brand/arena/selo.webp" : "/brand/marca-maljj.svg"}
          alt=""
          className={to === "arena" ? "sys-veil__seal" : "sys-veil__mark"}
          draggable={false}
        />
        <p className="sys-veil__name">{info.name}</p>
        <p className="sys-veil__tag">{info.tagline}</p>
        <span className="sys-veil__bar" aria-hidden><i /></span>
      </div>
    </div>,
    document.body,
  );
}
