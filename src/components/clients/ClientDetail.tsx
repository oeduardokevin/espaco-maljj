import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertTriangle, CalendarPlus, ChevronRight, FileSignature, IdCard, Mail, MapPin, MessageCircle, NotebookPen, Pencil, Phone,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fetchClientReservations, useContracts } from "@/data/queries";
import { capVariants } from "@/lib/listMotion";
import { cn } from "@/lib/utils";
import {
  KIND_LABEL, LEAD_LABEL, PAYMENT_SHORT, PAYMENT_TONE, SOURCE_LABEL, brl, periodShort, spanDays, formatCpf, formatPhone, timeSlotLabel, waLink, firstWord, initials,
} from "@/lib/format";
import type { Client } from "@/lib/types";

const ITEM = { h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.28 } } };

function DateTile({ iso, muted }: { iso: string; muted?: boolean }) {
  const d = new Date(iso + "T12:00:00");
  const mon = d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  return (
    <div className={cn("grid h-14 w-14 shrink-0 place-items-center rounded-2xl text-center leading-none", muted ? "bg-tint/[0.05] text-muted-foreground" : "bg-gold/12 text-gold-soft")}>
      <div>
        <p className="tabular text-[19px] font-bold">{String(d.getDate()).padStart(2, "0")}</p>
        <p className="mt-1 text-[11px] font-semibold">{mon} {String(d.getFullYear()).slice(2)}</p>
      </div>
    </div>
  );
}

/** Ficha do cliente: resumo financeiro, contato e histórico de reservas com contrato. */
export function ClientDetail({
  client, onClose, onEdit, onOpenReservation, onNewReservation,
}: {
  client: Client | null;
  onClose: () => void;
  onEdit: () => void;
  onOpenReservation: (id: string) => void;
  onNewReservation: () => void;
}) {
  const { data: history, isLoading } = useQuery({
    queryKey: ["client-res", client?.id],
    queryFn: () => fetchClientReservations(client!.id),
    enabled: !!client,
  });
  const { data: contracts } = useContracts();

  const contractByRes = useMemo(() => {
    const m = new Map<string, { status: string; number: number }>();
    for (const c of contracts ?? []) if (c.status !== "cancelado") m.set(c.reservation_id, { status: c.status, number: c.number });
    return m;
  }, [contracts]);

  const totals = useMemo(() => {
    const active = (history ?? []).filter((r) => r.status !== "cancelada");
    const contracted = active.reduce((s, r) => s + (r.total_value ?? 0), 0);
    const paid = active.reduce((s, r) => s + (r.paid_total ?? 0), 0);
    const undefinedValue = active.some((r) => r.total_value == null);
    return { count: active.length, contracted, paid, remaining: Math.max(contracted - paid, 0), undefinedValue };
  }, [history]);

  const wa = waLink(client?.phone, client ? `Olá, ${firstWord(client.name)}! Aqui é do Espaço Maljj.` : undefined);
  const address = client
    ? [
        client.street && `${client.street}${client.number ? ", " + client.number : ""}${client.complement ? " – " + client.complement : ""}`,
        client.district,
        client.city && `${client.city}${client.state ? "/" + client.state : ""}`,
      ].filter(Boolean).join(" · ") || client.address_raw
    : null;
  const since = client ? new Date(client.created_at).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) : "";

  const stats = [
    { label: totals.count === 1 ? "Reserva" : "Reservas", value: String(totals.count) },
    { label: "Contratado", value: brl(totals.contracted) + (totals.undefinedValue ? "*" : "") },
    { label: "Pago", value: brl(totals.paid), tone: "text-success" },
    { label: "Falta", value: brl(totals.remaining), tone: totals.remaining > 0 ? "text-warning" : "" },
  ];

  return (
    <Dialog open={!!client} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl" hideGrab>
        {client && (
          <>
            {/* Cabeçalho */}
            <div className="hero-espresso -mx-6 -mt-6 px-6 pb-5 pt-7 sm:-mx-7 sm:-mt-7 sm:rounded-t-2xl sm:px-7">
              <div className="flex items-center gap-4 pr-6">
                <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gold/20 text-lg font-bold text-gold-bright ring-1 ring-gold/35">
                  {initials(client.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <DialogTitle className="truncate text-[22px] font-bold text-espresso-fg">{client.name}</DialogTitle>
                  <DialogDescription className="mt-0.5 text-espresso-muted">
                    Cliente desde {since}
                    {client.lead_source && ` · veio por ${LEAD_LABEL[client.lead_source]}`}
                  </DialogDescription>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-3 gap-2">
                <button onClick={onEdit} className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 text-[14px] font-semibold text-espresso-fg hover:bg-white/[0.12]">
                  <Pencil className="h-4 w-4 text-gold-bright" /> Editar
                </button>
                {wa ? (
                  <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-success px-3 text-[14px] font-semibold text-white hover:brightness-110">
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </a>
                ) : (
                  <span className="inline-flex h-11 items-center justify-center rounded-full bg-white/[0.05] px-3 text-[13px] text-espresso-muted">Sem WhatsApp</span>
                )}
                <button onClick={onNewReservation} className="glass-gold inline-flex h-11 items-center justify-center gap-2 rounded-full px-3 text-[14px] font-semibold">
                  <CalendarPlus className="h-4 w-4" /> Reservar
                </button>
              </div>
            </div>

            {/* Resumo */}
            <div className="card grid grid-cols-2 overflow-hidden sm:grid-cols-4">
              {stats.map((s, i) => (
                <div key={s.label} className={cn("px-4 py-3", i % 2 === 1 && "border-l border-border/70", i >= 2 && "border-t border-border/70 sm:border-t-0", i === 2 && "sm:border-l")}>
                  <p className="text-[12px] text-muted-foreground">{s.label}</p>
                  <p className={cn("tabular mt-0.5 truncate text-[16px] font-bold", s.tone)}>{isLoading ? "—" : s.value}</p>
                </div>
              ))}
            </div>
            {totals.undefinedValue && <p className="-mt-3 text-[12px] text-muted-foreground">* Há reserva com valor a definir.</p>}

            {/* Contato */}
            <div className="card grid gap-2.5 p-4 text-[14px]">
              <div className="flex items-center gap-3"><IdCard className="h-4 w-4 shrink-0 text-muted-foreground" />{client.cpf ? `CPF ${formatCpf(client.cpf)}` : <span className="text-muted-foreground">CPF não informado</span>}</div>
              <div className="flex items-center gap-3"><Phone className="h-4 w-4 shrink-0 text-muted-foreground" />{client.phone ? formatPhone(client.phone) : <span className="text-muted-foreground">Sem telefone</span>}</div>
              <div className="flex items-center gap-3"><Mail className="h-4 w-4 shrink-0 text-muted-foreground" />{client.email ? <span className="truncate">{client.email}</span> : <span className="text-muted-foreground">Sem e-mail</span>}</div>
              <div className="flex items-start gap-3"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />{address || <span className="text-muted-foreground">Sem endereço</span>}</div>
              {client.notes && (
                <div className="flex items-start gap-3 border-t border-border/70 pt-2.5"><NotebookPen className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><p className="whitespace-pre-line">{client.notes}</p></div>
              )}
            </div>

            {/* Histórico */}
            <div>
              <div className="mb-2 flex items-baseline justify-between">
                <p className="label">Histórico de reservas</p>
                <p className="text-[12px] text-muted-foreground">{SOURCE_LABEL[client.source] ?? ""}</p>
              </div>
              {isLoading && <div className="space-y-2"><div className="skeleton h-[84px]" /><div className="skeleton h-[84px]" /></div>}
              <div className="space-y-2">
                {(history ?? []).map((r, i) => {
                  const canceled = r.status === "cancelada";
                  const contract = contractByRes.get(r.id);
                  const pct = r.total_value ? Math.min(100, Math.round(((r.paid_total ?? 0) / r.total_value) * 100)) : 0;
                  return (
                    <motion.button
                      key={r.id}
                      initial="h"
                      animate="s"
                      variants={capVariants(ITEM, i)}
                      onClick={() => onOpenReservation(r.id)}
                      className={cn(
                        "card card-hover flex w-full items-center gap-3 p-3 text-left",
                        canceled && "opacity-60",
                        r.conflicts > 0 && !canceled && "border-destructive/40",
                      )}
                    >
                      <DateTile iso={r.event_date} muted={canceled} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-[14px] font-semibold">
                            {r.kind !== "diaria" ? KIND_LABEL[r.kind] : spanDays(r.event_date, r.event_date_end) > 1 ? `${spanDays(r.event_date, r.event_date_end)} diárias · ${periodShort(r.event_date, r.event_date_end)}` : timeSlotLabel(r.time_slot)}
                          </p>
                          <p className="tabular shrink-0 text-[14px] font-bold">{r.total_value == null ? "a definir" : brl(r.total_value)}</p>
                        </div>
                        {!canceled && r.total_value != null && (
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-tint/[0.07]">
                            <div className="h-full rounded-full bg-gradient-to-r from-gold to-gold-deep" style={{ width: `${pct}%` }} />
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {canceled ? (
                            <span className="rounded-full border border-tint/15 bg-tint/[0.05] px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Cancelada</span>
                          ) : (
                            <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", PAYMENT_TONE[r.payment_status].chip)}>
                              {PAYMENT_SHORT[r.payment_status]}
                            </span>
                          )}
                          {contract && (
                            <span className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                              contract.status === "assinado" ? "border-success/30 bg-success/10 text-success" : "border-warning/30 bg-warning/10 text-warning",
                            )}>
                              <FileSignature className="h-3 w-3" /> {contract.status === "assinado" ? "Contrato assinado" : "Contrato a assinar"}
                            </span>
                          )}
                          {r.conflicts > 0 && !canceled && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-destructive"><AlertTriangle className="h-3 w-3" /> Conflito de data</span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </motion.button>
                  );
                })}
                {!isLoading && (history ?? []).length === 0 && (
                  <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">Nenhuma reserva ainda.</p>
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
