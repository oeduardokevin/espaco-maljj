import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Clock, Hourglass, MessageCircle, PieChart, Plus, Receipt, Scale, Sparkles, Wallet,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { KpiCard, Segmented, ToneIcon } from "@/components/kit";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { ReservationSheet } from "@/components/reservations/ReservationSheet";
import { EntryDialog, type EntryEdit } from "@/components/finance/EntryDialog";
import { ImportDialog } from "@/components/finance/ImportDialog";
import { useAllReservations, useExpenseCategories, useFinanceMonth, useSettings } from "@/data/queries";
import { receivables, shiftMonth, thisMonth, type Receivable } from "@/lib/finance";
import { brl, dateBR, firstWord, METHOD_LABEL, monthLabel, PAY_KIND_LABEL, waLink } from "@/lib/format";
import { todayISO } from "@/lib/dates";
import { PIX_TYPE_SHORT, displayPixKey, guessPixType, type PixKeyType } from "@/lib/pixKey";
import { capVariants } from "@/lib/listMotion";
import { cn } from "@/lib/utils";
import type { Expense, Income, PaymentWithClient, Settings } from "@/lib/types";

type Tab = "lancamentos" | "receber" | "categorias";
type Filter = "tudo" | "entradas" | "despesas";
type Item =
  | { t: "pagamento"; id: string; date: string; amount: number; p: PaymentWithClient }
  | { t: "entrada"; id: string; date: string; amount: number; i: Income }
  | { t: "despesa"; id: string; date: string; amount: number; e: Expense };

const ITEM = { h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.3 } } };
const sum = (xs: { amount: number }[]) => xs.reduce((t, x) => t + Number(x.amount), 0);

function chargeText(x: Receivable, s: Settings | undefined) {
  const name = firstWord(x.r.client_name);
  const ev = dateBR(x.r.event_date, { day: "2-digit", month: "2-digit" });
  const pix = s?.pix_key ? `\n\nPix (${PIX_TYPE_SHORT[(s.pix_key_type as PixKeyType) || guessPixType(s.pix_key)]}): ${displayPixKey(s.pix_key_type, s.pix_key)}\n${s.pix_holder ?? ""} · ${s.pix_bank ?? ""}` : "";
  return x.days < 0
    ? `Olá, ${name}! Tudo bem? Aqui é do Espaço Maljj. O prazo do restante da sua festa do dia ${ev} venceu em ${dateBR(x.due, { day: "2-digit", month: "2-digit" })}. Falta ${brl(x.r.remaining)}. Consegue acertar hoje?${pix}\n\nSe já pagou, é só mandar o comprovante aqui. Obrigado!`
    : `Olá, ${name}! Tudo bem? Aqui é do Espaço Maljj. Passando para lembrar do restante da sua festa do dia ${ev}: ${brl(x.r.remaining)}, até ${dateBR(x.due, { day: "2-digit", month: "2-digit" })}.${pix}\n\nQualquer dúvida, é só chamar!`;
}

export default function Financial() {
  const [ym, setYm] = useState(thisMonth());
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (["lancamentos", "receber", "categorias"].includes(params.get("aba") ?? "") ? params.get("aba") as Tab : "lancamentos"));
  const [filter, setFilter] = useState<Filter>("tudo");
  const [edit, setEdit] = useState<EntryEdit | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [openRes, setOpenRes] = useState<string | null>(null);
  const [showUnknown, setShowUnknown] = useState(false);

  // Atalho do Início: ?novo=despesa abre o lançamento direto.
  useEffect(() => {
    if (params.get("novo") === "despesa") { setEdit({ mode: "novo", kind: "despesa" }); const n = new URLSearchParams(params); n.delete("novo"); setParams(n, { replace: true }); }
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: fin, isLoading } = useFinanceMonth(ym);
  const { data: lastYear } = useFinanceMonth(shiftMonth(ym, -12));
  const { data: allRes } = useAllReservations();
  const { data: settings } = useSettings();
  const { data: cats } = useExpenseCategories();
  const today = todayISO();

  const catName = useMemo(() => new Map((cats ?? []).map((c) => [c.id, c.name])), [cats]);
  const rec = useMemo(() => receivables(allRes, settings, today), [allRes, settings, today]);
  const unknownList = useMemo(
    () => (allRes ?? []).filter((r) => r.status === "reservada" && r.payment_status === "nao_informado" && r.event_date >= today && (r.remaining ?? 0) > 0),
    [allRes, today],
  );

  const totals = useMemo(() => {
    if (!fin) return null;
    const income = sum(fin.payments) + sum(fin.incomes);
    const paidExp = fin.expenses.filter((e) => e.paid);
    const out = sum(paidExp);
    const toPay = sum(fin.expenses.filter((e) => !e.paid));
    return { income, out, toPay, balance: income - out };
  }, [fin]);
  const lastIncome = lastYear ? sum(lastYear.payments) + sum(lastYear.incomes) : null;
  const toReceive = rec.list.reduce((t, x) => t + (x.r.remaining ?? 0), 0);
  const late = rec.list.filter((x) => x.group === "atrasado");

  const items = useMemo<Item[]>(() => {
    if (!fin) return [];
    const all: Item[] = [
      ...fin.payments.map((p) => ({ t: "pagamento" as const, id: p.id, date: p.paid_at, amount: Number(p.amount), p })),
      ...fin.incomes.map((i) => ({ t: "entrada" as const, id: i.id, date: i.date, amount: Number(i.amount), i })),
      ...fin.expenses.map((e) => ({ t: "despesa" as const, id: e.id, date: e.date, amount: Number(e.amount), e })),
    ];
    return all
      .filter((x) => filter === "tudo" || (filter === "despesas" ? x.t === "despesa" : x.t !== "despesa"))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [fin, filter]);

  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of fin?.expenses ?? []) m.set(e.category_id, (m.get(e.category_id) ?? 0) + Number(e.amount));
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    return { total, rows: [...m.entries()].map(([id, v]) => ({ id, name: catName.get(id) ?? "Outros", v, pct: total ? v / total : 0 })).sort((a, b) => b.v - a.v) };
  }, [fin, catName]);

  const diff = lastIncome && totals ? (totals.income - lastIncome) / lastIncome : null;

  return (
    <>
      <PageHeader
        title="Financeiro"
        icon={Wallet}
        tone="success"
        subtitle="Entradas, despesas, saldo e o que falta receber"
        actions={
          <>
            <Button variant="outline" onClick={() => setImportOpen(true)}><Sparkles /> <span className="hidden sm:inline">Importar com IA</span><span className="sm:hidden">IA</span></Button>
            <Button onClick={() => setEdit({ mode: "novo", kind: "despesa" })}><Plus /> Lançar</Button>
          </>
        }
      />

      <div className="mb-4 flex items-center gap-2">
        <div className="inline-flex items-center gap-1 rounded-full border border-border bg-surface p-1 shadow-card">
          <button onClick={() => setYm(shiftMonth(ym, -1))} className="grid h-9 w-9 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Mês anterior"><ChevronLeft className="h-5 w-5" /></button>
          <p className="min-w-[160px] text-center text-[15.5px] font-bold">{monthLabel(ym)}</p>
          <button onClick={() => setYm(shiftMonth(ym, 1))} className="grid h-9 w-9 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Próximo mês"><ChevronRight className="h-5 w-5" /></button>
        </div>
        {ym !== thisMonth() && <button onClick={() => setYm(thisMonth())} className="ml-1 text-[13.5px] font-semibold text-gold-soft">Hoje</button>}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard icon={ArrowDownLeft} tone="success" label="Entradas" value={totals ? brl(totals.income) : "…"} loading={!totals}
          hint={diff != null ? <span className={diff >= 0 ? "text-success" : "text-destructive"}>{diff >= 0 ? "▲" : "▼"} {Math.abs(Math.round(diff * 100))}% vs. {Number(ym.slice(0, 4)) - 1}</span> : "sinais, pagamentos e outras"}
          onClick={() => { setTab("lancamentos"); setFilter("entradas"); }} active={tab === "lancamentos" && filter === "entradas"} />
        <KpiCard icon={ArrowUpRight} tone="danger" label="Despesas" value={totals ? brl(totals.out) : "…"} loading={!totals}
          hint={totals && totals.toPay > 0 ? <span className="text-warning">+ {brl(totals.toPay)} a pagar</span> : "pagas no mês"}
          onClick={() => { setTab("lancamentos"); setFilter("despesas"); }} active={tab === "lancamentos" && filter === "despesas"} />
        <KpiCard icon={Scale} tone={totals && totals.balance < 0 ? "danger" : "gold"} label="Saldo do mês" value={totals ? <span className={totals.balance < 0 ? "text-destructive" : ""}>{brl(totals.balance)}</span> : "…"} loading={!totals} hint="entradas − despesas pagas"
          onClick={() => setTab("categorias")} active={tab === "categorias"} />
        <KpiCard icon={Hourglass} tone="warning" label="A receber" value={brl(toReceive)}
          hint={late.length ? <span className="font-semibold text-destructive">{late.length} {late.length === 1 ? "atrasado" : "atrasados"}</span> : "de todas as reservas"}
          onClick={() => setTab("receber")} active={tab === "receber"} />
      </div>

      <div className="mb-4">
        <Segmented<Tab> layoutId="fin-tab" value={tab} onChange={setTab} options={[
          { id: "lancamentos", label: "Lançamentos", icon: Receipt, count: fin ? fin.payments.length + fin.incomes.length + fin.expenses.length : undefined },
          { id: "receber", label: "A receber", icon: Clock, count: rec.list.length || undefined },
          { id: "categorias", label: "Por categoria", icon: PieChart },
        ]} />
      </div>

      {tab === "lancamentos" && (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {(["tudo", "entradas", "despesas"] as Filter[]).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={cn("h-9 rounded-full border px-4 text-[13.5px] font-semibold capitalize transition-colors", filter === f ? (f === "despesas" ? "border-destructive/40 bg-destructive/10 text-destructive" : f === "entradas" ? "border-success/40 bg-success/10 text-success" : "border-espresso bg-espresso text-espresso-fg dark:border-gold dark:bg-gold dark:text-ink") : "border-border bg-surface text-foreground/70 hover:border-gold/45")}>{f}</button>
            ))}
          </div>
          {isLoading && <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-[64px]" />)}</div>}
          {!isLoading && items.length === 0 && (
            <EmptyState icon={Wallet} title="Nada lançado neste mês"
              text="Pagamentos de reserva entram sozinhos. Lance despesas pelo botão “Lançar” ou envie notas e extratos em “Importar com IA”."
              action={<Button variant="outline" onClick={() => setImportOpen(true)}><Sparkles /> Importar com IA</Button>} />
          )}
          <div className={cn(items.length > 0 && "card divide-y divide-border overflow-hidden")}>
            {items.map((x, i) => {
              const out = x.t === "despesa";
              const title = x.t === "pagamento" ? `${PAY_KIND_LABEL[x.p.kind] ?? "Pagamento"} · ${x.p.reservation?.client?.name ?? "Reserva"}` : x.t === "entrada" ? x.i.description : x.e.description;
              const sub = [
                dateBR(x.date, { day: "2-digit", month: "2-digit" }),
                x.t === "despesa" ? catName.get(x.e.category_id) : x.t === "pagamento" ? `festa ${x.p.reservation ? dateBR(x.p.reservation.event_date, { day: "2-digit", month: "2-digit", year: "2-digit" }) : ""}` : "outra entrada",
                METHOD_LABEL[(x.t === "pagamento" ? x.p.method : x.t === "entrada" ? x.i.method : x.e.method) ?? ""] ?? null,
              ].filter(Boolean).join(" · ");
              const ai = (x.t === "entrada" && x.i.source === "ia") || (x.t === "despesa" && x.e.source === "ia");
              return (
                <motion.button key={`${x.t}-${x.id}`} initial="h" animate="s" variants={capVariants(ITEM, i)}
                  onClick={() => x.t === "pagamento" ? setOpenRes(x.p.reservation_id) : x.t === "entrada" ? setEdit({ mode: "editar", kind: "entrada", item: x.i }) : setEdit({ mode: "editar", kind: "despesa", item: x.e })}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-gold/[0.04]">
                  <ToneIcon icon={out ? ArrowUpRight : ArrowDownLeft} tone={out ? "danger" : "success"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{title}</span>
                    <span className="flex items-center gap-1.5 truncate text-[13px] text-muted-foreground">
                      {sub}
                      {ai && <Sparkles className="h-3 w-3 shrink-0 text-gold-soft" />}
                      {x.t === "despesa" && !x.e.paid && <span className="rounded-full bg-warning/12 px-2 text-[11.5px] font-semibold text-warning">a pagar</span>}
                    </span>
                  </span>
                  <span className={cn("tabular shrink-0 font-bold", out ? "text-destructive" : "text-success")}>{out ? "−" : "+"}{brl(x.amount)}</span>
                </motion.button>
              );
            })}
          </div>
        </>
      )}

      {tab === "receber" && (
        <div className="space-y-5">
          {rec.list.length === 0 && <EmptyState icon={Wallet} title="Nada a receber" text="Todas as reservas com pagamento acompanhado estão em dia." />}
          {(["atrasado", "semana", "depois"] as const).map((g) => {
            const list = rec.list.filter((x) => x.group === g);
            if (!list.length) return null;
            return (
              <section key={g}>
                <p className={cn("label mb-2 flex items-center gap-1.5", g === "atrasado" && "text-destructive")}>
                  {g === "atrasado" && <AlertTriangle className="h-3.5 w-3.5" />}
                  {g === "atrasado" ? "Prazo vencido" : g === "semana" ? "Vence nos próximos 7 dias" : "Depois"}
                  <span className="tabular opacity-70">· {brl(list.reduce((t, x) => t + (x.r.remaining ?? 0), 0))}</span>
                </p>
                <div className="space-y-2">
                  {list.map((x) => {
                    const wa = waLink(x.r.client_phone, chargeText(x, settings));
                    return (
                      <div key={x.r.id} className={cn("card card-hover flex items-center gap-3 px-4 py-3", g === "atrasado" && "border-destructive/35 bg-destructive/[0.03]")}>
                        <button onClick={() => setOpenRes(x.r.id)} className="min-w-0 flex-1 text-left">
                          <p className="truncate font-semibold">{x.r.client_name}</p>
                          <p className="text-[13px] text-muted-foreground">
                            Festa {dateBR(x.r.event_date, { day: "2-digit", month: "2-digit", year: "2-digit" })} · prazo {dateBR(x.due, { day: "2-digit", month: "2-digit" })}{" "}
                            <span className={cn("font-semibold", x.days < 0 ? "text-destructive" : x.days <= 7 ? "text-warning" : "")}>
                              {x.days < 0 ? `(${-x.days} ${-x.days === 1 ? "dia" : "dias"} de atraso)` : x.days === 0 ? "(hoje)" : `(em ${x.days} ${x.days === 1 ? "dia" : "dias"})`}
                            </span>
                          </p>
                        </button>
                        <span className="tabular shrink-0 text-right">
                          <span className="block font-bold">{brl(x.r.remaining)}</span>
                          <span className="block text-[11.5px] text-muted-foreground">de {brl(x.r.total_value)}</span>
                        </span>
                        {wa && (
                          <a href={wa} target="_blank" rel="noreferrer" aria-label="Cobrar no WhatsApp"
                            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-success px-3.5 text-[13px] font-semibold text-white hover:brightness-110">
                            <MessageCircle className="h-4 w-4" /> <span className="hidden sm:inline">Cobrar</span>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {rec.unknownCount > 0 && (
            <section className="rounded-[22px] border border-dashed border-border p-4">
              <button onClick={() => setShowUnknown((v) => !v)} className="flex w-full items-center gap-3 text-left">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{rec.unknownCount} reservas importadas sem pagamento informado</p>
                  <p className="text-[13px] text-muted-foreground">Somam {brl(rec.unknownTotal)}. Vieram do sistema antigo sem dizer quanto já foi pago; registre o que já entrou na ficha de cada uma para elas aparecerem aqui certinho.</p>
                </div>
                <ChevronDown className={cn("h-5 w-5 shrink-0 transition-transform", showUnknown && "rotate-180")} />
              </button>
              {showUnknown && (
                <div className="mt-3 space-y-1.5">
                  {unknownList.map((r) => (
                    <button key={r.id} onClick={() => setOpenRes(r.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[14px] hover:bg-tint/[0.05]">
                      <span className="tabular w-16 shrink-0 text-muted-foreground">{dateBR(r.event_date, { day: "2-digit", month: "2-digit", year: "2-digit" })}</span>
                      <span className="min-w-0 flex-1 truncate">{r.client_name}</span>
                      <span className="tabular shrink-0 font-semibold">{brl(r.total_value)}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {tab === "categorias" && (
        byCategory.rows.length === 0 ? (
          <EmptyState icon={ArrowUpRight} title="Sem despesas neste mês" text="Lance as despesas para ver para onde vai o dinheiro." />
        ) : (
          <div className="card space-y-4 p-5">
            {byCategory.rows.map((c, i) => (
              <div key={c.id}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[14.5px]">
                  <span className="font-semibold">{c.name}</span>
                  <span className="tabular"><b>{brl(c.v)}</b> <span className="text-muted-foreground">· {Math.round(c.pct * 100)}%</span></span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-tint/[0.07]">
                  <motion.div className="h-full rounded-full bg-gold" initial={{ width: 0 }} animate={{ width: `${Math.max(2, c.pct * 100)}%` }} transition={{ type: "spring", stiffness: 120, damping: 22, delay: i * 0.04 }} />
                </div>
              </div>
            ))}
            <p className="border-t border-border pt-3 text-right text-[14px]">Total <b className="tabular">{brl(byCategory.total)}</b></p>
          </div>
        )
      )}

      <EntryDialog edit={edit} onClose={() => setEdit(null)} />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
      <ReservationSheet reservationId={openRes} onClose={() => setOpenRes(null)} />
    </>
  );
}
