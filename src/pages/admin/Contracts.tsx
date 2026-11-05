import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Ban, CheckCircle2, ChevronRight, Clock, Eye, FileSignature, Globe, Layers, MessageCircle, Pencil, PenLine, Plus, Receipt as ReceiptIcon, Search, Trash2, Upload } from "lucide-react";
import { Avatar, Chip, IconAction, KpiCard, Progress, type Tone } from "@/components/kit";
import { openNewReservation } from "@/lib/uiEvents";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { DeleteReservationDialog, type DeleteTarget } from "@/components/reservations/DeleteReservationDialog";
import { ReservationSheet } from "@/components/reservations/ReservationSheet";
import { ReservationForm } from "@/components/reservations/ReservationForm";
import { fetchReservationById, useContracts, usePendingReceipts, type ContractListRow } from "@/data/queries";
import { contractLink } from "@/data/actions";
import { capVariants } from "@/lib/listMotion";
import { brl, dateBR, firstWord, PAYMENT_SHORT, periodShort, SOURCE_LABEL, spanDays, waLink } from "@/lib/format";
import type { PaymentStatus, ReservationRow } from "@/lib/types";
import { ReceiptAiBadge } from "@/components/reservations/ReceiptAi";
import { cn } from "@/lib/utils";
import type { ContractStatus } from "@/lib/types";

type Filter = "todos" | ContractStatus | "confirmados";
const PAY_TONE: Record<PaymentStatus, Tone> = { nao_informado: "muted", pendente: "warning", sinal_pago: "gold", pago: "success" };
const isConfirmed = (c: ContractListRow) => c.status === "assinado" && (c.reservation?.payment_status === "sinal_pago" || c.reservation?.payment_status === "pago");
const ITEM = { h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.3 } } };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function Contracts() {
  const { data: contracts, isLoading } = useContracts();
  const { data: receipts } = usePendingReceipts();
  const [params, setParams] = useSearchParams();
  const fParam = params.get("filtro") as Filter | null;
  const filter: Filter = fParam && ["todos", "aguardando_assinatura", "assinado", "confirmados", "cancelado"].includes(fParam) ? fParam : "todos";
  const setFilter = (f: Filter) => setParams((p) => { const n = new URLSearchParams(p); if (f === "todos") n.delete("filtro"); else n.set("filtro", f); return n; }, { replace: true });
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ReservationRow | null>(null);
  const [delTarget, setDelTarget] = useState<DeleteTarget | null>(null);

  async function edit(c: ContractListRow) {
    const r = await fetchReservationById(c.reservation_id).catch(() => null);
    if (r) setEditing(r);
  }

  const counts = useMemo(() => {
    const c = { todos: 0, aguardando_assinatura: 0, assinado: 0, cancelado: 0, confirmados: 0 } as Record<Filter, number>;
    for (const x of contracts ?? []) { c.todos++; c[x.status]++; if (isConfirmed(x)) c.confirmados++; }
    return c;
  }, [contracts]);

  const list = useMemo(() => {
    const t = norm(q.trim());
    return (contracts ?? []).filter((c) =>
      (filter === "todos" ? c.status !== "cancelado" : filter === "confirmados" ? isConfirmed(c) : c.status === filter) &&
      (!t || norm(c.reservation?.client?.name ?? "").includes(t) || String(c.number).includes(t)),
    );
  }, [contracts, filter, q]);

  return (
    <>
      <PageHeader
        title="Contratos"
        icon={FileSignature}
        tone="info"
        subtitle="Reservas, assinaturas e pagamentos — toque numa linha para abrir a ficha"
        actions={<Button onClick={() => openNewReservation()} className="hidden sm:inline-flex lg:hidden"><Plus /> Nova reserva</Button>}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard icon={Layers} tone="espresso" label="Ativos" value={counts.todos - counts.cancelado} hint="Todos menos cancelados" onClick={() => setFilter("todos")} active={filter === "todos"} loading={isLoading} />
        <KpiCard icon={Clock} tone="warning" label="Aguardando assinatura" value={counts.aguardando_assinatura} hint="Envie o link pelo WhatsApp" onClick={() => setFilter("aguardando_assinatura")} active={filter === "aguardando_assinatura"} loading={isLoading} />
        <KpiCard icon={PenLine} tone="info" label="Assinados" value={counts.assinado} hint={`${counts.confirmados} já com sinal`} onClick={() => setFilter("assinado")} active={filter === "assinado"} loading={isLoading} />
        <KpiCard icon={CheckCircle2} tone="success" label="Confirmados" value={counts.confirmados} hint="Assinados e com sinal pago" onClick={() => setFilter("confirmados")} active={filter === "confirmados"} loading={isLoading} />
      </div>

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
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
          <input className="field h-11 rounded-full pl-11 shadow-card" placeholder="Buscar por cliente ou nº do contrato" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button onClick={() => setFilter(filter === "cancelado" ? "todos" : "cancelado")} className={cn("inline-flex h-11 items-center gap-2 rounded-full border px-4 text-[14px] font-semibold transition-colors", filter === "cancelado" ? "border-espresso bg-espresso text-espresso-fg dark:border-gold dark:bg-gold dark:text-ink" : "border-border bg-surface text-foreground/75 shadow-card hover:border-gold/45")}>
          <Ban className="h-4 w-4" /> Cancelados <span className="tabular text-[12px] opacity-70">{counts.cancelado}</span>
        </button>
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
        <div className="card overflow-hidden">
          {/* Cabeçalho (computador) */}
          <div className="th hidden grid-cols-[minmax(0,2.1fr)_1fr_1.2fr_1.25fr_1fr_140px] gap-4 border-b border-border bg-tint/[0.025] px-5 py-3 lg:grid">
            <span>Cliente</span><span>Data</span><span className="text-right">Valor</span><span>Contrato</span><span>Pagamento</span><span className="text-right">Ações</span>
          </div>
          {list.map((c, i) => {
            const r = c.reservation;
            const total = Number(r?.total_value ?? 0);
            const paid = (r?.payments ?? []).reduce((t, p) => t + Number(p.amount), 0);
            const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
            const pay = (r?.payment_status ?? "pendente") as PaymentStatus;
            const name = r?.client?.name ?? "—";
            const nDays = r ? spanDays(r.event_date, r.event_date_end) : 1;
            const wa = c.status === "aguardando_assinatura"
              ? waLink(r?.client?.phone, `Olá, ${firstWord(name)}! Aqui é do Espaço Maljj. Segue o contrato da sua reserva para ${r ? periodShort(r.event_date, r.event_date_end) : ""}. É só abrir, ler e assinar: ${contractLink(c.token)}`)
              : waLink(r?.client?.phone, `Olá, ${firstWord(name)}! Aqui é do Espaço Maljj. Sua área do cliente, com contrato e pagamentos: ${contractLink(c.token)}`);
            const del = () => r && setDelTarget({ id: r.id, clientName: name, eventDate: r.event_date, eventDateEnd: r.event_date_end, contractNumber: c.number, paidTotal: paid });
            const stop = (e: React.MouseEvent) => e.stopPropagation();
            const actions = (
              <div className="flex items-center justify-end gap-0.5" onClick={stop}>
                {wa && <a href={wa} target="_blank" rel="noreferrer" title="Enviar pelo WhatsApp" aria-label="Enviar pelo WhatsApp" className="grid h-9 w-9 place-items-center rounded-full text-success transition-colors hover:bg-success/10"><MessageCircle className="h-[18px] w-[18px]" /></a>}
                <IconAction icon={Eye} label="Abrir ficha" onClick={() => setOpenId(c.reservation_id)} />
                {r?.status !== "cancelada" && <IconAction icon={Pencil} label="Editar" onClick={() => edit(c)} />}
                <IconAction icon={Trash2} label="Excluir" tone="danger" onClick={del} />
              </div>
            );
            return (
              <motion.div
                key={c.id}
                initial="h"
                animate="s"
                variants={capVariants(ITEM, i)}
                role="button"
                tabIndex={0}
                onClick={() => setOpenId(c.reservation_id)}
                onKeyDown={(e) => { if (e.key === "Enter") setOpenId(c.reservation_id); }}
                className="cursor-pointer border-b border-border px-4 py-3.5 transition-colors last:border-b-0 hover:bg-gold/[0.04] focus-visible:bg-gold/[0.06] focus-visible:outline-none lg:grid lg:grid-cols-[minmax(0,2.1fr)_1fr_1.2fr_1.25fr_1fr_140px] lg:items-center lg:gap-4 lg:px-5"
              >
                {/* Cliente */}
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={name} />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold">{name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted-foreground">
                      <span className="tabular">nº {String(c.number).padStart(4, "0")}</span>
                      <OriginChip source={r?.source} />
                      <span className="lg:hidden">· {r ? periodShort(r.event_date, r.event_date_end) : "—"}</span>
                    </p>
                  </div>
                </div>
                {/* Data */}
                <div className="hidden lg:block">
                  <p className="tabular text-[14px] font-semibold">{r ? dateBR(r.event_date) : "—"}</p>
                  <p className="text-[12px] text-muted-foreground">{nDays > 1 ? `${nDays} diárias · até ${r ? dateBR(r.event_date_end!, { day: "2-digit", month: "2-digit" }) : ""}` : r ? new Date(r.event_date + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long" }) : ""}</p>
                </div>
                {/* Valor */}
                <div className="mt-3 lg:mt-0">
                  <div className="flex items-baseline justify-between gap-2 lg:justify-end">
                    <span className="tabular text-[15px] font-bold">{r?.total_value == null ? "A definir" : brl(total)}</span>
                    <span className="tabular text-[12px] text-muted-foreground lg:hidden">{pct}% pago</span>
                  </div>
                  <Progress value={pct} tone={pct >= 100 ? "success" : "gold"} className="mt-1.5" />
                  <p className="mt-1 hidden text-right text-[11.5px] tabular text-muted-foreground lg:block">{pct}% pago</p>
                </div>
                {/* Contrato + pagamento (+ ações no celular) */}
                <div className="mt-3 flex flex-wrap items-center gap-2 lg:contents">
                  <div className="lg:block"><ContractChip c={c} pay={pay} /></div>
                  <div className="lg:block"><Chip tone={PAY_TONE[pay]} dot>{PAYMENT_SHORT[pay]}</Chip></div>
                  <div className="ml-auto lg:ml-0">{actions}</div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <ReservationSheet reservationId={openId} onClose={() => setOpenId(null)} />
      <ReservationForm open={!!editing} onOpenChange={(o) => !o && setEditing(null)} editing={editing} onSaved={() => setEditing(null)} />
      <DeleteReservationDialog target={delTarget} onClose={() => setDelTarget(null)} />
    </>
  );
}

function OriginChip({ source }: { source?: string }) {
  if (source === "site") return <Chip tone="gold" icon={Globe} className="px-2 py-0 text-[11px]">Site</Chip>;
  if (source === "importacao") return <Chip tone="muted" icon={Upload} className="px-2 py-0 text-[11px]">Importada</Chip>;
  return <Chip tone="muted" icon={PenLine} className="px-2 py-0 text-[11px]">{source && SOURCE_LABEL[source] && source !== "painel" ? SOURCE_LABEL[source] : "Painel"}</Chip>;
}

/** Contrato: aguardando assinatura · assinado · confirmado (assinado e com sinal) · cancelado. */
function ContractChip({ c, pay }: { c: ContractListRow; pay: PaymentStatus }) {
  if (c.status === "cancelado" || c.reservation?.status === "cancelada") return <Chip tone="muted" icon={Ban}>Cancelado</Chip>;
  if (c.status === "assinado" && (pay === "sinal_pago" || pay === "pago")) return <Chip tone="success" icon={CheckCircle2}>Confirmado</Chip>;
  if (c.status === "assinado") return <Chip tone="info" icon={PenLine}>Assinado</Chip>;
  return <Chip tone="warning" icon={Clock}>Aguardando assinatura</Chip>;
}
