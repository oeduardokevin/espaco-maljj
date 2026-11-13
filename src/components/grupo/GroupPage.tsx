import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Loader2, MessageCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { brl, monthLabel, waLink } from "@/lib/format";
import { shiftMonth, thisMonth } from "@/lib/finance";
import { BIZ_LABEL, groupPdf, groupXlsx, useGroupHistory, useGroupLate, useGroupMonth, type Biz } from "@/lib/grupo";
import { cn } from "@/lib/utils";

// Cores validadas (skill de gráficos): separação para daltonismo e contraste nos dois temas.
const COLORS: Record<"light" | "dark", Record<Biz, string>> = {
  light: { espaco: "#A87508", arena: "#B3364A" },
  dark: { espaco: "#B98414", arena: "#C9466F" },
};
const short = (v: number) => (Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(v).replace(",00", ""));

function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />;
}

export default function GroupPage() {
  const { profile } = useAuth();
  const { theme } = useTheme();
  const C = COLORS[theme === "dark" ? "dark" : "light"];
  const [ym, setYm] = useState(thisMonth());
  const { data: g, isLoading } = useGroupMonth(ym);
  const { data: hist } = useGroupHistory(ym);
  const { data: late } = useGroupLate();
  const [busy, setBusy] = useState<"pdf" | "xlsx" | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [lateFilter, setLateFilter] = useState<"todos" | Biz>("todos");

  const both = !!profile?.systems?.includes("espaco") && !!profile?.systems?.includes("arena");
  const rec = g ? g.sum.espaco.recebido + g.sum.arena.recebido : 0;
  const desp = g ? g.sum.espaco.despesas + g.sum.arena.despesas : 0;
  const lateList = useMemo(() => (late?.list ?? []).filter((l) => lateFilter === "todos" || l.biz === lateFilter), [late, lateFilter]);
  const lateTotal = (late?.list ?? []).reduce((s, l) => s + l.amount, 0);
  const maxH = Math.max(...(hist ?? []).map((h) => Math.max(h.espaco, h.arena)), 1);

  async function exportIt(kind: "pdf" | "xlsx") {
    setBusy(kind);
    try { await (kind === "pdf" ? groupPdf : groupXlsx)(ym, monthLabel(ym)); toast.success(kind === "pdf" ? "PDF baixado." : "Planilha baixada."); }
    catch (e) { console.error(e); toast.error("Não foi possível gerar agora."); }
    finally { setBusy(null); }
  }

  if (profile && !both) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <ShieldCheck className="mx-auto h-10 w-10 text-muted-foreground" />
        <p className="mt-4 font-display text-[24px]">Só para quem cuida dos dois</p>
        <p className="mt-2 text-muted-foreground">Esta tela junta o Espaço e a Arena. Peça acesso aos dois sistemas ao responsável.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="hidden font-display text-[34px] leading-none lg:block">Grupo Maljj</h1>
          <p className="text-[14.5px] text-muted-foreground lg:mt-2">Espaço e Arena juntos: quanto entrou, quanto saiu e quem está devendo.</p>
        </div>
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
          <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setYm(shiftMonth(ym, -1))} aria-label="Mês anterior"><ChevronLeft /></Button>
          <span className="min-w-[160px] text-center font-display text-[18px] first-letter:uppercase">{monthLabel(ym)}</span>
          <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setYm(shiftMonth(ym, 1))} aria-label="Próximo mês"><ChevronRight /></Button>
        </div>
      </div>

      {/* Totais do grupo */}
      <section className="hero-espresso overflow-hidden rounded-[26px] p-5 text-espresso-fg sm:p-7">
        <div className="grid gap-5 sm:grid-cols-3">
          {[
            { l: "Recebido no mês", v: rec, tone: "text-espresso-fg" },
            { l: "Despesas pagas", v: desp, tone: "text-espresso-fg" },
            { l: "Resultado", v: rec - desp, tone: rec - desp >= 0 ? "text-[hsl(var(--success))]" : "text-[hsl(var(--destructive))]" },
          ].map((k) => (
            <div key={k.l}>
              <p className="text-[12.5px] font-bold uppercase tracking-[0.14em] text-espresso-muted">{k.l}</p>
              <p className={cn("mt-1.5 font-display text-[30px] leading-none tabular sm:text-[36px]", k.tone)}>{isLoading ? "…" : brl(k.v)}</p>
            </div>
          ))}
        </div>
        {g && rec > 0 && (
          <div className="mt-6">
            <div className="flex h-3 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Espaço ${Math.round((g.sum.espaco.recebido / rec) * 100)}% e Arena ${Math.round((g.sum.arena.recebido / rec) * 100)}% do recebido`}>
              <span style={{ width: `${(g.sum.espaco.recebido / rec) * 100}%`, background: C.espaco }} />
              <span className="w-[2px] bg-espresso" />
              <span style={{ width: `${(g.sum.arena.recebido / rec) * 100}%`, background: C.arena }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-espresso-muted">
              {(["espaco", "arena"] as Biz[]).map((b) => (
                <span key={b} className="inline-flex items-center gap-1.5"><Swatch color={C[b]} /> <b className="text-espresso-fg">{BIZ_LABEL[b]}</b> {Math.round((g.sum[b].recebido / rec) * 100)}%</span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Lado a lado */}
      <div className="grid gap-4 md:grid-cols-2">
        {(["espaco", "arena"] as Biz[]).map((b) => {
          const s = g?.sum[b];
          return (
            <section key={b} className="card p-5 sm:p-6">
              <header className="mb-4 flex items-center gap-2.5">
                <img src={b === "arena" ? "/brand/arena/selo.webp" : "/brand/marca-maljj.svg"} alt="" className={cn("h-9 w-9", b === "arena" ? "rounded-full" : "rounded-lg bg-espresso p-1.5")} />
                <h2 className="flex-1 text-[17px] font-bold">{BIZ_LABEL[b]}</h2>
                <Swatch color={C[b]} />
              </header>
              {!s ? <div className="skeleton h-28" /> : (
                <dl className="space-y-2.5 text-[14.5px]">
                  <div className="flex justify-between"><dt className="text-muted-foreground">Recebido</dt><dd className="font-bold tabular">{brl(s.recebido)}</dd></div>
                  <div className="flex justify-between text-[13px]"><dt className="pl-3 text-muted-foreground">Pix · Dinheiro · Cartão</dt><dd className="tabular text-muted-foreground">{short(s.pix)} · {short(s.dinheiro)} · {short(s.cartao)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Despesas pagas</dt><dd className="font-bold tabular">{brl(s.despesas)}</dd></div>
                  {s.aPagar > 0 && <div className="flex justify-between text-[13px]"><dt className="pl-3 text-muted-foreground">Ainda a pagar</dt><dd className="tabular text-muted-foreground">{brl(s.aPagar)}</dd></div>}
                  <div className="h-px bg-border" />
                  <div className="flex justify-between"><dt className="font-semibold">Resultado</dt><dd className={cn("font-display text-[20px] tabular", s.resultado < 0 && "text-destructive")}>{brl(s.resultado)}</dd></div>
                </dl>
              )}
            </section>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        {/* 6 meses */}
        <section className="card p-5 sm:p-6">
          <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-bold">Recebido nos últimos 6 meses</h2>
              <p className="text-[13px] text-muted-foreground">Pelo mês em que o dinheiro entrou</p>
            </div>
            <div className="flex gap-4 text-[13px]">{(["espaco", "arena"] as Biz[]).map((b) => <span key={b} className="inline-flex items-center gap-1.5"><Swatch color={C[b]} /> {b === "espaco" ? "Espaço" : "Arena"}</span>)}</div>
          </header>
          {!hist ? <div className="skeleton h-56" /> : (
            <div className="relative" onMouseLeave={() => setHover(null)}>
              <div className="flex h-56 items-end gap-2 border-b border-border sm:gap-5" role="img" aria-label={hist.map((h) => `${monthLabel(h.ym)}: Espaço ${brl(h.espaco)}, Arena ${brl(h.arena)}`).join("; ")}>
                {hist.map((h, i) => (
                  <div key={h.ym} className="flex h-full flex-1 items-end justify-center gap-[2px]" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
                    {(["espaco", "arena"] as Biz[]).map((b) => (
                      <span key={b} className="w-full max-w-[22px] rounded-t-[4px] transition-[height] duration-500" style={{ height: `${Math.max((h[b] / maxH) * 92, h[b] ? 1.5 : 0)}%`, background: C[b], opacity: hover === null || hover === i ? 1 : 0.45 }} />
                    ))}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-2 sm:gap-5">{hist.map((h) => <span key={h.ym} className={cn("flex-1 text-center text-[12px] font-semibold capitalize", h.ym === ym ? "text-foreground" : "text-muted-foreground")}>{monthLabel(h.ym).slice(0, 3)}</span>)}</div>
              {hover !== null && hist[hover] && (
                <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-border bg-popover px-3 py-2 text-[13px] shadow-lift"
                  style={{ left: `clamp(80px, ${((hover + 0.5) / hist.length) * 100}%, calc(100% - 80px))` }}>
                  <p className="font-semibold capitalize">{monthLabel(hist[hover].ym)}</p>
                  {(["espaco", "arena"] as Biz[]).map((b) => <p key={b} className="flex items-center gap-1.5 whitespace-nowrap tabular"><Swatch color={C[b]} /> {b === "espaco" ? "Espaço" : "Arena"} <b className="ml-auto pl-3">{brl(hist[hover][b])}</b></p>)}
                  <p className="mt-1 whitespace-nowrap border-t border-border pt-1 tabular text-muted-foreground">Despesas {brl(hist[hover].despesas)}</p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Extrato */}
        <section className="card flex flex-col p-5 sm:p-6">
          <h2 className="text-[17px] font-bold">Extrato para o contador</h2>
          <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">
            Tudo o que entrou e saiu em <b className="text-foreground">{monthLabel(ym)}</b>, separado por Espaço e Arena e somado no total. Regime de caixa.
          </p>
          <ul className="mt-4 space-y-1.5 text-[13.5px] text-muted-foreground">
            <li>• Resumo por atividade, com Pix, dinheiro e cartão</li>
            <li>• Todas as entradas: festas, jogos, mensalistas e mensalidades</li>
            <li>• Todas as despesas, com categoria e situação</li>
          </ul>
          <div className="mt-auto grid gap-2 pt-5 sm:grid-cols-2">
            <Button size="lg" onClick={() => exportIt("pdf")} disabled={!!busy}>{busy === "pdf" ? <Loader2 className="animate-spin" /> : <FileText />} Baixar PDF</Button>
            <Button size="lg" variant="outline" onClick={() => exportIt("xlsx")} disabled={!!busy}>{busy === "xlsx" ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />} Planilha</Button>
          </div>
        </section>
      </div>

      {/* Inadimplência geral */}
      <section className="card overflow-hidden">
        <header className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-bold">Quem está devendo</h2>
            <p className="text-[13px] text-muted-foreground">Pagamentos vencidos nos dois negócios, do mais antigo para o mais novo</p>
          </div>
          {lateTotal > 0 && <span className="rounded-full bg-destructive/10 px-3 py-1 text-[13px] font-bold tabular text-destructive">{brl(lateTotal)}</span>}
        </header>
        <div className="flex gap-1.5 px-5 pt-4 sm:px-6">
          {([["todos", "Todos"], ["espaco", "Espaço"], ["arena", "Arena"]] as const).map(([k, l]) => {
            const n = k === "todos" ? late?.list.length ?? 0 : (late?.list ?? []).filter((x) => x.biz === k).length;
            return (
              <button key={k} type="button" onClick={() => setLateFilter(k)} aria-pressed={lateFilter === k}
                className={cn("h-9 rounded-full px-3.5 text-[13.5px] font-semibold ring-1 ring-inset", lateFilter === k ? "bg-foreground text-background ring-foreground" : "ring-border")}>
                {l} <span className="tabular opacity-60">{n}</span>
              </button>
            );
          })}
        </div>
        {!late ? <div className="skeleton m-5 h-32" /> : lateList.length === 0 ? (
          <p className="px-6 py-10 text-center text-muted-foreground">Ninguém devendo. Tudo em dia.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {lateList.map((l) => {
              const wa = waLink(l.phone, `Olá! Aqui é do ${BIZ_LABEL[l.biz]}. Passando para lembrar do pagamento em aberto (${l.what}) no valor de ${brl(l.amount)}. Se já pagou, pode desconsiderar. Obrigado!`);
              return (
                <li key={`${l.biz}${l.id}`} className="flex items-center gap-3 px-5 py-3 sm:px-6">
                  <Swatch color={C[l.biz]} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold leading-snug">{l.who}</span>
                    <span className="block text-[13px] leading-snug text-muted-foreground">{l.biz === "espaco" ? "Espaço" : "Arena"} · {l.what} · há {l.days} {l.days === 1 ? "dia" : "dias"}</span>
                  </span>
                  <span className="shrink-0 font-bold tabular">{brl(l.amount)}</span>
                  {wa ? <a href={wa} target="_blank" rel="noreferrer" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-success hover:bg-success/10" aria-label={`Cobrar ${l.who} no WhatsApp`}><MessageCircle className="h-4 w-4" /></a> : <span className="w-9" />}
                </li>
              );
            })}
          </ul>
        )}
        {!!late?.unknown && (
          <p className="border-t border-border px-5 py-3 text-[12.5px] text-muted-foreground sm:px-6">
            {late.unknown} festa(s) do sistema antigo estão sem pagamentos registrados e não entram nesta lista.
          </p>
        )}
      </section>
    </div>
  );
}
