import { useState } from "react";
import { useLocation } from "react-router-dom";
import { FlaskConical, X } from "lucide-react";
import { resetDemo } from "./engine";
import { DEMO_BASE } from "./mode";
import { TOKENS } from "./seed";

const LINKS: { label: string; hint: string; href: string }[] = [
  { label: "Painel da equipe", hint: "O sistema por dentro", href: "/admin" },
  { label: "Site de reservas", hint: "O que a cliente vê", href: "/reservar" },
  { label: "Contrato para assinar", hint: "Assine com o dedo", href: `/contrato/${TOKENS.assinar}` },
  { label: "Contrato em andamento", hint: "Sinal pago, falta quitar", href: `/contrato/${TOKENS.acompanhar}` },
  { label: "Pós-festa", hint: "Pedido de avaliação", href: `/contrato/${TOKENS.posFesta}` },
];

/** Botão flutuante da demonstração: atalhos entre as telas e reinício dos dados. */
export default function DemoBar() {
  const [open, setOpen] = useState(false);
  const admin = useLocation().pathname.startsWith("/admin");
  const go = (href: string) => { window.location.assign(DEMO_BASE + href); };
  return (
    <div className={`fixed right-3 z-[60] ${admin ? "bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-4" : "top-[4.75rem]"}`}>
      {open && (
        <div className="surface mb-2 w-72 rounded-2xl p-3 shadow-xl">
          <div className="flex items-center justify-between px-1 pb-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Demonstração · dados fictícios</p>
            <button onClick={() => setOpen(false)} aria-label="Fechar" className="rounded-full p-1 text-muted-foreground hover:bg-muted"><X className="size-4" /></button>
          </div>
          <div className="flex flex-col">
            {LINKS.map((l) => (
              <button key={l.href} onClick={() => go(l.href)} className="rounded-xl px-2 py-2 text-left hover:bg-muted">
                <span className="block text-sm font-medium">{l.label}</span>
                <span className="block text-xs text-muted-foreground">{l.hint}</span>
              </button>
            ))}
          </div>
          <button
            onClick={() => { resetDemo(); window.location.assign(DEMO_BASE + "/admin"); }}
            className="mt-2 h-9 w-full rounded-full border border-border text-sm font-medium hover:bg-muted"
          >
            Reiniciar demonstração
          </button>
          <p className="mt-2 px-1 text-[11px] leading-snug text-muted-foreground">Tudo que você fizer fica só neste navegador. Nenhum dado real é usado.</p>
        </div>
      )}
      <button onClick={() => setOpen((o) => !o)} className={`glass-gold ml-auto flex h-10 items-center gap-2 rounded-full text-sm font-semibold shadow-lg ${admin ? "px-4" : "w-10 justify-center"}`} aria-label="Demonstração">
        <FlaskConical className="size-4" /> {admin && "Demonstração"}
      </button>
    </div>
  );
}
