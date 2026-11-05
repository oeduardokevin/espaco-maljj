import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, ChevronRight, Clock, Eye, FileSignature, Globe, MessageCircle, Pencil, PenLine, Plus, Receipt as ReceiptIcon, Search, Trash2, Upload } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { DeleteReservationDialog, type DeleteTarget } from "@/components/reservations/DeleteReservationDialog";
import { ReservationSheet } from "@/components/reservations/ReservationSheet";
import { ReservationForm } from "@/components/reservations/ReservationForm";
import { fetchReservationById, useContracts, usePendingReceipts, type ContractListRow } from "@/data/queries";
import { contractLink } from "@/data/actions";
import { capVariants } from "@/lib/listMotion";
import { brl, dateBR, firstWord, PAYMENT_SHORT, PAYMENT_TONE, SOURCE_LABEL, waLink } from "@/lib/format";
import type { PaymentStatus, ReservationRow } from "@/lib/types";
import { ReceiptAiBadge } from "@/components/reservations/ReceiptAi";
import { cn } from "@/lib/utils";
import type { ContractStatus } from "@/lib/types";

type Filter = "todos" | ContractStatus;
const ITEM = { h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.3 } } };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function Contracts() {
  const { data: contracts, isLoading } = useContracts();
  const { data: receipts } = usePendingReceipts();
  const [filter, setFilter] = useState<Filter>("todos");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ReservationRow | null>(null);
  const [delTarget, setDelTarget] = useState<DeleteTarget | null>(null);

  async function edit(c: ContractListRow) {
    const r = await fetchReservationById(c.reservation_id).catch(() => null);
    if (r) setEditing(r);
  }

  const counts = useMemo(() => {
    const c = { todos: 0, aguardando_assinatura: 0, assinado: 0, cancelado: 0 } as Record<Filter, number>;
    for (const x of contracts ?? []) { c.todos++; c[x.status]++; }
    return c;
  }, [contracts]);

  const list = useMemo(() => {
    const t = norm(q.trim());
    return (contracts ?? []).filter((c) =>
      (filter === "todos" ? c.status !== "cancelado" : c.status === filter) &&
      (!t || norm(c.reservation?.client?.name ?? "").includes(t) || String(c.number).includes(t)),
    );
  }, [contracts, filter, q]);

  const tabs: { id: Filter; label: string }[] = [
    { id: "todos", label: "Ativos" },
    { id: "aguardando_assinatura", label: "A assinar" },
    { id: "assinado", label: "Assinados" },
    { id: "cancelado", label: "Cancelados" },
  ];

  return (
    <>
      <PageHeader
        title="Contratos"
        subtitle="Gerados do modelo, assinados com rubrica pelo link"
        actions={<Button onClick={() => setFormOpen(true)}><Plus /> Nova reserva</Button>}
      />

      {(receipts?.length ?? 0) > 0 && (
        <section className="mb-4 rounded-[22px] border border-warning/35 bg-warning/[0.07] p-4">
          <p className="mb-3 flex items-center gap-2 font-bold text-warning">
            <ReceiptIcon className="h-4 w-4" /> {receipts!.length} {receipts!.length === 1 ? "comprovante para conferir" : "comprovantes para conferir"}
          </p>
          <div className="space-y-2">
            {receipts!.map((r) => (
              <button key={r.id} onClick={() => r.reservation && setOpenId(r.reservation.id)} className="surface flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left hover:border-gold/40">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.reservation?.client?.name}</p>
                  <p className="text-[13px] text-muted-foreground">Evento em {r.reservation ? dateBR(r.reservation.event_date) : "—"} · enviado {new Date(r.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <ReceiptAiBadge r={r} />
                  {r.ai_amount != null && <span className="tabular text-[13px] font-bold">{brl(r.ai_amount)}</span>}
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="no-scrollbar -mx-4 overflow-x-auto px-4">
          <div className="glass inline-flex rounded-full p-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setFilter(t.id)}
                className={cn("relative flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[14px] font-semibold transition-colors sm:px-4",
                  filter === t.id ? "text-ink" : "text-foreground/70 hover:text-foreground")}
              >
                {filter === t.id && <motion.span layoutId="contracts-tab" className="glass-gold absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                <span className="relative">{t.label}</span>
                <span className="relative tabular text-[12px] opacity-70">{t.id === "todos" ? counts.todos - counts.cancelado : counts[t.id]}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
          <input className="field h-11 rounded-full pl-11" placeholder="Buscar por cliente ou nº" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {isLoading && <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-[68px]" />)}</div>}
      {!isLoading && list.length === 0 && (
        <EmptyState
          icon={FileSignature}
          title={(contracts?.length ?? 0) === 0 ? "Nenhum contrato ainda" : "Nada por aqui"}
          text={(contracts?.length ?? 0) === 0 ? "Gere o contrato pela ficha da reserva (na Agenda) ou crie uma nova reserva. As reservas feitas pelo site já chegam com contrato." : "Tente outro filtro."}
        />
      )}

      {list.length > 0 && (
        <div className="surface overflow-hidden rounded-[24px]">
          {/* Cabeçalho (computador) */}
          <div className="hidden grid-cols-[minmax(0,2fr)_0.95fr_1.2fr_1.45fr_1fr_150px] gap-4 border-b border-border px-5 py-3 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground lg:grid">
            <span>Cliente</span><span>Data</span><span>Valor</span><span>Contrato</span><span>Pagamento</span><span className="text-right">Ações</span>
          </div>
          {list.map((c, i) => {
            const r = c.reservation;
            const total = Number(r?.total_value ?? 0);
            const paid = (r?.payments ?? []).reduce((t, p) => t + Number(p.amount), 0);
            const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
            const pay = (r?.payment_status ?? "pendente") as PaymentStatus;
            const name = r?.client?.name ?? "—";
            const wa = c.status === "aguardando_assinatura"
              ? waLink(r?.client?.phone, `Olá, ${firstWord(name)}! Aqui é do Espaço Maljj. Segue o contrato da sua reserva para ${r ? dateBR(r.event_date) : ""}. É só abrir, ler e assinar: ${contractLink(c.token)}`)
              : waLink(r?.client?.phone, `Olá, ${firstWord(name)}! Aqui é do Espaço Maljj. Sua área do cliente, com contrato e pagamentos: ${contractLink(c.token)}`);
            const del = () => r && setDelTarget({ id: r.id, clientName: name, eventDate: r.event_date, eventDateEnd: r.event_date_end, contractNumber: c.number, paidTotal: paid });
            const actions = (
              <div className="flex items-center justify-end gap-0.5">
                {wa && <a href={wa} target="_blank" rel="noreferrer" title="Enviar pelo WhatsApp" aria-label="Enviar pelo WhatsApp" className="grid h-9 w-9 place-items-center rounded-full text-success transition-colors hover:bg-success/10"><MessageCircle className="h-[18px] w-[18px]" /></a>}
                <button onClick={() => setOpenId(c.reservation_id)} title="Ver" aria-label="Ver" className="grid h-9 w-9 place-items-center rounded-full text-foreground/75 transition-colors hover:bg-tint/[0.07] hover:text-foreground"><Eye className="h-[18px] w-[18px]" /></button>
                {r?.status !== "cancelada" && <button onClick={() => edit(c)} title="Editar" aria-label="Editar" className="grid h-9 w-9 place-items-center rounded-full text-foreground/75 transition-colors hover:bg-tint/[0.07] hover:text-foreground"><Pencil className="h-[17px] w-[17px]" /></button>}
                <button onClick={del} title="Excluir" aria-label="Excluir" className="grid h-9 w-9 place-items-center rounded-full text-destructive/80 transition-colors hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-[17px] w-[17px]" /></button>
              </div>
            );
            return (
              <motion.div key={c.id} initial="h" animate="s" variants={capVariants(ITEM, i)}
                className="border-b border-border px-4 py-3.5 last:border-b-0 lg:grid lg:grid-cols-[minmax(0,2fr)_0.95fr_1.2fr_1.45fr_1fr_150px] lg:items-center lg:gap-4 lg:px-5 lg:py-4">
                {/* Cliente */}
                <button onClick={() => setOpenId(c.reservation_id)} className="block min-w-0 text-left">
                  <p className="truncate text-[15px] font-semibold">{name}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted-foreground">
                    <span className="tabular">nº {String(c.number).padStart(4, "0")}</span>
                    <OriginChip source={r?.source} />
                    <span className="lg:hidden">· {r ? dateBR(r.event_date) : "—"}{r?.event_date_end ? ` a ${dateBR(r.event_date_end, { day: "2-digit", month: "2-digit" })}` : ""}</span>
                  </p>
                </button>
                {/* Data */}
                <p className="hidden text-[14.5px] tabular text-foreground/80 lg:block">
                  {r ? dateBR(r.event_date) : "—"}{r?.event_date_end ? <span className="block text-[12.5px] text-muted-foreground">a {dateBR(r.event_date_end)}</span> : null}
                </p>
                {/* Valor */}
                <div className="mt-3 lg:mt-0">
                  <div className="flex items-baseline justify-between gap-2 lg:block lg:text-right">
                    <span className="tabular text-[15px] font-bold">{r?.total_value == null ? "A definir" : brl(total)}</span>
                    <span className="tabular text-[12px] text-muted-foreground lg:hidden">{pct}% pago</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-tint/[0.08]">
                    <motion.div className="h-full rounded-full bg-gold" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
                  </div>
                  <p className="mt-1 hidden text-right text-[11.5px] tabular text-muted-foreground lg:block">{pct}% pago</p>
                </div>
                {/* Contrato + pagamento (+ ações no celular) */}
                <div className="mt-3 flex flex-wrap items-center gap-2 lg:contents">
                  <div className="lg:block"><ContractChip c={c} pay={pay} /></div>
                  <div className="lg:block"><span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold", PAYMENT_TONE[pay].chip)}><span className={cn("h-1.5 w-1.5 rounded-full", PAYMENT_TONE[pay].dot)} />{PAYMENT_SHORT[pay]}</span></div>
                  <div className="ml-auto lg:ml-0">{actions}</div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <ReservationSheet reservationId={openId} onClose={() => setOpenId(null)} />
      <ReservationForm open={formOpen} onOpenChange={setFormOpen} onSaved={(id) => setOpenId(id)} />
      <ReservationForm open={!!editing} onOpenChange={(o) => !o && setEditing(null)} editing={editing} onSaved={() => setEditing(null)} />
      <DeleteReservationDialog target={delTarget} onClose={() => setDelTarget(null)} />
    </>
  );
}

function OriginChip({ source }: { source?: string }) {
  const map: Record<string, { label: string; icon: typeof Globe; cls: string }> = {
    site: { label: "Site", icon: Globe, cls: "border-gold/35 bg-gold/10 text-gold-soft" },
    painel: { label: "Painel", icon: PenLine, cls: "border-border bg-tint/[0.05] text-foreground/70" },
    importacao: { label: "Importada", icon: Upload, cls: "border-border bg-tint/[0.05] text-foreground/70" },
  };
  const m = map[source ?? ""] ?? { label: SOURCE_LABEL[source ?? ""] ?? "Painel", icon: PenLine, cls: "border-border bg-tint/[0.05] text-foreground/70" };
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-semibold", m.cls)}><m.icon className="h-3 w-3" />{m.label}</span>;
}

/** Contrato: aguardando assinatura · assinado · confirmado (assinado e com sinal) · cancelado. */
function ContractChip({ c, pay }: { c: ContractListRow; pay: PaymentStatus }) {
  if (c.status === "cancelado" || c.reservation?.status === "cancelada")
    return <span className="inline-flex rounded-full border border-border bg-tint/[0.05] px-2.5 py-1 text-[12px] font-semibold text-muted-foreground">Cancelado</span>;
  if (c.status === "assinado" && (pay === "sinal_pago" || pay === "pago"))
    return <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/12 px-2.5 py-1 text-[12px] font-semibold text-success"><CheckCircle2 className="h-3.5 w-3.5" />Confirmado</span>;
  if (c.status === "assinado")
    return <span className="inline-flex items-center gap-1.5 rounded-full border border-[hsl(255_60%_60%/0.35)] bg-[hsl(255_60%_60%/0.10)] px-2.5 py-1 text-[12px] font-semibold text-[hsl(255_45%_52%)] dark:text-[hsl(255_70%_75%)]"><PenLine className="h-3.5 w-3.5" />Assinado</span>;
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-warning/30 bg-warning/12 px-2.5 py-1 text-[12px] font-semibold text-warning"><Clock className="h-3.5 w-3.5" />Aguardando assinatura</span>;
}
