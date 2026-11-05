import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ChevronRight, FileSignature, Plus, Receipt as ReceiptIcon, Search } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { ContractStatusBadge } from "@/components/contract/ContractViewer";
import { ReservationSheet } from "@/components/reservations/ReservationSheet";
import { ReservationForm } from "@/components/reservations/ReservationForm";
import { useContracts, usePendingReceipts } from "@/data/queries";
import { capVariants } from "@/lib/listMotion";
import { brl, dateBR } from "@/lib/format";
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

      <div className="space-y-2">
        {list.map((c, i) => (
          <motion.button
            key={c.id}
            initial="h"
            animate="s"
            variants={capVariants(ITEM, i)}
            onClick={() => setOpenId(c.reservation_id)}
            className="surface flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors hover:border-gold/40"
          >
            <div className="grid h-10 w-12 shrink-0 place-items-center rounded-xl bg-gold/12 text-[13px] font-bold tabular text-gold-soft">
              {String(c.number).padStart(4, "0")}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{c.reservation?.client?.name ?? "—"}</p>
              <p className="text-[13px] text-muted-foreground">
                Evento {c.reservation ? dateBR(c.reservation.event_date) : "—"}
                {c.signed_at ? ` · assinado em ${dateBR(c.signed_at.slice(0, 10))}` : c.viewed_at ? " · aberto pelo cliente" : " · ainda não aberto"}
              </p>
            </div>
            <div className="hidden sm:block"><ContractStatusBadge c={c} /></div>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </motion.button>
        ))}
      </div>

      <ReservationSheet reservationId={openId} onClose={() => setOpenId(null)} />
      <ReservationForm open={formOpen} onOpenChange={setFormOpen} onSaved={(id) => setOpenId(id)} />
    </>
  );
}
