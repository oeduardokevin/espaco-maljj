import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle, ArrowRight, BadgeCheck, CheckCircle2, Star, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Eye, FileSignature, Gift, List, Lock,
  MessageCircle, PartyPopper, Phone, Plus, Send, Sparkles, Wallet, Wrench,
} from "lucide-react";
import {
  addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth,
  startOfMonth, startOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar, KpiCard, Segmented } from "@/components/kit";
import { useCalendarData, useReservationExtras, useSettings } from "@/data/queries";
import { Button } from "@/components/ui/button";
import { ReservationSheet, type SheetTab } from "@/components/reservations/ReservationSheet";
import { ReservationForm } from "@/components/reservations/ReservationForm";
import { BlockDialog } from "@/components/reservations/BlockDialog";
import { ContractStatusBadge, ContractViewer } from "@/components/contract/ContractViewer";
import { cn } from "@/lib/utils";
import { todayISO } from "@/lib/dates";
import { KIND_LABEL, brl, firstWord, formatPhone, periodShort, timeSlotLabel, waLink } from "@/lib/format";
import { contractLink, markReviewRequested } from "@/data/actions";
import { KeepReservationDialog } from "@/components/reservations/KeepReservationDialog";
import { googleWriteReviewUrl } from "@/lib/google";
import { STAGE, STAGE_FLOW, stageClass, stageOf, type StageKey } from "@/lib/stage";
import type { Block, Holiday, ReservationRow } from "@/lib/types";
import { capVariants } from "@/lib/listMotion";

type View = "mes" | "semana" | "lista";
type PayFilter = "todos" | StageKey;
type OpenFn = (id: string, tab?: SheetTab) => void;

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
/** Todos os dias que a reserva ocupa (1 dia, pacote de 2 dias ou várias diárias seguidas). */
function daysOf(r: ReservationRow): string[] {
  const out = [r.event_date];
  if (!r.event_date_end) return out;
  const d = new Date(r.event_date + "T12:00:00");
  for (let i = 0; i < 31; i++) {
    d.setDate(d.getDate() + 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (k > r.event_date_end) break;
    out.push(k);
  }
  return out;
}

function buildIndex(reservations: ReservationRow[], blocks: Block[], holidays: Holiday[]) {
  const map = new Map<string, DayInfo>();
  const get = (d: string) => {
    let v = map.get(d);
    if (!v) { v = { date: d, reservations: [] }; map.set(d, v); }
    return v;
  };
  for (const r of reservations) for (const d of daysOf(r)) get(d).reservations.push(r);
  for (const b of blocks) get(b.date).block = b;
  for (const h of holidays) if (h.active) get(h.date).holiday = h;
  return map;
}

function matches(r: ReservationRow, f: PayFilter) {
  if (f === "todos") return true;
  if (f === "conflito") return r.conflicts > 0;
  return stageOf({ ...r, conflicts: 0 }) === f;
}

/* ── Peças ─────────────────────────────────────────────────────────────── */
function StageBadge({ k, className }: { k: StageKey; className?: string }) {
  return (
    <span className={cn("st-chip inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11.5px] font-bold", stageClass(k), className)}>
      <i className="st-dot h-1.5 w-1.5 rounded-full" />
      {STAGE[k].short}
    </span>
  );
}

function Chip({ r, compact, onOpen }: { r: ReservationRow; compact?: boolean; onOpen: OpenFn }) {
  const k = stageOf(r);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => { e.stopPropagation(); onOpen(r.id); }}
      onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); onOpen(r.id); } }}
      className={cn(
        "st-event flex cursor-pointer items-center gap-1 truncate rounded-[6px] py-[3px] pl-2 pr-1.5 text-[11px] font-semibold leading-tight transition-colors",
        stageClass(k),
        k === "pre_reserva" && "outline-dashed outline-1 -outline-offset-1 outline-[rgb(var(--st)/0.7)]",
      )}
      title={`${r.client_name} — ${STAGE[k].label}`}
    >
      {k === "conflito" ? <AlertTriangle className="h-3 w-3 shrink-0" /> : r.kind !== "diaria" ? <Gift className="h-3 w-3 shrink-0" /> : null}
      <span className="truncate">{compact ? firstWord(r.client_name) : r.client_name}</span>
    </div>
  );
}

/** Ação principal do card conforme a etapa — a cor diz a importância. */
function primaryAction(k: StageKey, r: ReservationRow, token: string | null, onOpen: OpenFn, onKeep: () => void) {
  const first = firstWord(r.client_name);
  switch (k) {
    case "conflito":
      return { label: "Manter esta reserva", icon: CheckCircle2, cls: "bg-destructive text-white hover:brightness-110", onClick: onKeep };
    case "pre_reserva":
      return { label: "Registrar sinal", icon: Wallet, cls: "glass-gold hover:brightness-110", onClick: () => onOpen(r.id, "pagamentos") };
    case "sem_contrato":
      return { label: "Gerar contrato", icon: FileSignature, cls: "glass-gold hover:brightness-110", onClick: () => onOpen(r.id, "contrato") };
    case "aguardando_assinatura": {
      const link = token ? waLink(r.client_phone, `Olá, ${first}! Aqui é do Espaço Maljj. Segue o contrato da sua reserva para assinar: ${contractLink(token)}`) : null;
      return link
        ? { label: "Cobrar assinatura", icon: Send, cls: "glass-gold hover:brightness-110", href: link }
        : { label: "Abrir contrato", icon: FileSignature, cls: "glass-gold hover:brightness-110", onClick: () => onOpen(r.id, "contrato") };
    }
    case "assinado":
      return { label: "Registrar sinal", icon: Wallet, cls: "glass-gold hover:brightness-110", onClick: () => onOpen(r.id, "pagamentos") };
    case "sinal_pago":
      return { label: "Registrar pagamento", icon: Wallet, cls: "glass-gold hover:brightness-110", onClick: () => onOpen(r.id, "pagamentos") };
    case "nao_informado":
      return { label: "Conferir pagamento", icon: Wallet, cls: "bg-espresso text-espresso-fg hover:brightness-125 dark:bg-gold dark:text-ink", onClick: () => onOpen(r.id, "pagamentos") };
    default:
      return { label: "Ver ficha completa", icon: BadgeCheck, cls: "bg-espresso text-espresso-fg hover:brightness-125 dark:bg-gold dark:text-ink", onClick: () => onOpen(r.id, "evento") };
  }
}

function ReservationCard({ r, onOpen }: { r: ReservationRow; onOpen: OpenFn }) {
  const k = stageOf(r);
  const meta = STAGE[k];
  const wa = waLink(r.client_phone, `Olá, ${firstWord(r.client_name)}! Aqui é do Espaço Maljj.`);
  const { data: extras } = useReservationExtras(r.id);
  const contract = extras?.contract ?? null;
  const [viewContract, setViewContract] = useState(false);
  const total = r.total_value;
  const known = r.payment_status !== "nao_informado";
  const pct = total && total > 0 ? Math.min(100, Math.round((Number(r.paid_total) / total) * 100)) : 0;
  const [keepOpen, setKeepOpen] = useState(false);
  const act = primaryAction(k, r, contract?.status === "aguardando_assinatura" ? contract.token : null, onOpen, () => setKeepOpen(true));
  const { data: settings } = useSettings();
  const past = (r.event_date_end ?? r.event_date) < todayISO() && r.status !== "cancelada";
  const review = past && settings?.google_place_id
    ? waLink(r.client_phone, `Oi, ${firstWord(r.client_name)}! Aqui é do Espaço Maljj. Esperamos que a festa tenha sido incrível! Se puder, conta pra gente como foi no Google — leva menos de um minuto e ajuda muito: ${googleWriteReviewUrl(settings.google_place_id)}`)
    : null;
  const ActIcon = act.icon;
  const multi = !!r.event_date_end && r.kind === "diaria";

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-border bg-surface shadow-card", stageClass(k))}>
      {/* Faixa da etapa */}
      <div className="st-band flex items-center gap-2 px-4 py-2">
        <i className="st-dot h-2 w-2 shrink-0 rounded-full" />
        <span className="st-text truncate text-[12px] font-extrabold uppercase tracking-[0.08em]">{meta.label}</span>
        {r.kind !== "diaria" && <span className="st-text ml-auto flex items-center gap-1 text-[11.5px] font-bold"><Gift className="h-3.5 w-3.5" />{KIND_LABEL[r.kind]}</span>}
      </div>

      <div className="space-y-3 p-4">
        <div className="flex items-center gap-3">
          <Avatar name={r.client_name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15.5px] font-bold leading-tight">{r.client_name}</p>
            <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">
              {multi ? periodShort(r.event_date, r.event_date_end) : r.kind !== "diaria" ? periodShort(r.event_date, r.event_date_end) : timeSlotLabel(r.time_slot)}
            </p>
          </div>
          <div className="text-right">
            <p className="tabular text-[15.5px] font-extrabold leading-tight">{total == null ? "A definir" : brl(total)}</p>
            <p className="text-[11.5px] text-muted-foreground">valor total</p>
          </div>
        </div>

        {/* Próximo passo */}
        <div className="st-soft st-ring flex items-start gap-2 rounded-xl px-3 py-2 text-[13px] font-medium">
          <ArrowRight className="st-text mt-0.5 h-4 w-4 shrink-0" />
          <span>{k === "conflito" ? `${meta.next} (${r.conflicts === 1 ? "1 outra reserva" : `${r.conflicts} outras`}).` : meta.next}</span>
        </div>

        {/* Pagamento */}
        {known && total != null && (
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold">
              <span className="text-muted-foreground">Pagamento</span>
              <span className="tabular st-text">{pct}% pago</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-tint/[0.07]">
              <motion.div className="st-bar h-full rounded-full" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-success/10 px-3 py-2">
                <p className="text-[11px] font-semibold text-success">Pago</p>
                <p className="tabular text-[14px] font-bold">{brl(r.paid_total)}</p>
              </div>
              <div className={cn("rounded-xl px-3 py-2", (r.remaining ?? 0) > 0 ? "bg-warning/12" : "bg-tint/[0.05]")}>
                <p className={cn("text-[11px] font-semibold", (r.remaining ?? 0) > 0 ? "text-warning" : "text-muted-foreground")}>Falta</p>
                <p className="tabular text-[14px] font-bold">{brl(r.remaining ?? 0)}</p>
              </div>
            </div>
          </div>
        )}

        {(r.addon_gas || r.addon_fliperama || r.notes) && (
          <div className="space-y-1 text-[12.5px] text-muted-foreground">
            {(r.addon_gas || r.addon_fliperama) && (
              <p className="flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-gold-soft" />Adicionais: {[r.addon_gas && "gás", r.addon_fliperama && "fliperama"].filter(Boolean).join(" e ")}</p>
            )}
            {r.notes && <p className="line-clamp-2">{r.notes}</p>}
          </div>
        )}

        {/* Ação principal */}
        {"href" in act && act.href ? (
          <a href={act.href} target="_blank" rel="noreferrer" className={cn("flex h-11 w-full items-center justify-center gap-2 rounded-full text-[14px] font-bold transition", act.cls)}>
            <ActIcon className="h-4 w-4" /> {act.label}
          </a>
        ) : (
          <button type="button" onClick={act.onClick} className={cn("flex h-11 w-full items-center justify-center gap-2 rounded-full text-[14px] font-bold transition", act.cls)}>
            <ActIcon className="h-4 w-4" /> {act.label}
          </button>
        )}

        {k === "conflito" && (
          <button type="button" onClick={() => onOpen(r.id, "evento")} className="-mt-1 w-full text-center text-[12.5px] font-semibold text-muted-foreground underline-offset-2 hover:underline">
            Esta não vale? Abra a ficha e cancele
          </button>
        )}

        {review && (
          <a
            href={review}
            target="_blank"
            rel="noreferrer"
            onClick={() => { markReviewRequested(r.id).catch(() => undefined); }}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-gold/45 bg-gold/[0.08] text-[13px] font-bold text-gold-soft transition hover:bg-gold/[0.14]"
          >
            <Star className="h-4 w-4 fill-current" /> Pedir avaliação no Google
          </a>
        )}

        {/* Contato + secundárias */}
        <div className="grid grid-cols-2 gap-2">
          {wa ? (
            <a href={wa} target="_blank" rel="noreferrer" className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#178a4c] text-[13px] font-bold text-white transition hover:brightness-110">
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          ) : <span />}
          {r.client_phone ? (
            <a href={`tel:+55${r.client_phone}`} title={formatPhone(r.client_phone)} className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-border bg-surface text-[13px] font-semibold transition hover:bg-tint/[0.05]">
              <Phone className="h-4 w-4" /> Ligar
            </a>
          ) : <span />}
          <button type="button" onClick={() => onOpen(r.id, "evento")} className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-border bg-surface text-[13px] font-semibold transition hover:bg-tint/[0.05]">
            <Eye className="h-4 w-4" /> Ver ficha
          </button>
          <button
            type="button"
            onClick={() => (contract ? setViewContract(true) : onOpen(r.id, "contrato"))}
            className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-border bg-surface text-[13px] font-semibold transition hover:bg-tint/[0.05]"
          >
            <FileSignature className="h-4 w-4" />
            {contract ? (contract.status === "assinado" ? "Contrato ✓" : "Contrato") : "Contrato"}
          </button>
        </div>
      </div>
      <ContractViewer contract={contract} clientName={r.client_name} open={viewContract} onOpenChange={setViewContract} />
      <KeepReservationDialog reservation={r} open={keepOpen} onOpenChange={setKeepOpen} />
    </div>
  );
}

function DayPanel({ day, price, onOpen, onNew, onBlock }: {
  day: DayInfo; price: number | null; onOpen: OpenFn; onNew: (date: string) => void; onBlock: (date: string, block?: Block) => void;
}) {
  const list = day.reservations;
  const d = new Date(day.date + "T12:00:00");
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-espresso text-espresso-fg dark:bg-gold dark:text-ink">
          <div className="text-center leading-none">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-gold-bright dark:text-ink/70">{format(d, "MMM", { locale: ptBR }).replace(".", "")}</p>
            <p className="mt-0.5 font-display text-[22px] font-semibold">{format(d, "d")}</p>
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[16px] font-bold leading-tight">{cap(format(d, "EEEE", { locale: ptBR }))}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted-foreground">
            {day.holiday && (
              <span className="inline-flex items-center gap-1 rounded-full bg-gold/12 px-2 py-0.5 font-semibold text-gold-soft">
                <PartyPopper className="h-3.5 w-3.5" /> {day.holiday.name}
              </span>
            )}
            {price != null && <span>Diária {brl(price)}</span>}
            {list.length > 0 && <span>· {list.length} {list.length === 1 ? "reserva" : "reservas"}</span>}
          </div>
        </div>
      </div>

      {day.block && (
        <div className="flex items-start gap-3 rounded-2xl border border-border bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(var(--tint)/0.04)_6px_12px)] p-4">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-tint/[0.08]"><Wrench className="h-4 w-4" /></div>
          <div className="min-w-0 flex-1">
            <p className="font-bold">Data bloqueada</p>
            <p className="text-[13px] text-muted-foreground">{day.block.reason}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => onBlock(day.date, day.block)}>Editar</Button>
        </div>
      )}

      {list.map((r) => <ReservationCard key={r.id + day.date} r={r} onOpen={onOpen} />)}

      {!day.block && list.length === 0 && (
        <div className="rounded-2xl border border-dashed border-gold/45 bg-gold/[0.05] p-5 text-center">
          <div className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-gold/15"><Sparkles className="h-5 w-5 text-gold-soft" /></div>
          <p className="mt-2 font-bold">Data livre</p>
          <p className="text-[13px] text-muted-foreground">Disponível para reserva.</p>
          {day.date >= todayISO() && (
            <div className="mt-4 grid gap-2">
              <Button size="sm" onClick={() => onNew(day.date)} className="w-full"><Plus /> Reservar esta data</Button>
              <Button size="sm" variant="outline" onClick={() => onBlock(day.date)} className="w-full"><Lock /> Bloquear para manutenção</Button>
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
  const [openId, setOpenIdRaw] = useState<string | null>(null);
  const [openTab, setOpenTab] = useState<SheetTab>("evento");
  const setOpenId = (id: string | null) => { setOpenTab("evento"); setOpenIdRaw(id); };
  const openRes: OpenFn = (id, tab = "evento") => { setOpenTab(tab); setOpenIdRaw(id); };
  const [newDate, setNewDate] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const { data: settings } = useSettings();
  const openNew = (date?: string) => { setNewDate(date ?? null); setFormOpen(true); };
  const [blockState, setBlockState] = useState<{ date: string | null; block: Block | null } | null>(null);
  const openBlock = (date?: string | null, block?: Block) => setBlockState({ date: date ?? null, block: block ?? null });
  // Atalho do Início: /admin/agenda?bloquear=1 abre o bloqueio de datas.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("bloquear")) { openBlock(todayISO()); const n = new URLSearchParams(params); n.delete("bloquear"); setParams(n, { replace: true }); }
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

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
    for (const r of data?.reservations ?? []) for (const d of daysOf(r)) if (inMonth(d)) busy.add(d);
    const blocks = (data?.blocks ?? []).filter((b) => inMonth(b.date));
    blocks.forEach((b) => busy.add(b.date));
    const total = eachDayOfInterval({ start: startOfMonth(cursor), end: endOfMonth(cursor) }).length;
    const conflictDates = new Set(res.filter((r) => r.conflicts > 0).map((r) => r.event_date));
    return { count: res.length, free: total - busy.size, blocks: blocks.length, conflicts: conflictDates.size };
  }, [data, cursor]);

  // Quantas reservas do mês em cada etapa (barra de filtro/legenda).
  const stageCounts = useMemo(() => {
    const m0 = iso(startOfMonth(cursor)), m1 = iso(endOfMonth(cursor));
    const out: Partial<Record<StageKey, number>> = {};
    for (const r of data?.reservations ?? []) {
      if (!daysOf(r).some((d) => d >= m0 && d <= m1)) continue;
      const k = stageOf({ ...r, conflicts: 0 });
      out[k] = (out[k] ?? 0) + 1;
      if (r.conflicts > 0) out.conflito = (out.conflito ?? 0) + 1;
    }
    return out;
  }, [data, cursor]);
  const monthTotal = Object.entries(stageCounts).reduce((a, [k, n]) => (k === "conflito" ? a : a + (n ?? 0)), 0);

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
        icon={CalendarDays}
        subtitle="Reservas, pacotes e dias de manutenção — toque num dia para ver os detalhes"
        actions={<Button variant="outline" onClick={() => openBlock(selected >= today ? selected : today)}><Lock /> Bloquear datas</Button>}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard icon={CalendarRange} tone="gold" label="Reservas no mês" value={monthStats.count} onClick={() => { setView("lista"); setFilter("todos"); }} loading={isLoading} />
        <KpiCard icon={Sparkles} tone="success" label="Datas livres" value={monthStats.free} hint="no mês" onClick={() => setView("mes")} loading={isLoading} />
        <KpiCard icon={Wrench} tone="muted" label="Manutenção" value={monthStats.blocks} hint="dias bloqueados" onClick={() => openBlock(selected >= today ? selected : today)} loading={isLoading} />
        <KpiCard icon={AlertTriangle} tone={monthStats.conflicts > 0 ? "danger" : "muted"} label="Conflitos" value={monthStats.conflicts} hint={monthStats.conflicts ? "toque para ver" : "nenhum"} onClick={() => { setView("lista"); setFilter("conflito"); }} active={filter === "conflito"} loading={isLoading} />
      </div>

      {/* Barra de controles */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented<View>
          layoutId="agenda-view"
          value={view}
          onChange={setView}
          options={[
            { id: "mes", label: "Mês", icon: CalendarDays },
            { id: "semana", label: "Semana", icon: CalendarRange },
            { id: "lista", label: "Lista", icon: List },
          ]}
        />


        <button onClick={goToday} className="h-11 rounded-full px-4 text-[14px] font-semibold text-gold-soft hover:bg-tint/[0.05]">
          Hoje
        </button>
      </div>

      {/* Etapas: legenda de cores e filtro ao mesmo tempo */}
      <div className="no-scrollbar -mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap">
          <button
            type="button"
            onClick={() => setFilter("todos")}
            className={cn(
              "flex h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold transition",
              filter === "todos" ? "border-espresso bg-espresso text-espresso-fg dark:border-gold dark:bg-gold dark:text-ink" : "border-border bg-surface hover:bg-tint/[0.04]",
            )}
          >
            Todas <span className="tabular opacity-70">{monthTotal}</span>
          </button>
          {([...STAGE_FLOW, "conflito"] as StageKey[]).map((k) => {
            const n = stageCounts[k] ?? 0;
            const on = filter === k;
            if (k === "conflito" && n === 0) return null;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(on ? "todos" : k)}
                title={STAGE[k].next}
                className={cn(
                  "flex h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold transition",
                  stageClass(k),
                  on ? "st-solid border-transparent shadow-card" : "border-border bg-surface hover:bg-tint/[0.04]",
                  !on && n === 0 && "opacity-55",
                )}
              >
                <i className={cn("h-2.5 w-2.5 rounded-full", on ? "bg-white/90" : "st-dot")} />
                {STAGE[k].short}
                <span className={cn("tabular rounded-full px-1.5 text-[11.5px] leading-[18px]", on ? "bg-white/20" : "bg-tint/[0.06]")}>{n}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row">
        {/* Calendário / lista */}
        <div className="card min-w-0 flex-1 p-3 sm:p-5">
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
                        <div className={cn("relative flex items-center gap-3 overflow-hidden rounded-2xl border border-border bg-surface py-3 pl-5 pr-4 shadow-card transition hover:shadow-lift", stageClass(stageOf(r)))}>
                          <i className="st-bar absolute inset-y-0 left-0 w-1.5" />
                          <Avatar name={r.client_name} className="hidden h-9 w-9 sm:grid" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{r.client_name}</p>
                            <p className="text-[13px] text-muted-foreground">
                              {r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)} · {formatPhone(r.client_phone)}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1 text-right">
                            <p className="tabular text-[14px] font-bold">{r.total_value == null ? "A definir" : brl(r.total_value)}</p>
                            <StageBadge k={stageOf(r)} />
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
                            isToday && "bg-espresso text-gold-bright dark:bg-gold dark:text-ink",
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
                      <div className="mt-1 flex flex-col gap-0.5 sm:hidden">
                        {res.slice(0, 3).map((r) => (
                          <i key={r.id} className={cn("st-dot h-1.5 w-full max-w-[22px] rounded-full", stageClass(stageOf(r)))} />
                        ))}
                      </div>
                      <div className="mt-1 hidden min-w-0 space-y-0.5 sm:block">
                        {res.slice(0, limit).map((r) => <Chip key={r.id} r={r} compact={view !== "semana"} onOpen={openRes} />)}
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

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] font-medium text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-[4px] border border-dashed border-foreground/40" />Tracejado = pré-reserva</span>
            <span className="flex items-center gap-1.5"><Gift className="h-3 w-3" />Pacote</span>
            <span className="flex items-center gap-1.5"><AlertTriangle className="h-3 w-3 text-destructive" />Conflito</span>
            <span className="flex items-center gap-1.5"><Lock className="h-3 w-3" />Manutenção</span>
            <span className="ml-auto hidden text-[11.5px] sm:inline">As mesmas cores aparecem no Google Agenda.</span>
          </div>
        </div>

        {/* Painel do dia */}
        {view !== "lista" && (
          <aside className="w-full shrink-0 lg:w-[340px]">
            <div className="card p-4 sm:p-5 lg:sticky lg:top-[84px]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selected}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                >
                  <DayPanel day={selectedDay} price={priceFor(selected)} onOpen={openRes} onNew={openNew} onBlock={openBlock} />
                </motion.div>
              </AnimatePresence>
            </div>
          </aside>
        )}
      </div>

      <ReservationSheet reservationId={openId} initialTab={openTab} onClose={() => setOpenId(null)} />
      <BlockDialog open={!!blockState} onOpenChange={(o) => !o && setBlockState(null)} date={blockState?.date} block={blockState?.block} />
      <ReservationForm open={formOpen} onOpenChange={setFormOpen} initialDate={newDate ?? undefined} onSaved={(id) => setOpenId(id)} />
    </>
  );
}
