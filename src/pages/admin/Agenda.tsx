import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Eye, FileSignature, Gift, List, Lock, MessageCircle,
  PartyPopper, Phone, Plus, Sparkles, Wrench,
} from "lucide-react";
import {
  addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth,
  startOfMonth, startOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatCard } from "@/components/StatCard";
import { useCalendarData, useReservationExtras, useSettings } from "@/data/queries";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ReservationSheet } from "@/components/reservations/ReservationSheet";
import { ReservationForm } from "@/components/reservations/ReservationForm";
import { BlockDialog } from "@/components/reservations/BlockDialog";
import { ContractStatusBadge, ContractViewer } from "@/components/contract/ContractViewer";
import { cn } from "@/lib/utils";
import { todayISO } from "@/lib/dates";
import {
  KIND_LABEL, PAYMENT_LABEL, PAYMENT_SHORT, PAYMENT_TONE, brl, dateLong, firstWord, formatPhone, timeSlotLabel, waLink,
} from "@/lib/format";
import type { Block, Holiday, PaymentStatus, ReservationRow } from "@/lib/types";
import { capVariants } from "@/lib/listMotion";

type View = "mes" | "semana" | "lista";
type PayFilter = "todos" | PaymentStatus | "conflito";

const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const iso = (d: Date) => format(d, "yyyy-MM-dd");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface DayInfo {
  date: string;
  reservations: ReservationRow[];
  block?: Block;
  holiday?: Holiday;
}

/** Indexa reservas (inclusive o 2º dia de pacote), bloqueios e feriados por data. */
function buildIndex(reservations: ReservationRow[], blocks: Block[], holidays: Holiday[]) {
  const map = new Map<string, DayInfo>();
  const get = (d: string) => {
    let v = map.get(d);
    if (!v) { v = { date: d, reservations: [] }; map.set(d, v); }
    return v;
  };
  for (const r of reservations) {
    get(r.event_date).reservations.push(r);
    if (r.event_date_end) get(r.event_date_end).reservations.push(r);
  }
  for (const b of blocks) get(b.date).block = b;
  for (const h of holidays) if (h.active) get(h.date).holiday = h;
  return map;
}

function matches(r: ReservationRow, f: PayFilter) {
  if (f === "todos") return true;
  if (f === "conflito") return r.conflicts > 0;
  return r.payment_status === f;
}

/* ── Peças ─────────────────────────────────────────────────────────────── */
function Chip({ r, compact, onOpen }: { r: ReservationRow; compact?: boolean; onOpen: (id: string) => void }) {
  const tone = PAYMENT_TONE[r.payment_status];
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => { e.stopPropagation(); onOpen(r.id); }}
      onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); onOpen(r.id); } }}
      className={cn(
        "flex cursor-pointer items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-tight transition-transform hover:scale-[1.03]",
        r.status === "pre_reserva" && "border-dashed",
        r.conflicts > 0 ? "border-destructive/40 bg-destructive/10 text-destructive" : tone.chip,
      )}
      title={`${r.client_name} — ${PAYMENT_SHORT[r.payment_status]}`}
    >
      {r.kind !== "diaria" ? <Gift className="h-3 w-3 shrink-0" /> : r.conflicts > 0 ? <AlertTriangle className="h-3 w-3 shrink-0" /> : null}
      <span className="truncate">{compact ? firstWord(r.client_name) : r.client_name}</span>
    </div>
  );
}

function PaymentBadge({ s }: { s: PaymentStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", PAYMENT_TONE[s].chip)}>
      <i className={cn("h-1.5 w-1.5 rounded-full", PAYMENT_TONE[s].dot)} />
      {PAYMENT_SHORT[s]}
    </span>
  );
}

function ReservationCard({ r, onOpen }: { r: ReservationRow; onOpen: (id: string) => void }) {
  const wa = waLink(r.client_phone, `Olá, ${firstWord(r.client_name)}! Aqui é do Espaço Maljj.`);
  const { data: extras } = useReservationExtras(r.id);
  const contract = extras?.contract ?? null;
  const [viewContract, setViewContract] = useState(false);
  return (
    <div className={cn("surface rounded-2xl p-4", r.conflicts > 0 && "border-destructive/40")}>
      {r.conflicts > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-[13px] font-medium text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Conflito: há mais {r.conflicts === 1 ? "uma reserva" : `${r.conflicts} reservas`} nesta data. Confirme qual vale.</span>
        </div>
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[16px] font-bold">{r.client_name}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)}
          </p>
        </div>
        <PaymentBadge s={r.payment_status} />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-[13px]">
        <div>
          <p className="text-muted-foreground">Valor</p>
          <p className="tabular font-semibold">{r.total_value == null ? "A definir" : brl(r.total_value)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Pago</p>
          <p className="tabular font-semibold">{r.payment_status === "nao_informado" ? "—" : brl(r.paid_total)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Falta</p>
          <p className="tabular font-semibold">{r.payment_status === "nao_informado" || r.remaining == null ? "—" : brl(r.remaining)}</p>
        </div>
      </div>

      {(r.addon_gas || r.addon_fliperama) && (
        <p className="mt-2 text-[13px] text-muted-foreground">
          Adicionais: {[r.addon_gas && "gás", r.addon_fliperama && "fliperama"].filter(Boolean).join(" e ")}
        </p>
      )}
      {r.notes && <p className="mt-2 text-[13px] text-muted-foreground">{r.notes}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {r.client_phone && (
          <a href={`tel:+55${r.client_phone}`} className="inline-flex items-center gap-1.5 rounded-full bg-tint/[0.05] px-3 py-1.5 text-[13px] font-medium hover:bg-tint/[0.09]">
            <Phone className="h-3.5 w-3.5" /> {formatPhone(r.client_phone)}
          </a>
        )}
        {wa && (
          <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-success/12 px-3 py-1.5 text-[13px] font-semibold text-success hover:bg-success/20">
            <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
          </a>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/60 pt-3">
        {contract ? (
          <Button size="sm" onClick={() => setViewContract(true)} className="w-full"><FileSignature /> Abrir contrato</Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => onOpen(r.id)} className="w-full"><FileSignature /> Gerar contrato</Button>
        )}
        <Button size="sm" variant="outline" onClick={() => onOpen(r.id)} className="w-full"><Eye /> Ver ficha</Button>
      </div>
      {contract && <div className="mt-2 flex justify-center"><ContractStatusBadge c={contract} /></div>}
      <ContractViewer contract={contract} clientName={r.client_name} open={viewContract} onOpenChange={setViewContract} />
    </div>
  );
}

function DayPanel({ day, price, onOpen, onNew, onBlock }: {
  day: DayInfo; price: number | null; onOpen: (id: string) => void; onNew: (date: string) => void; onBlock: (date: string, block?: Block) => void;
}) {
  const list = day.reservations;
  return (
    <div className="space-y-3">
      <div>
        <p className="text-[17px] font-bold">{dateLong(day.date)}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          {day.holiday && (
            <span className="inline-flex items-center gap-1 rounded-full bg-gold/12 px-2 py-0.5 font-semibold text-gold-soft">
              <PartyPopper className="h-3.5 w-3.5" /> {day.holiday.name}
            </span>
          )}
          {price != null && <span>Diária: {brl(price)}</span>}
        </div>
      </div>

      {day.block && (
        <div className="surface flex items-start gap-3 rounded-2xl p-4">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-tint/[0.06]"><Lock className="h-4 w-4" /></div>
          <div className="min-w-0 flex-1">
            <p className="font-bold">Data bloqueada</p>
            <p className="text-[13px] text-muted-foreground">Motivo: {day.block.reason}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => onBlock(day.date, day.block)}>Editar</Button>
        </div>
      )}

      {list.map((r) => <ReservationCard key={r.id + day.date} r={r} onOpen={onOpen} />)}

      {!day.block && list.length === 0 && (
        <div className="surface rounded-2xl p-5 text-center">
          <Sparkles className="mx-auto h-5 w-5 text-gold-soft" />
          <p className="mt-2 font-bold">Data livre</p>
          <p className="text-[13px] text-muted-foreground">Disponível para reserva.</p>
          {day.date >= todayISO() && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button size="sm" onClick={() => onNew(day.date)}><Plus /> Reservar esta data</Button>
              <Button size="sm" variant="outline" onClick={() => onBlock(day.date)}><Lock /> Bloquear</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Página ────────────────────────────────────────────────────────────── */
export default function Agenda() {
  const today = todayISO();
  const [view, setView] = useState<View>("mes");
  const [cursor, setCursor] = useState(() => new Date(today + "T12:00:00"));
  const [selected, setSelected] = useState(today);
  const [filter, setFilter] = useState<PayFilter>("todos");
  const [dir, setDir] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [newDate, setNewDate] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const { data: settings } = useSettings();
  const openNew = (date?: string) => { setNewDate(date ?? null); setFormOpen(true); };
  const [blockState, setBlockState] = useState<{ date: string | null; block: Block | null } | null>(null);
  const openBlock = (date?: string | null, block?: Block) => setBlockState({ date: date ?? null, block: block ?? null });

  const range = useMemo(() => {
    if (view === "semana") {
      const s = startOfWeek(cursor, { weekStartsOn: 0 });
      return { start: s, end: endOfWeek(cursor, { weekStartsOn: 0 }) };
    }
    const s = startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 });
    return { start: s, end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 }) };
  }, [cursor, view]);

  const from = iso(range.start);
  const to = iso(range.end);
  const { data, isLoading } = useCalendarData(from, to);

  const index = useMemo(
    () => buildIndex(
      (data?.reservations ?? []).filter((r) => matches(r, filter)),
      filter === "todos" ? data?.blocks ?? [] : [],
      data?.holidays ?? [],
    ),
    [data, filter],
  );

  const days = useMemo(() => eachDayOfInterval({ start: range.start, end: range.end }), [range]);

  // Resumo do mês do cursor
  const monthStats = useMemo(() => {
    const m0 = iso(startOfMonth(cursor)), m1 = iso(endOfMonth(cursor));
    const inMonth = (d: string) => d >= m0 && d <= m1;
    const res = (data?.reservations ?? []).filter((r) => inMonth(r.event_date));
    const busy = new Set<string>();
    for (const r of data?.reservations ?? []) {
      if (inMonth(r.event_date)) busy.add(r.event_date);
      if (r.event_date_end && inMonth(r.event_date_end)) busy.add(r.event_date_end);
    }
    const blocks = (data?.blocks ?? []).filter((b) => inMonth(b.date));
    blocks.forEach((b) => busy.add(b.date));
    const total = eachDayOfInterval({ start: startOfMonth(cursor), end: endOfMonth(cursor) }).length;
    const conflictDates = new Set(res.filter((r) => r.conflicts > 0).map((r) => r.event_date));
    return { count: res.length, free: total - busy.size, blocks: blocks.length, conflicts: conflictDates.size };
  }, [data, cursor]);

  const priceFor = (d: string): number | null => {
    if (!settings) return null;
    const dow = new Date(d + "T12:00:00").getDay();
    const hol = index.get(d)?.holiday;
    return dow === 0 || dow === 6 || hol ? settings.price_weekend : settings.price_weekday;
  };

  const go = (n: number) => {
    setDir(n);
    setCursor((c) => (view === "semana" ? addWeeks(c, n) : addMonths(c, n)));
  };
  const goToday = () => { setDir(0); setCursor(new Date(today + "T12:00:00")); setSelected(today); };

  const title = view === "semana"
    ? `${format(range.start, "d MMM", { locale: ptBR })} – ${format(range.end, "d MMM yyyy", { locale: ptBR })}`
    : cap(format(cursor, "MMMM 'de' yyyy", { locale: ptBR }));

  const selectedDay: DayInfo = index.get(selected) ?? { date: selected, reservations: [] };

  const listDays = useMemo(() => {
    const m0 = iso(startOfMonth(cursor)), m1 = iso(endOfMonth(cursor));
    return [...index.values()]
      .filter((d) => d.date >= m0 && d.date <= m1 && (d.reservations.length || d.block))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [index, cursor]);

  return (
    <>
      <PageHeader
        title="Agenda"
        subtitle="Reservas, pacotes e dias de manutenção"
        actions={
          <div className="hidden gap-2 sm:flex">
            <Button variant="outline" onClick={() => openBlock(selected >= today ? selected : today)}><Lock /> Bloquear datas</Button>
            <Button onClick={() => openNew()}><Plus /> Nova reserva</Button>
          </div>
        }
      />

      {/* Resumo do mês — celular: faixa compacta */}
      <div className="glass mb-4 grid grid-cols-4 divide-x divide-border/60 rounded-[22px] py-3 sm:hidden">
        {[
          { v: monthStats.count, l: "reservas" },
          { v: monthStats.free, l: "livres" },
          { v: monthStats.blocks, l: "manutenção" },
          { v: monthStats.conflicts, l: "conflitos", alert: monthStats.conflicts > 0 },
        ].map((x) => (
          <div key={x.l} className="px-1 text-center">
            <p className={cn("tabular text-xl font-bold leading-none", x.alert && "text-destructive")}>{isLoading ? "…" : x.v}</p>
            <p className="mt-1 text-[11px] font-semibold text-muted-foreground">{x.l}</p>
          </div>
        ))}
      </div>

      {/* Resumo do mês — computador */}
      <div className="mb-4 hidden grid-cols-2 gap-3 sm:grid lg:grid-cols-4">
        <StatCard glass label="Reservas no mês" value={isLoading ? "…" : monthStats.count} icon={CalendarRange} />
        <StatCard glass label="Datas livres" value={isLoading ? "…" : monthStats.free} icon={Sparkles} />
        <StatCard label="Manutenção" value={isLoading ? "…" : monthStats.blocks} icon={Wrench} />
        <StatCard
          label="Conflitos a resolver"
          value={isLoading ? "…" : monthStats.conflicts}
          icon={AlertTriangle}
          className={monthStats.conflicts > 0 ? "border-destructive/40" : undefined}
        />
      </div>

      {/* Barra de controles */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="glass flex rounded-full p-1">
          {([
            { id: "mes", label: "Mês", icon: CalendarDays },
            { id: "semana", label: "Semana", icon: CalendarRange },
            { id: "lista", label: "Lista", icon: List },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setView(id)}
              className={cn(
                "relative flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
                view === id ? "text-ink" : "text-foreground/70 hover:text-foreground",
              )}
            >
              {view === id && <motion.span layoutId="agenda-view" className="glass-gold absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              <Icon className="relative h-4 w-4" />
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>

        <Select value={filter} onValueChange={(v) => setFilter(v as PayFilter)}>
          <SelectTrigger className="w-auto min-w-[210px]" aria-label="Filtrar reservas">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos"><i className="h-2 w-2 rounded-full bg-gradient-to-br from-gold to-gold-deep" />Todas as reservas</SelectItem>
            {(["nao_informado", "pendente", "sinal_pago", "pago"] as PaymentStatus[]).map((s) => (
              <SelectItem key={s} value={s}><i className={cn("h-2 w-2 rounded-full", PAYMENT_TONE[s].dot)} />{PAYMENT_LABEL[s]}</SelectItem>
            ))}
            <SelectItem value="conflito"><AlertTriangle className="h-3.5 w-3.5 text-destructive" />Só conflitos</SelectItem>
          </SelectContent>
        </Select>

        <button onClick={goToday} className="h-11 rounded-full px-4 text-[14px] font-semibold text-gold-soft hover:bg-tint/[0.05]">
          Hoje
        </button>
        <Button onClick={() => openNew()} size="icon" className="ml-auto sm:hidden" aria-label="Nova reserva"><Plus /></Button>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row">
        {/* Calendário / lista */}
        <div className="glass min-w-0 flex-1 rounded-[26px] p-3 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <button onClick={() => go(-1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Anterior">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={title}
                initial={{ opacity: 0, x: dir >= 0 ? 12 : -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: dir >= 0 ? -12 : 12 }}
                transition={{ duration: 0.22 }}
                className="text-lg font-bold tracking-tight"
              >
                {title}
              </motion.p>
            </AnimatePresence>
            <button onClick={() => go(1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Próximo">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          {view === "lista" ? (
            <div className="space-y-4">
              {listDays.length === 0 && <p className="py-14 text-center text-muted-foreground">Nenhuma reserva neste mês.</p>}
              {listDays.map((d, i) => (
                <motion.div key={d.date} initial="h" animate="s" variants={capVariants({ h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0 } }, i)}>
                  <p className="mb-2 text-[13px] font-bold text-muted-foreground">
                    {cap(format(new Date(d.date + "T12:00:00"), "EEEE, d 'de' MMMM", { locale: ptBR }))}
                    {d.holiday && <span className="ml-2 text-gold-soft">· {d.holiday.name}</span>}
                  </p>
                  <div className="space-y-2">
                    {d.block && (
                      <div className="surface flex items-center gap-3 rounded-2xl px-4 py-3">
                        <Lock className="h-4 w-4 text-muted-foreground" />
                        <span className="font-semibold">Bloqueada</span>
                        <span className="text-[13px] text-muted-foreground">{d.block.reason}</span>
                      </div>
                    )}
                    {d.reservations.map((r) => (
                      <button key={r.id} onClick={() => setOpenId(r.id)} className="w-full text-left">
                        <div className={cn("surface flex items-center gap-3 rounded-2xl px-4 py-3", r.conflicts > 0 && "border-destructive/40")}>
                          <i className={cn("h-2.5 w-2.5 shrink-0 rounded-full", r.conflicts > 0 ? "bg-destructive" : PAYMENT_TONE[r.payment_status].dot)} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{r.client_name}</p>
                            <p className="text-[13px] text-muted-foreground">
                              {r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)} · {formatPhone(r.client_phone)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="tabular text-[14px] font-bold">{r.total_value == null ? "A definir" : brl(r.total_value)}</p>
                            <p className="text-[12px] text-muted-foreground">{PAYMENT_SHORT[r.payment_status]}</p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border/70">
              <div className="grid grid-cols-7 border-b border-border/70 bg-tint/[0.02]">
                {WEEK.map((w, i) => (
                  <div key={w} className={cn("py-2 text-center text-[12px] font-bold text-muted-foreground", (i === 0 || i === 6) && "text-gold-soft")}>
                    <span className="sm:hidden">{w[0]}</span><span className="hidden sm:inline">{w}</span>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {days.map((d) => {
                  const key = iso(d);
                  const info = index.get(key);
                  const inMonth = view === "semana" || isSameMonth(d, cursor);
                  const isToday = key === today;
                  const isSel = key === selected;
                  const res = info?.reservations ?? [];
                  const conflict = res.some((r) => r.conflicts > 0);
                  const limit = view === "semana" ? 6 : 2;
                  return (
                    <button
                      key={key}
                      onClick={() => setSelected(key)}
                      className={cn(
                        "relative flex flex-col border-b border-r border-border/50 p-1 text-left transition-colors sm:p-1.5",
                        view === "semana" ? "min-h-[180px]" : "min-h-[58px] sm:min-h-[104px]",
                        !inMonth && "opacity-35",
                        isSel ? "bg-gold/[0.10]" : "hover:bg-tint/[0.04]",
                        info?.block && "bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(var(--tint)/0.05)_6px_12px)]",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={cn(
                            "grid h-6 w-6 place-items-center rounded-full text-[12px] font-semibold tabular sm:h-7 sm:w-7 sm:text-[13px]",
                            isToday && "glass-gold",
                            !isToday && isSel && "ring-1 ring-gold/60",
                            !isToday && info?.holiday && "text-gold-soft",
                          )}
                        >
                          {format(d, "d")}
                        </span>
                        <span className="flex items-center gap-0.5">
                          {info?.block && <Lock className="h-3 w-3 text-muted-foreground" />}
                          {conflict && <AlertTriangle className="h-3 w-3 text-destructive" />}
                        </span>
                      </div>

                      {/* celular: só pontos; computador: nomes */}
                      <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                        {res.slice(0, 3).map((r) => (
                          <i key={r.id} className={cn("h-1.5 w-1.5 rounded-full", r.conflicts > 0 ? "bg-destructive" : PAYMENT_TONE[r.payment_status].dot)} />
                        ))}
                      </div>
                      <div className="mt-1 hidden min-w-0 space-y-0.5 sm:block">
                        {res.slice(0, limit).map((r) => <Chip key={r.id} r={r} compact={view !== "semana"} onOpen={setOpenId} />)}
                        {res.length > limit && (
                          <p className="pl-1 text-[11px] font-semibold text-muted-foreground">+{res.length - limit}</p>
                        )}
                        {info?.block && res.length === 0 && (
                          <p className="truncate pl-0.5 text-[11px] font-medium text-muted-foreground">{info.block.reason}</p>
                        )}
                        {info?.holiday && res.length === 0 && !info.block && (
                          <p className="truncate pl-0.5 text-[11px] font-medium text-gold-soft">{info.holiday.name}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[12px] font-medium text-muted-foreground">
            {(["nao_informado", "pendente", "sinal_pago", "pago"] as PaymentStatus[]).map((s) => (
              <span key={s} className="flex items-center gap-1.5"><i className={cn("h-2 w-2 rounded-full", PAYMENT_TONE[s].dot)} />{PAYMENT_SHORT[s]}</span>
            ))}
            <span className="flex items-center gap-1.5"><AlertTriangle className="h-3 w-3 text-destructive" />Conflito</span>
            <span className="flex items-center gap-1.5"><Lock className="h-3 w-3" />Manutenção</span>
          </div>
        </div>

        {/* Painel do dia */}
        {view !== "lista" && (
          <aside className="w-full shrink-0 lg:w-[340px]">
            <div className="glass rounded-[26px] p-4 sm:p-5 lg:sticky lg:top-6">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selected}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                >
                  <DayPanel day={selectedDay} price={priceFor(selected)} onOpen={setOpenId} onNew={openNew} onBlock={openBlock} />
                </motion.div>
              </AnimatePresence>
            </div>
          </aside>
        )}
      </div>

      <ReservationSheet reservationId={openId} onClose={() => setOpenId(null)} />
      <BlockDialog open={!!blockState} onOpenChange={(o) => !o && setBlockState(null)} date={blockState?.date} block={blockState?.block} />
      <ReservationForm open={formOpen} onOpenChange={setFormOpen} initialDate={newDate ?? undefined} onSaved={(id) => setOpenId(id)} />
    </>
  );
}
