import { useDeferredValue, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { AlertTriangle, CalendarDays, ChevronRight, Mail, MapPin, MessageCircle, Phone, Search, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fetchClientReservations, useAllReservations, useClients } from "@/data/queries";
import { capVariants } from "@/lib/listMotion";
import { cn } from "@/lib/utils";
import { todayISO } from "@/lib/dates";
import {
  KIND_LABEL, PAYMENT_SHORT, PAYMENT_TONE, brl, dateBR, formatCpf, formatPhone, timeSlotLabel, waLink, firstWord,
} from "@/lib/format";
import type { Client } from "@/lib/types";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ITEM = { h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.3 } } };

function initials(name: string) {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

function ClientDetail({ client, onClose }: { client: Client | null; onClose: () => void }) {
  const { data: history, isLoading } = useQuery({
    queryKey: ["client-res", client?.id],
    queryFn: () => fetchClientReservations(client!.id),
    enabled: !!client,
  });
  const wa = waLink(client?.phone, client ? `Olá, ${firstWord(client.name)}! Aqui é do Espaço Maljj.` : undefined);
  const address = client
    ? [client.street && `${client.street}${client.number ? ", " + client.number : ""}`, client.district, client.city]
        .filter(Boolean).join(" · ") || client.address_raw
    : null;

  return (
    <Dialog open={!!client} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        {client && (
          <>
            <div className="flex items-center gap-4 pr-6">
              <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gold/15 text-lg font-bold text-gold-soft">
                {initials(client.name)}
              </div>
              <div className="min-w-0">
                <DialogTitle className="truncate">{client.name}</DialogTitle>
                <DialogDescription>CPF {formatCpf(client.cpf)}</DialogDescription>
              </div>
            </div>

            <div className="grid gap-2 text-[14px]">
              {client.phone && (
                <div className="flex items-center gap-3"><Phone className="h-4 w-4 text-muted-foreground" />{formatPhone(client.phone)}</div>
              )}
              {client.email && (
                <div className="flex items-center gap-3"><Mail className="h-4 w-4 text-muted-foreground" /><span className="truncate">{client.email}</span></div>
              )}
              {address && (
                <div className="flex items-start gap-3"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />{address}</div>
              )}
            </div>

            {wa && (
              <a
                href={wa}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-success/12 font-semibold text-success hover:bg-success/20"
              >
                <MessageCircle className="h-4 w-4" /> Conversar no WhatsApp
              </a>
            )}

            <div>
              <p className="label mb-2">Reservas</p>
              {isLoading && <div className="skeleton h-20" />}
              <div className="space-y-2">
                {(history ?? []).map((r) => (
                  <div key={r.id} className={cn("surface rounded-2xl p-3.5", r.conflicts > 0 && "border-destructive/40")}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold">
                        {dateBR(r.event_date)}
                        {r.event_date_end && ` e ${dateBR(r.event_date_end, { day: "2-digit", month: "2-digit" })}`}
                      </p>
                      <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-semibold", PAYMENT_TONE[r.payment_status].chip)}>
                        {PAYMENT_SHORT[r.payment_status]}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-muted-foreground">
                      {r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)} ·{" "}
                      {r.total_value == null ? "valor a definir" : brl(r.total_value)}
                      {r.status === "cancelada" && " · cancelada"}
                    </p>
                    {r.conflicts > 0 && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-destructive">
                        <AlertTriangle className="h-3.5 w-3.5" /> Data em conflito com outra reserva
                      </p>
                    )}
                  </div>
                ))}
                {!isLoading && (history ?? []).length === 0 && <p className="text-sm text-muted-foreground">Nenhuma reserva.</p>}
              </div>
            </div>

            {client.source === "importacao" && (
              <p className="text-xs text-muted-foreground">Cadastro importado do PDF de reservas. Endereço e pagamentos podem ser completados aos poucos.</p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function Clients() {
  const { data: clients, isLoading } = useClients();
  const { data: reservations } = useAllReservations();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q);
  const [open, setOpen] = useState<Client | null>(null);
  const today = todayISO();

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
      <PageHeader title="Clientes" subtitle={clients ? `${clients.length} clientes cadastrados` : "Cadastro, histórico de reservas e pagamentos"} />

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
              onClick={() => setOpen(c)}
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

      <ClientDetail client={open} onClose={() => setOpen(null)} />
    </>
  );
}
