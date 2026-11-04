import { useDeferredValue, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CalendarDays, ChevronRight, Search, UserPlus, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { ClientDetail } from "@/components/clients/ClientDetail";
import { ClientEditDialog } from "@/components/clients/ClientEditDialog";
import { ReservationSheet } from "@/components/reservations/ReservationSheet";
import { ReservationForm } from "@/components/reservations/ReservationForm";
import { useAllReservations, useClients } from "@/data/queries";
import { capVariants } from "@/lib/listMotion";
import { todayISO } from "@/lib/dates";
import { dateBR, formatCpf, formatPhone, initials } from "@/lib/format";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ITEM = { h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.3 } } };

export default function Clients() {
  const { data: clients, isLoading } = useClients();
  const { data: reservations } = useAllReservations();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q);
  const [openId, setOpenId] = useState<string | null>(null);
  const [edit, setEdit] = useState<"novo" | "editar" | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [newRes, setNewRes] = useState(false);
  const today = todayISO();
  const open = useMemo(() => (clients ?? []).find((c) => c.id === openId) ?? null, [clients, openId]);

  const stats = useMemo(() => {
    const m = new Map<string, { count: number; next?: string }>();
    for (const r of reservations ?? []) {
      const s = m.get(r.client_id) ?? { count: 0 };
      s.count++;
      if (r.event_date >= today && (!s.next || r.event_date < s.next)) s.next = r.event_date;
      m.set(r.client_id, s);
    }
    return m;
  }, [reservations, today]);

  const filtered = useMemo(() => {
    const list = clients ?? [];
    const t = norm(query.trim());
    if (!t) return list;
    const digits = t.replace(/\D/g, "");
    return list.filter((c) =>
      norm(c.name).includes(t) ||
      (c.email || "").toLowerCase().includes(t) ||
      (digits.length >= 3 && ((c.cpf || "").includes(digits) || (c.phone || "").includes(digits))),
    );
  }, [clients, query]);

  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle={clients ? `${clients.length} clientes cadastrados` : "Cadastro, histórico de reservas e pagamentos"}
        actions={<Button onClick={() => setEdit("novo")}><UserPlus /> Novo cliente</Button>}
      />

      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
        <input
          className="field pl-11"
          placeholder="Buscar por nome, CPF ou telefone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          inputMode="search"
        />
      </div>

      {isLoading && (
        <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-[68px]" />)}</div>
      )}

      {!isLoading && filtered.length === 0 && (
        <EmptyState icon={Users} title={q ? "Nenhum cliente encontrado" : "Nenhum cliente ainda"} text={q ? "Tente outro nome, CPF ou telefone." : undefined} />
      )}

      <div className="space-y-2">
        {filtered.map((c, i) => {
          const s = stats.get(c.id);
          return (
            <motion.button
              key={c.id}
              initial="h"
              animate="s"
              variants={capVariants(ITEM, i)}
              onClick={() => setOpenId(c.id)}
              className="surface flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors hover:border-gold/40"
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/12 text-[13px] font-bold text-gold-soft">
                {initials(c.name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{c.name}</p>
                <p className="truncate text-[13px] text-muted-foreground">
                  {formatPhone(c.phone)} · CPF {formatCpf(c.cpf)}
                </p>
              </div>
              <div className="hidden text-right sm:block">
                <p className="text-[13px] font-semibold">{s?.count ?? 0} {s?.count === 1 ? "reserva" : "reservas"}</p>
                {s?.next && (
                  <p className="flex items-center justify-end gap-1 text-[12px] text-muted-foreground">
                    <CalendarDays className="h-3 w-3" /> {dateBR(s.next)}
                  </p>
                )}
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </motion.button>
          );
        })}
      </div>

      <ClientDetail
        client={open}
        onClose={() => setOpenId(null)}
        onEdit={() => setEdit("editar")}
        onOpenReservation={setSheetId}
        onNewReservation={() => setNewRes(true)}
      />
      <ClientEditDialog
        open={edit !== null}
        onOpenChange={(o) => !o && setEdit(null)}
        client={edit === "editar" ? open : null}
        onSaved={(id) => setOpenId(id)}
      />
      <ReservationSheet reservationId={sheetId} onClose={() => setSheetId(null)} />
      <ReservationForm open={newRes} onOpenChange={setNewRes} initialClient={open} onSaved={(id) => setSheetId(id)} />
    </>
  );
}
