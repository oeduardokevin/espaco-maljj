import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight, Copy, Loader2, MessageCircle, Plus, Receipt, Table2, Trash2, Wallet } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { MoneyInput } from "@/components/form/MoneyInput";
import { useTheme } from "@/hooks/useTheme";
import { brl, waLink } from "@/lib/format";
import { parseMoney } from "@/lib/masks";
import { cn } from "@/lib/utils";
import { METHOD_LABEL, type PayMethod } from "../agendaData";
import { addMonths, monthLabel, monthStart } from "../escolinhaData";
import {
  EXPENSE_CATEGORIES, daysAgo, useDeleteExpense, useFinanceMonth, useReceivables, useReceive, useSaveExpense,
  type ExpenseMethod, type Income, type Receivable,
} from "../financeData";

// Cor das barras validada (skill de gráficos): faixa de luminosidade e contraste ≥ 3:1 em cada tema.
const BAR = { light: "#A87508", dark: "#B98414" };
const SOURCE_LABEL: Record<Income["source"], string> = { avulso: "Reservas avulsas", mensalista: "Mensalistas", evento: "Eventos", aula: "Aulas", mensalidade: "Mensalidades" };
const brlShort = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(v).replace(",00", ""));

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "ok" | "warn" | "bad" }) {
  return (
    <div className="card p-4 sm:p-5">
      <p className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={cn("mt-1.5 font-display text-[19px] leading-none tabular min-[400px]:text-[21px] sm:text-[28px]", tone === "ok" && "text-success", tone === "bad" && "text-destructive", tone === "warn" && "text-warning")}>{value}</p>
      {hint && <p className="mt-2 text-[12.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Lista de barras horizontais (uma cor só: a identidade vem do rótulo, não da cor). */
function BarList({ rows, color }: { rows: { label: string; value: number }[]; color: string }) {
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  const max = Math.max(...rows.map((r) => r.value), 1);
  if (!rows.some((r) => r.value > 0)) return <p className="py-6 text-center text-[14px] text-muted-foreground">Nada recebido neste mês.</p>;
  return (
    <ul className="space-y-3.5">
      {rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value).map((r) => (
        <li key={r.label}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[14px]">
            <span className="font-medium">{r.label}</span>
            <span className="tabular"><b>{brl(r.value)}</b> <span className="text-muted-foreground">· {Math.round((r.value / total) * 100)}%</span></span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-tint/[0.06]">
            <div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Barras diárias leves (sem biblioteca): grade discreta, eixo com 3 marcas, dica ao passar o dedo/mouse. */
function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function DailyBars({ rows, color, month, label }: { rows: { day: number; valor: number }[]; color: string; month: string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...rows.map((r) => r.valor), 0));
  const ticks = [max, max / 2, 0];
  const mm = month.slice(5, 7);
  const h = rows.find((r) => r.day === hover);
  return (
    <div className="flex h-56 gap-2 sm:h-64" role="img" aria-label={label}>
      <div className="flex w-14 shrink-0 flex-col justify-between pb-6 text-right text-[12px] tabular text-muted-foreground">
        {ticks.map((t) => <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-1/2">{t === 0 ? "0" : brlShort(t)}</span>)}
      </div>
      <div className="relative min-w-0 flex-1">
        <div className="pointer-events-none absolute inset-x-0 bottom-6 top-0 flex flex-col justify-between">
          {ticks.map((t) => <span key={t} className="h-px bg-border" />)}
        </div>
        <div className="absolute inset-x-0 bottom-6 top-0 flex items-end gap-[2px]" onMouseLeave={() => setHover(null)}>
          {rows.map((r) => (
            <button key={r.day} type="button" tabIndex={-1} aria-hidden className="group relative flex h-full flex-1 items-end justify-center"
              onMouseEnter={() => setHover(r.day)} onFocus={() => setHover(r.day)} onClick={() => setHover(r.day)}>
              <span className={cn("absolute inset-0 rounded-md", hover === r.day && "bg-tint/[0.06]")} />
              {r.valor > 0 && <span className="relative w-full max-w-[24px] rounded-t-[4px] transition-[height] duration-300" style={{ height: `${Math.max((r.valor / max) * 100, 1.5)}%`, background: color }} />}
            </button>
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex h-5 items-end gap-[2px] text-[12px] tabular text-muted-foreground">
          {rows.map((r) => <span key={r.day} className="flex-1 text-center">{r.day === 1 || r.day % 5 === 0 ? r.day : ""}</span>)}
        </div>
        {h && (
          <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-border bg-popover px-3 py-2 text-[13px] shadow-lift"
            style={{ left: `clamp(48px, ${((h.day - 0.5) / rows.length) * 100}%, calc(100% - 48px))` }}>
            <p className="whitespace-nowrap text-muted-foreground">Dia {String(h.day).padStart(2, "0")}/{mm}</p>
            <p className="whitespace-nowrap font-bold tabular">{brl(h.valor)}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function ExpenseForm({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useSaveExpense();
  const [f, setF] = useState({ description: "", amount: "", date: new Date().toLocaleDateString("en-CA"), category: "Manutenção", method: "pix" as ExpenseMethod });
  async function submit() {
    const amount = parseMoney(f.amount);
    if (!f.description.trim()) return toast.error("Descreva a despesa.");
    if (!amount || amount <= 0) return toast.error("Informe o valor.");
    try {
      await save.mutateAsync({ description: f.description.trim(), amount, date: f.date, category: f.category, payment_method: f.method, notes: null });
      toast.success("Despesa lançada.");
      setF({ ...f, description: "", amount: "" });
      onOpenChange(false);
    } catch { toast.error("Não foi possível lançar agora."); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>Lançar despesa</DialogTitle>
        <DialogDescription className="-mt-3">Conta, compra ou pagamento da Arena.</DialogDescription>
        <div className="space-y-4">
          <label className="block"><span className="mb-1.5 block text-[13.5px] font-semibold">Descrição</span>
            <input className="field" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Ex.: conta de luz, areia nova" autoFocus /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="mb-1.5 block text-[13.5px] font-semibold">Valor</span><MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></label>
            <label className="block"><span className="mb-1.5 block text-[13.5px] font-semibold">Data</span><input type="date" className="field" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          </div>
          <div>
            <span className="mb-2 block text-[13.5px] font-semibold">Categoria</span>
            <div className="flex flex-wrap gap-2">
              {EXPENSE_CATEGORIES.map((c) => (
                <button key={c} type="button" onClick={() => setF({ ...f, category: c })} aria-pressed={f.category === c}
                  className={cn("h-9 rounded-full px-3.5 text-[13.5px] font-semibold ring-1 ring-inset", f.category === c ? "bg-gold text-ink ring-gold" : "ring-border")}>{c}</button>
              ))}
            </div>
          </div>
          <div>
            <span className="mb-2 block text-[13.5px] font-semibold">Pago com</span>
            <div className="flex flex-wrap gap-2">
              {(["pix", "dinheiro", "cartao", "boleto"] as ExpenseMethod[]).map((m) => (
                <button key={m} type="button" onClick={() => setF({ ...f, method: m })} aria-pressed={f.method === m}
                  className={cn("h-9 rounded-full px-3.5 text-[13.5px] font-semibold ring-1 ring-inset", f.method === m ? "bg-foreground text-background ring-foreground" : "ring-border")}>
                  {m === "boleto" ? "Boleto" : METHOD_LABEL[m as PayMethod]}
                </button>
              ))}
            </div>
          </div>
          <Button size="lg" className="w-full" onClick={submit} disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Lançar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function reminderText(r: Receivable) {
  const when = new Date(r.date + "T12:00:00").toLocaleDateString("pt-BR");
  return r.kind === "mensalidade"
    ? `Olá! Aqui é da Arena Maljj. Passando para lembrar da mensalidade de ${r.who} (${r.label}) no valor de ${brl(r.amount)}, com vencimento em ${when}. Se já pagou, pode desconsiderar. Obrigado!`
    : `Olá, ${r.who.split(" ")[0]}! Aqui é da Arena Maljj. Ficou em aberto o jogo do dia ${when} (${r.label}), no valor de ${brl(r.amount)}. Pode mandar o Pix quando puder. Obrigado!`;
}

export default function ArenaFinance() {
  const { theme } = useTheme();
  const barColor = theme === "dark" ? BAR.dark : BAR.light;
  const [month, setMonth] = useState(monthStart());
  const { data, isLoading } = useFinanceMonth(month);
  const { data: receivables = [], isLoading: loadingR } = useReceivables();
  const receive = useReceive();
  const del = useDeleteExpense();
  const [paying, setPaying] = useState<Receivable | null>(null);
  const [method, setMethod] = useState<PayMethod>("pix");
  const [expOpen, setExpOpen] = useState(false);
  const [asTable, setAsTable] = useState(false);

  const incomes = useMemo(() => data?.incomes ?? [], [data]);
  const expenses = data?.expenses ?? [];
  const received = incomes.reduce((s, i) => s + i.amount, 0);
  const spent = expenses.reduce((s, e) => s + e.amount, 0);
  const due = receivables.reduce((s, r) => s + r.amount, 0);

  const daily = useMemo(() => {
    if (!data) return [];
    const days = Number(data.last.slice(8));
    const rows = Array.from({ length: days }, (_, i) => ({ day: i + 1, valor: 0 }));
    for (const i of incomes) { const d = Number(i.date.slice(8)); if (rows[d - 1]) rows[d - 1].valor += i.amount; }
    return rows;
  }, [data, incomes]);

  const bySource = (["avulso", "mensalista", "evento", "mensalidade"] as Income["source"][]).map((s) => ({ label: SOURCE_LABEL[s], value: incomes.filter((i) => i.source === s).reduce((a, i) => a + i.amount, 0) }));
  const byMethod = (["pix", "dinheiro", "cartao"] as PayMethod[]).map((m) => ({ label: METHOD_LABEL[m], value: incomes.filter((i) => i.method === m).reduce((a, i) => a + i.amount, 0) }))
    .concat([{ label: "Não informado", value: incomes.filter((i) => !i.method).reduce((a, i) => a + i.amount, 0) }]);
  const pixShare = received ? Math.round((byMethod[0].value / received) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="hidden font-display text-[34px] leading-none lg:block">Financeiro</h1>
          <p className="text-[14.5px] text-muted-foreground lg:mt-2">O que entrou, o que saiu e o que falta receber.</p>
        </div>
        <Button variant="outline" className="hidden sm:inline-flex" onClick={() => setExpOpen(true)}><Plus /> Lançar despesa</Button>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior"><ChevronLeft /></Button>
        <span className="min-w-[170px] text-center font-display text-[20px] first-letter:uppercase">{monthLabel(month)}</span>
        <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês"><ChevronRight /></Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Recebido no mês" value={isLoading ? "…" : brl(received)} tone="ok" hint={received ? `${pixShare}% no Pix` : "Nenhuma entrada ainda"} />
        <Tile label="A receber hoje" value={loadingR ? "…" : brl(due)} tone={due > 0 ? "bad" : undefined} hint={`${receivables.length} ${receivables.length === 1 ? "pendência" : "pendências"} vencidas`} />
        <Tile label="Despesas do mês" value={isLoading ? "…" : brl(spent)} hint={`${expenses.length} ${expenses.length === 1 ? "lançamento" : "lançamentos"}`} />
        <Tile label="Saldo do mês" value={isLoading ? "…" : brl(received - spent)} tone={received - spent < 0 ? "bad" : undefined} hint={data ? `Previsto no mês: ${brl(data.expected)}` : undefined} />
      </div>

      {/* Recebido por dia */}
      <section className="card p-5 sm:p-6">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold">Recebido por dia</h2>
            <p className="text-[13px] text-muted-foreground">Reservas e mensalidades, pelo dia em que o dinheiro entrou</p>
          </div>
          <button type="button" onClick={() => setAsTable((v) => !v)} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold text-gold-soft hover:bg-gold/10" aria-pressed={asTable}>
            <Table2 className="h-4 w-4" /> {asTable ? "Ver gráfico" : "Ver tabela"}
          </button>
        </header>
        {isLoading ? <div className="skeleton h-56" /> : asTable ? (
          <div className="max-h-72 overflow-y-auto rounded-2xl ring-1 ring-inset ring-border">
            <table className="w-full text-[14px]">
              <thead className="sticky top-0 bg-surface text-left text-[12px] uppercase tracking-wider text-muted-foreground"><tr><th className="px-4 py-2">Dia</th><th className="px-4 py-2 text-right">Recebido</th></tr></thead>
              <tbody className="divide-y divide-border">
                {daily.filter((d) => d.valor > 0).map((d) => <tr key={d.day}><td className="px-4 py-2 tabular">{String(d.day).padStart(2, "0")}/{month.slice(5, 7)}</td><td className="px-4 py-2 text-right font-semibold tabular">{brl(d.valor)}</td></tr>)}
                {!daily.some((d) => d.valor > 0) && <tr><td colSpan={2} className="px-4 py-6 text-center text-muted-foreground">Nada recebido neste mês.</td></tr>}
              </tbody>
            </table>
          </div>
        ) : (
          <DailyBars rows={daily} color={barColor} month={month} label={`Recebido por dia em ${monthLabel(month)}: total ${brl(received)}`} />
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5 sm:p-6"><h2 className="mb-4 text-[17px] font-bold">De onde veio</h2>{isLoading ? <div className="skeleton h-32" /> : <BarList rows={bySource} color={barColor} />}</section>
        <section className="card p-5 sm:p-6"><h2 className="mb-4 text-[17px] font-bold">Como pagaram</h2>{isLoading ? <div className="skeleton h-32" /> : <BarList rows={byMethod} color={barColor} />}</section>
      </div>

      {/* A receber */}
      <section className="card p-5 sm:p-6">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold">A receber</h2>
            <p className="text-[13px] text-muted-foreground">Jogos já realizados e mensalidades vencidas sem pagamento</p>
          </div>
          {due > 0 && <span className="rounded-full bg-destructive/10 px-3 py-1 text-[13px] font-bold tabular text-destructive">{brl(due)}</span>}
        </header>
        {loadingR ? <div className="skeleton h-32" /> : receivables.length === 0 ? (
          <EmptyState icon={Check} title="Tudo em dia" text="Nenhum jogo ou mensalidade vencida em aberto." />
        ) : (
          <ul className="divide-y divide-border">
            {receivables.map((r) => {
              const late = daysAgo(r.date);
              const wa = waLink(r.phone, reminderText(r));
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", r.kind === "mensalidade" ? "bg-success/12 text-success" : "bg-gold/15 text-gold-soft")}>
                    {r.kind === "mensalidade" ? <Receipt className="h-4 w-4" /> : <Wallet className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.who}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                      {r.label} · {new Date(r.date + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} · {late === 0 ? "hoje" : `há ${late} ${late === 1 ? "dia" : "dias"}`}
                    </span>
                  </span>
                  <span className="text-[15px] font-bold tabular">{brl(r.amount)}</span>
                  <div className="flex items-center gap-1">
                    {wa && <a href={wa} target="_blank" rel="noreferrer" className="grid h-9 w-9 place-items-center rounded-full text-success hover:bg-success/10" aria-label="Lembrar no WhatsApp" title="Lembrar no WhatsApp"><MessageCircle className="h-4 w-4" /></a>}
                    <button type="button" className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-tint/[0.06]" aria-label="Copiar lembrete" title="Copiar lembrete"
                      onClick={() => navigator.clipboard?.writeText(reminderText(r)).then(() => toast.success("Lembrete copiado."), () => toast.error("Não foi possível copiar."))}>
                      <Copy className="h-4 w-4" />
                    </button>
                    <Button size="sm" className="h-9" onClick={() => { setPaying(r); setMethod("pix"); }}><Check /> Recebi</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Despesas */}
      <section className="card p-5 sm:p-6">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold">Despesas de {monthLabel(month).split(" ")[0]}</h2>
            <p className="text-[13px] text-muted-foreground">{brl(spent)} no mês</p>
          </div>
          <Button size="sm" variant="outline" className="h-9" onClick={() => setExpOpen(true)}><Plus /> Lançar</Button>
        </header>
        {expenses.length === 0 ? <p className="py-4 text-center text-[14px] text-muted-foreground">Nenhuma despesa lançada neste mês.</p> : (
          <ul className="divide-y divide-border">
            {expenses.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.description}</span>
                  <span className="block text-[13px] text-muted-foreground">{e.category} · {new Date(e.date + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}{e.payment_method ? ` · ${e.payment_method === "boleto" ? "Boleto" : METHOD_LABEL[e.payment_method as PayMethod]}` : ""}</span>
                </span>
                <span className="font-semibold tabular">{brl(e.amount)}</span>
                <button type="button" className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Apagar ${e.description}`}
                  onClick={() => del.mutateAsync(e.id).then(() => toast.success("Despesa apagada."), () => toast.error("Não foi possível apagar."))}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={!!paying} onOpenChange={(o) => !o && setPaying(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogTitle>Registrar recebimento</DialogTitle>
          <DialogDescription className="-mt-3">{paying?.who} · {paying ? brl(paying.amount) : ""}</DialogDescription>
          <div className="flex gap-2">
            {(Object.keys(METHOD_LABEL) as PayMethod[]).map((m) => (
              <button key={m} type="button" onClick={() => setMethod(m)} aria-pressed={method === m} className={cn("h-10 flex-1 rounded-full text-[14px] font-semibold ring-1 ring-inset", method === m ? "bg-gold text-ink ring-gold" : "ring-border")}>{METHOD_LABEL[m]}</button>
            ))}
          </div>
          <Button className="w-full" disabled={receive.isPending} onClick={() => paying && receive.mutateAsync({ item: paying, method }).then(() => { toast.success("Recebimento registrado."); setPaying(null); }, () => toast.error("Não foi possível registrar."))}>
            {receive.isPending && <Loader2 className="animate-spin" />} Confirmar
          </Button>
        </DialogContent>
      </Dialog>
      <ExpenseForm open={expOpen} onOpenChange={setExpOpen} />
    </div>
  );
}
