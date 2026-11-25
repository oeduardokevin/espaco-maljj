import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle, ArrowLeft, ArrowRight, CalendarHeart, Check, ChevronLeft, ChevronRight, Clock, Flame, Gift, Loader2,
  MapPin, PartyPopper, RotateCcw, Sparkles, Zap,
} from "lucide-react";
import { addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PublicShell } from "@/components/public/PublicShell";
import { ActionCard, BottomBar, DataRow, MapSheet, StepDashes, StepHeading } from "@/components/public/PublicUI";
import { IncludesSheet } from "@/components/public/IncludesSheet";
import { Mark } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { ClientFields, emptyClient, type ClientDraft } from "@/components/reservations/ClientFields";
import { brl, dateBR, dateLong, initials, timeSlotLabel } from "@/lib/format";
import { cpfValid, onlyDigits } from "@/lib/masks";
import { todayISO } from "@/lib/dates";
import { whatsappLink } from "@/lib/venue";
import { ADDON_INFO, HIGHLIGHTS, HOURS, INCLUDED, TRUST } from "@/lib/venueContent";
import { rise, springSnappy, springSoft, stepVariants, tap } from "@/lib/motionPresets";
import { cn } from "@/lib/utils";
import { track, trackField } from "@/lib/track";
import { GoogleRatingCard } from "@/components/public/GoogleRating";
import type { GoogleInfo } from "@/lib/google";

interface Info {
  price_weekday: number; price_weekend: number; addon_gas: number; addon_fliperama: number;
  package_natal: number | null; package_ano_novo: number | null; deposit_percent: number; hold_hours: number;
  capacity: number; time_slots: string[];
  google?: GoogleInfo | null;
}
type Kind = "diaria" | "natal" | "ano_novo";
type Step = "agenda" | "evento" | "espaco" | "valor" | "dados" | "revisao";
const ORDER: Step[] = ["agenda", "evento", "espaco", "valor", "dados", "revisao"];
const LABELS = ["Data", "Seu evento", "O espaço", "Valor", "Seus dados", "Revisão"];
const WEEK = ["D", "S", "T", "Q", "Q", "S", "S"];
const iso = (d: Date) => format(d, "yyyy-MM-dd");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function useInfo() {
  return useQuery({
    queryKey: ["public-info"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("public_booking_info");
      if (error) throw error;
      return data as Info;
    },
    staleTime: 5 * 60_000,
  });
}

async function fetchMonth(from: string, to: string) {
  const [avail, hol] = await Promise.all([
    supabase.rpc("get_availability", { p_from: from, p_to: to }),
    supabase.from("holidays").select("date, name").gte("date", from).lte("date", to),
  ]);
  if (avail.error) throw avail.error;
  const state = new Map<string, string>();
  for (const a of (avail.data as { date: string; state: string }[]) ?? []) state.set(a.date, a.state);
  const holidays = new Map<string, string>();
  for (const h of (hol.data as { date: string; name: string }[]) ?? []) holidays.set(h.date, h.name);
  return { state, holidays };
}
const monthRange = (m: Date) => [iso(startOfWeek(startOfMonth(m))), iso(endOfWeek(endOfMonth(m)))] as const;

/** Agenda inteira aberta (amanhã até o fim da janela) — para achar o próximo mês com data livre. */
async function fetchWindow(from: string, to: string) {
  const [avail, hol] = await Promise.all([
    supabase.rpc("get_availability", { p_from: from, p_to: to }),
    supabase.from("holidays").select("date").gte("date", from).lte("date", to),
  ]);
  if (avail.error) throw avail.error;
  return {
    free: ((avail.data as { date: string; state: string }[]) ?? []).filter((a) => a.state === "livre" && a.date >= from && a.date <= to).map((a) => a.date),
    holidays: new Set(((hol.data as { date: string }[]) ?? []).map((h) => h.date)),
  };
}

export default function Reservar() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const today = todayISO();
  // Agenda aberta até o fim do ano seguinte; 2028 liberado por completo a pedido do espaço (nov/2026).
  const windowEnd = `${Math.max(Number(today.slice(0, 4)) + 1, 2028)}-12-31`;
  const minMonth = startOfMonth(new Date(today + "T12:00:00"));
  const maxMonth = startOfMonth(new Date(windowEnd + "T12:00:00"));

  const [step, setStep] = useState<Step>("agenda");
  const [dir, setDir] = useState(1);
  const [cursor, setCursor] = useState(minMonth);
  const [monthDir, setMonthDir] = useState(1);
  const [date, setDate] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("diaria");
  const [slot, setSlot] = useState<string | null>(null);
  const [gas, setGas] = useState(false);
  const [flip, setFlip] = useState(false);
  const [client, setClient] = useState<ClientDraft>(emptyClient);
  const [sending, setSending] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [includesOpen, setIncludesOpen] = useState(false);
  const pickTimer = useRef<number>();

  const { data: info } = useInfo();
  const [from, to] = monthRange(cursor);
  const tomorrow = iso(addDays(new Date(today + "T12:00:00"), 1));
  const win = useQuery({ queryKey: ["public-window", tomorrow, windowEnd], queryFn: () => fetchWindow(tomorrow, windowEnd), staleTime: 60_000, retry: 1 });
  const [flash, setFlash] = useState<string | null>(null);
  const month = useQuery({ queryKey: ["public-month", from, to], queryFn: () => fetchMonth(from, to), staleTime: 30_000, retry: 1 });
  // Enquanto o mês não carregou de verdade, nenhuma data fica clicável.
  const monthReady = !!month.data && !!info;
  const loadingMonth = !monthReady && !month.isError;

  // Pré-carrega o mês seguinte para a troca ficar instantânea.
  useEffect(() => {
    const next = addMonths(cursor, 1);
    if (next > maxMonth) return;
    const [f, t] = monthRange(next);
    qc.prefetchQuery({ queryKey: ["public-month", f, t], queryFn: () => fetchMonth(f, t), staleTime: 30_000 });
  }, [cursor]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => window.clearTimeout(pickTimer.current), []);

  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(startOfMonth(cursor)), end: endOfWeek(endOfMonth(cursor)) }),
    [cursor],
  );

  const priceOf = (d: string, holidays?: Map<string, string>): { kind: Kind; price: number | null } | null => {
    if (!info) return null;
    const md = d.slice(5);
    if (md === "12-24") return { kind: "natal", price: info.package_natal };
    if (md === "12-31") return { kind: "ano_novo", price: info.package_ano_novo };
    if (md === "12-25" || md === "01-01") return null; // segundo dia do pacote
    const dow = new Date(d + "T12:00:00").getDay();
    return { kind: "diaria", price: dow === 0 || dow === 6 || holidays?.has(d) ? info.price_weekend : info.price_weekday };
  };

  // Datas livres por mês (só as que dá para reservar online: pacote sem valor fica de fora).
  const months = useMemo(() => {
    if (!win.data || !info) return null;
    const by = new Map<string, { free: number; weekend: number; first: string }>();
    const hol = new Map([...win.data.holidays].map((h) => [h, ""]));
    for (const d of win.data.free) {
      const p = priceOf(d, hol);
      if (!p || p.price == null) continue;
      const ym = d.slice(0, 7);
      const cur = by.get(ym) ?? { free: 0, weekend: 0, first: d };
      cur.free++;
      const dow = new Date(d + "T12:00:00").getDay();
      if (dow === 0 || dow === 6 || win.data.holidays.has(d)) cur.weekend++;
      by.set(ym, cur);
    }
    const list: { ym: string; date: Date; free: number; weekend: number; first: string | null }[] = [];
    for (let m = minMonth; m <= maxMonth; m = addMonths(m, 1)) {
      const ym = iso(m).slice(0, 7);
      const x = by.get(ym);
      list.push({ ym, date: m, free: x?.free ?? 0, weekend: x?.weekend ?? 0, first: x?.first ?? null });
    }
    return list;
  }, [win.data, info]); // eslint-disable-line react-hooks/exhaustive-deps
  const nextFree = months?.find((m) => m.first)?.first ?? null;
  const cursorYm = iso(cursor).slice(0, 7);
  const cursorInfo = months?.find((m) => m.ym === cursorYm) ?? null;
  const nextMonthWithFree = months?.find((m) => m.ym > cursorYm && m.free > 0) ?? null;

  function goToMonth(m: Date, highlight?: string | null) {
    const target = startOfMonth(m);
    if (target < minMonth || target > maxMonth) return;
    setMonthDir(target >= cursor ? 1 : -1);
    setCursor(target);
    if (highlight) { setFlash(highlight); window.setTimeout(() => setFlash((f) => (f === highlight ? null : f)), 2600); }
  }

  function dayState(d: string): "fora" | "passado" | "ocupado" | "livre" {
    if (d <= today || d > windowEnd) return "passado";
    if (!month.data) return "fora";
    const st = month.data.state.get(d);
    if (st && st !== "livre") return "ocupado";
    if (!priceOf(d, month.data.holidays)) return "passado";
    return "livre";
  }

  // Escassez real do mês: só sábados, domingos e feriados (as datas mais procuradas).
  // Quantas datas ainda dá para reservar no mês (todas, não só fim de semana).
  const scarcity = useMemo(() => {
    if (!month.data) return null;
    let total = 0, free = 0, weekendFree = 0;
    for (const d of days) {
      if (!isSameMonth(d, cursor)) continue;
      const k = iso(d);
      if (k <= today || k > windowEnd) continue;
      total++;
      if ((month.data.state.get(k) ?? "livre") !== "livre") continue;
      free++;
      const dow = d.getDay();
      if (dow === 0 || dow === 6 || month.data.holidays.has(k)) weekendFree++;
    }
    const level: "esgotado" | "alerta" | "ok" = free === 0 ? "esgotado" : free <= 5 || free / total <= 0.3 ? "alerta" : "ok";
    return { total, free, weekendFree, level };
  }, [month.data, days, cursor, today, windowEnd]);

  const base = date ? priceOf(date, month.data?.holidays)?.price ?? null : null;
  const addons = (gas ? info?.addon_gas ?? 0 : 0) + (flip ? info?.addon_fliperama ?? 0 : 0);
  const total = base != null ? base + addons : null;
  const pct = info?.deposit_percent ?? 30;
  const deposit = total != null ? Math.round(total * pct) / 100 : null;
  const capacity = info?.capacity ?? 100;
  const dataOk = client.name.trim().split(/\s+/).length >= 2 && cpfValid(client.cpf) && onlyDigits(client.phone).length >= 10 && /\S+@\S+\.\S+/.test(client.email);

  // Métricas: cada etapa aberta (inclusive quando a pessoa volta para ela).
  useEffect(() => { track("etapa", step); }, [step]);

  function go(s: Step) {
    setDir(ORDER.indexOf(s) >= ORDER.indexOf(step) ? 1 : -1);
    setStep(s);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }
  const back = () => go(ORDER[Math.max(0, ORDER.indexOf(step) - 1)]);

  function shiftMonth(delta: number) {
    const n = addMonths(cursor, delta);
    if (n < minMonth || n > maxMonth) return;
    setMonthDir(delta);
    setCursor(n);
  }

  function pick(d: string) {
    if (!monthReady || dayState(d) !== "livre") return;
    const p = priceOf(d, month.data!.holidays)!;
    if (p.price == null) {
      track("pacote", p.kind);
      toast(p.kind === "natal" ? "Pacote de Natal (24 e 25/12)" : "Pacote de Ano Novo (31/12 e 01/01)", {
        description: "O valor do pacote é combinado pelo WhatsApp.",
        action: { label: "Chamar", onClick: () => window.open(whatsappLink(`Olá! Quero saber do ${p.kind === "natal" ? "pacote de Natal" : "pacote de Ano Novo"} de ${d.slice(0, 4)}.`), "_blank") },
      });
      return;
    }
    setDate(d); setKind(p.kind);
    { const dow = new Date(d + "T12:00:00").getDay(); track("data", undefined, { fds: dow === 0 || dow === 6 || !!month.data?.holidays.has(d), mes: d.slice(0, 7) }); }
    if (p.kind !== "diaria") setSlot(null);
    window.clearTimeout(pickTimer.current);
    pickTimer.current = window.setTimeout(() => go("evento"), 280);
  }

  async function submit() {
    if (!date) return;
    setSending(true);
    const { data: res, error } = await supabase.rpc("public_create_reservation", {
      p: {
        date, kind, time_slot: slot, addon_gas: gas, addon_fliperama: flip,
        client: { ...client, cpf: onlyDigits(client.cpf), phone: onlyDigits(client.phone), cep: onlyDigits(client.cep) },
      },
    });
    setSending(false);
    if (error) {
      toast.error(error.message || "Não foi possível reservar. Tente de novo.");
      if (/ocupad|reservada|indispon/i.test(error.message)) {
        setDate(null);
        qc.invalidateQueries({ queryKey: ["public-month"] });
        go("agenda");
      }
      return;
    }
    track("reserva", undefined, { token: (res as { token: string }).token, total: total ?? null });
    navigate(`/contrato/${(res as { token: string }).token}`, { replace: true });
  }

  const monthTitle = cap(format(cursor, "MMMM 'de' yyyy", { locale: ptBR }));
  const monthName = format(cursor, "MMMM", { locale: ptBR });
  const weekday = date ? cap(format(new Date(date + "T12:00:00"), "EEEE", { locale: ptBR })) : "";
  const kindLabel = kind === "natal" ? "Pacote de Natal (24 e 25/12)" : kind === "ano_novo" ? "Pacote de Ano Novo (31/12 e 01/01)" : timeSlotLabel(slot);
  const idx = ORDER.indexOf(step);

  return (
    <PublicShell subtitle="Reserve sua data" whatsText={date ? `Olá! Estou vendo a data ${dateBR(date)} no site e tenho uma dúvida.` : undefined}>
      <StepDashes total={ORDER.length} current={idx} labels={LABELS} />

      <motion.section key={step} custom={dir} variants={stepVariants} initial="enter" animate="center">
          {/* ── 1. AGENDA ─────────────────────────────────────────── */}
          {step === "agenda" && (
            <>
              <h1 className="sr-only">Escolha a sua data</h1>

              {/* Próxima data livre + atalho para os meses com vaga */}
              {months && nextFree && (
                <motion.div variants={rise} className="mb-3 space-y-2.5">
                  <motion.button
                    whileTap={tap}
                    onClick={() => { goToMonth(new Date(nextFree + "T12:00:00"), nextFree); track("data", "proxima-livre"); }}
                    className="flex w-full items-center gap-3 rounded-[24px] border-2 border-gold/60 bg-gradient-to-r from-gold/[0.24] to-gold/[0.07] p-4 text-left shadow-card"
                  >
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold/25 text-gold-soft"><Zap className="h-6 w-6" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-bold uppercase tracking-[0.04em] text-gold-soft">Próxima data disponível</span>
                      <span className="mt-0.5 block text-[19px] font-bold leading-tight">{cap(dateBR(nextFree, { weekday: "long", day: "numeric", month: "long" }))}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-gold px-3 py-1.5 text-[14px] font-bold text-ink">Ver <ChevronRight className="h-4 w-4" /></span>
                  </motion.button>

                  <div className="no-scrollbar -mx-4 overflow-x-auto px-4">
                    <div className="flex w-max gap-1.5">
                      {months.map((m) => {
                        const on = m.ym === cursorYm;
                        return (
                          <motion.button
                            key={m.ym}
                            whileTap={tap}
                            onClick={() => { goToMonth(m.date); track("data", "mes-" + m.ym); }}
                            className={cn(
                              "flex min-w-[64px] flex-col items-center rounded-2xl border px-2.5 py-1.5 text-center transition-colors",
                              on ? "border-espresso bg-espresso text-espresso-fg dark:border-gold dark:bg-gold dark:text-ink"
                                : m.free ? "border-gold/30 bg-surface hover:border-gold/60" : "border-border bg-tint/[0.03] text-muted-foreground",
                            )}
                          >
                            <span className="text-[12.5px] font-bold capitalize">{format(m.date, "MMM", { locale: ptBR }).replace(".", "")}{m.date.getFullYear() !== minMonth.getFullYear() ? ` ${String(m.date.getFullYear()).slice(2)}` : ""}</span>
                            <span className={cn("text-[11px] font-semibold", on ? "opacity-80" : m.free ? "text-success" : "")}>{m.free ? `${m.free} livre${m.free > 1 ? "s" : ""}` : "lotado"}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              )}

              <motion.div variants={rise} className="glass rounded-[28px] p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between">
                  <motion.button whileTap={tap} disabled={cursor <= minMonth} onClick={() => shiftMonth(-1)} className="grid h-11 w-11 place-items-center rounded-2xl border border-border bg-tint/[0.03] disabled:opacity-30" aria-label="Mês anterior">
                    <ChevronLeft className="h-5 w-5" />
                  </motion.button>
                  <div className="relative h-7 flex-1 overflow-hidden text-center">
                    <AnimatePresence mode="popLayout" initial={false} custom={monthDir}>
                      <motion.p
                        key={monthTitle}
                        custom={monthDir}
                        initial={{ y: monthDir > 0 ? 22 : -22, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: monthDir > 0 ? -22 : 22, opacity: 0 }}
                        transition={springSnappy}
                        className="font-display text-[19px] font-semibold"
                      >
                        {monthTitle}
                      </motion.p>
                    </AnimatePresence>
                  </div>
                  <motion.button whileTap={tap} disabled={cursor >= maxMonth} onClick={() => shiftMonth(1)} className="grid h-11 w-11 place-items-center rounded-2xl border border-border bg-tint/[0.03] disabled:opacity-30" aria-label="Próximo mês">
                    <ChevronRight className="h-5 w-5" />
                  </motion.button>
                </div>

                {/* Aviso de escassez (só com o mês carregado) */}
                <AnimatePresence initial={false} mode="wait">
                  {monthReady && scarcity && scarcity.total > 0 && (
                    <motion.div
                      key={from + scarcity.free + scarcity.level}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={springSoft}
                      className="overflow-hidden"
                    >
                      <div className={cn(
                        "mb-3 rounded-2xl border px-3 py-2.5",
                        scarcity.level === "esgotado" ? "border-destructive/30 bg-destructive/[0.07]" : scarcity.level === "alerta" ? "border-warning/35 bg-warning/[0.08]" : "border-gold/25 bg-gold/[0.06]",
                      )}>
                        <p className="flex items-center gap-2 text-[13px] font-bold leading-snug">
                          {scarcity.level === "esgotado" ? <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
                            : scarcity.level === "alerta" ? <Flame className="h-4 w-4 shrink-0 text-warning" />
                            : <CalendarHeart className="h-4 w-4 shrink-0 text-gold-soft" />}
                          {scarcity.level === "esgotado"
                            ? `Nenhuma data livre em ${monthName}`
                            : scarcity.level === "alerta"
                              ? `Atenção: só ${scarcity.free === 1 ? "resta 1 data livre" : `restam ${scarcity.free} datas livres`} em ${monthName}`
                              : `${scarcity.free} datas disponíveis em ${monthName}`}
                        </p>
                        <p className="mt-0.5 pl-6 text-[12px] text-muted-foreground">
                          {scarcity.level === "esgotado"
                            ? (nextMonthWithFree
                              ? <button onClick={() => goToMonth(nextMonthWithFree.date, nextMonthWithFree.first)} className="font-bold text-gold-soft underline underline-offset-2">
                                  Ver {format(nextMonthWithFree.date, "MMMM", { locale: ptBR })}: {nextMonthWithFree.free} {nextMonthWithFree.free === 1 ? "data livre" : "datas livres"} →
                                </button>
                              : "Veja o próximo mês: as datas estão saindo rápido.")
                            : scarcity.weekendFree === 0
                              ? "Nenhuma no fim de semana — só dias de semana."
                              : `${scarcity.weekendFree === 1 ? "1 delas é" : `${scarcity.weekendFree} delas são`} em fim de semana ou feriado.`}
                        </p>
                        <div className="mt-2 h-1 overflow-hidden rounded-full bg-tint/[0.08]">
                          <motion.div
                            className={cn("h-full rounded-full", scarcity.level === "esgotado" ? "bg-destructive" : scarcity.level === "alerta" ? "bg-warning" : "bg-gradient-to-r from-gold to-gold-deep")}
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.round(((scarcity.total - scarcity.free) / scarcity.total) * 100)}%` }}
                            transition={{ ...springSoft, delay: 0.1 }}
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="mb-1.5 grid grid-cols-7 gap-1 text-center">
                  {WEEK.map((w, i) => <span key={i} className={cn("text-[11px] font-bold", i === 0 || i === 6 ? "text-gold-soft" : "text-muted-foreground")}>{w}</span>)}
                </div>

                <div className="relative">
                  <AnimatePresence mode="popLayout" initial={false} custom={monthDir}>
                    <motion.div
                      key={from}
                      initial={{ opacity: 0, x: monthDir > 0 ? 36 : -36 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: monthDir > 0 ? -36 : 36 }}
                      transition={springSoft}
                      className="grid grid-cols-7 gap-1"
                    >
                      {days.map((d) => {
                        const k = iso(d);
                        const inMonth = isSameMonth(d, cursor);
                        if (!inMonth) return <div key={k} className="aspect-square" />;
                        const st = monthReady ? dayState(k) : "fora";
                        const free = st === "livre";
                        const sel = date === k;
                        const md = k.slice(5);
                        const pkg = free && (md === "12-24" || md === "12-31");
                        const holiday = monthReady && month.data!.holidays.get(k);
                        return (
                          <motion.button
                            key={k}
                            whileTap={free ? { scale: 0.88 } : undefined}
                            transition={springSnappy}
                            disabled={!free}
                            onClick={() => pick(k)}
                            title={st === "ocupado" ? "Data reservada" : holiday || undefined}
                            className={cn(
                              "relative grid aspect-square place-items-center rounded-[14px] text-[15px] font-semibold tabular",
                              st === "fora" && "text-muted-foreground/35",
                              st === "passado" && "text-muted-foreground/35",
                              st === "ocupado" && "bg-destructive/[0.08] text-destructive/75",
                              free && !sel && "border border-gold/25 bg-white/80 text-foreground shadow-[0_1px_0_rgb(255_255_255/0.6)_inset] hover:border-gold/60 dark:bg-white/[0.06]",
                              flash === k && !sel && "animate-pulse ring-2 ring-gold ring-offset-2 ring-offset-background",
                              sel && "text-ink",
                            )}
                          >
                            {sel && <motion.span layoutId="dia-escolhido" className="glass-gold absolute inset-0 z-0 rounded-[14px]" transition={springSnappy} />}
                            <span className="relative z-10">{format(d, "d")}</span>
                            {st === "ocupado" && <i className="absolute bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-destructive" />}
                            {holiday && free && !sel && <i className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-gold" />}
                            {pkg && !sel && <Gift className="absolute right-1 top-1 h-3 w-3 text-gold-soft" />}
                          </motion.button>
                        );
                      })}
                    </motion.div>
                  </AnimatePresence>

                  {/* Carregando: nada fica clicável e o aviso aparece por cima */}
                  <AnimatePresence>
                    {(loadingMonth || month.isError) && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, transition: { duration: 0.2 } }}
                        className="absolute inset-0 z-10 grid place-items-center rounded-2xl bg-background/40 backdrop-blur-[2px]"
                      >
                        <motion.div initial={{ scale: 0.9, y: 6 }} animate={{ scale: 1, y: 0 }} transition={springSoft} className="glass-strong flex max-w-[270px] flex-col items-center gap-2 rounded-[22px] px-5 py-4 text-center">
                          {month.isError ? (
                            <>
                              <AlertCircle className="h-6 w-6 text-destructive" />
                              <p className="text-[14px] font-bold">Não foi possível carregar a agenda</p>
                              <button onClick={() => month.refetch()} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-gold-soft"><RotateCcw className="h-3.5 w-3.5" /> Tentar de novo</button>
                            </>
                          ) : (
                            <>
                              <Loader2 className="h-6 w-6 animate-spin text-gold-soft" />
                              <p className="text-[14px] font-bold">Carregando as datas disponíveis…</p>
                              <p className="text-[12px] text-muted-foreground">Só um instante: conferindo a agenda em tempo real.</p>
                            </>
                          )}
                        </motion.div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[12px] text-muted-foreground">
                  <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-[4px] border border-gold/40 bg-white dark:bg-white/10" /> Disponível</span>
                  <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-[4px] bg-destructive/25" /> Reservado</span>
                  <span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-gold" /> Feriado</span>
                </div>
              </motion.div>
              <motion.p variants={rise} className="mt-4 text-center text-[13px] text-muted-foreground">
                Nossa agenda está aberta até <b className="text-foreground">dezembro de {windowEnd.slice(0, 4)}</b>.
              </motion.p>
            </>
          )}

          {/* ── 2. SEU EVENTO ─────────────────────────────────────── */}
          {step === "evento" && date && (
            <>
              <StepHeading title="Sobre o seu evento" subtitle={dateLong(date)} />
              {kind !== "diaria" ? (
                <motion.div variants={rise} className="mb-4 flex items-start gap-3 rounded-[22px] border border-gold/35 bg-gold/[0.08] p-4">
                  <PartyPopper className="mt-0.5 h-5 w-5 shrink-0 text-gold-soft" />
                  <div>
                    <p className="font-bold">{kind === "natal" ? "Pacote de Natal" : "Pacote de Ano Novo"}</p>
                    <p className="mt-0.5 text-[13.5px] text-muted-foreground">
                      {kind === "natal" ? "24 e 25 de dezembro" : "31 de dezembro e 1º de janeiro"} juntos, numa reserva só · {brl(base)}
                    </p>
                  </div>
                </motion.div>
              ) : (
                <motion.div variants={rise} className="glass mb-4 rounded-[26px] p-5">
                  <p className="mb-3 flex items-center gap-2 text-[14px] font-bold"><Clock className="h-4 w-4 text-gold-soft" /> Horário ({HOURS} horas de evento)</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(info?.time_slots ?? []).map((s) => (
                      <motion.button
                        key={s}
                        whileTap={tap}
                        transition={springSnappy}
                        onClick={() => setSlot(s)}
                        className={cn("relative h-14 rounded-2xl border text-[16px] font-bold", slot === s ? "border-transparent text-ink" : "border-border bg-tint/[0.02] hover:border-gold/50")}
                      >
                        {slot === s && <motion.span layoutId="faixa-escolhida" className="glass-gold absolute inset-0 z-0 rounded-2xl" transition={springSnappy} />}
                        <span className="relative z-10">{timeSlotLabel(s)}</span>
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              )}

              <motion.p variants={rise} className="mb-2.5 px-1 text-[13px] font-semibold text-muted-foreground">Adicionais (opcionais)</motion.p>
              <div className="space-y-2.5">
                {([
                  { on: gas, set: setGas, ...ADDON_INFO.gas, price: info?.addon_gas },
                  { on: flip, set: setFlip, ...ADDON_INFO.fliperama, price: info?.addon_fliperama },
                ]).map((a) => (
                  <motion.button
                    key={a.title}
                    variants={rise}
                    whileTap={tap}
                    onClick={() => a.set(!a.on)}
                    className={cn("flex w-full items-center gap-4 rounded-[22px] border p-4 text-left", a.on ? "border-gold/60 bg-gold/[0.09]" : "surface")}
                  >
                    <div className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl duration-300", a.on ? "bg-gold text-ink" : "bg-gold/12 text-gold-soft")}><a.icon className="h-5 w-5" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{a.title} <span className="tabular font-semibold text-gold-soft">+ {brl(a.price)}</span></p>
                      <p className="text-[13px] text-muted-foreground">{a.text}</p>
                    </div>
                    <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 duration-200", a.on ? "border-gold bg-gold text-ink" : "border-border")}>
                      <AnimatePresence>{a.on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={springSnappy}><Check className="h-4 w-4" strokeWidth={3} /></motion.span>}</AnimatePresence>
                    </span>
                  </motion.button>
                ))}
              </div>
            </>
          )}

          {/* ── 3. O ESPAÇO ───────────────────────────────────────── */}
          {step === "espaco" && date && (
            <>
              <StepHeading title="Conheça o espaço" subtitle={`${weekday}, ${dateBR(date, { day: "numeric", month: "long" })} · ${kindLabel}`} />

              <motion.div variants={rise} className="surface mb-3 grid grid-cols-3 overflow-hidden rounded-[22px]">
                {TRUST.map((t, i) => (
                  <div key={t.label} className={cn("px-2 py-4 text-center", i > 0 && "border-l border-border/70")}>
                    <t.icon className="mx-auto h-5 w-5 text-gold-soft" />
                    <p className="mt-1.5 font-display text-[22px] font-semibold leading-none tabular">{t.label === "convidados" ? capacity : t.value}</p>
                    <p className="mt-1 text-[11.5px] text-muted-foreground">{t.label === "convidados" ? "máx. de convidados" : t.label}</p>
                  </div>
                ))}
              </motion.div>

              <motion.div variants={rise} className="glass mb-3 rounded-[26px] p-5">
                <p className="mb-3 flex items-center gap-2 font-display text-[19px] font-semibold"><Sparkles className="h-[18px] w-[18px] text-gold-soft" /> O que está incluso</p>
                <div className="grid grid-cols-2 gap-2">
                  {HIGHLIGHTS.map((h) => (
                    <div key={h.label} className="flex items-center gap-2.5 rounded-2xl bg-tint/[0.04] px-3 py-2.5 text-[13px] font-medium">
                      <h.icon className="h-4 w-4 shrink-0 text-gold-soft" /> <span className="leading-tight">{h.label}</span>
                    </div>
                  ))}
                </div>
                <motion.button whileTap={tap} onClick={() => { setIncludesOpen(true); track("incluso", step); }} className="mt-3 flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl border border-border bg-tint/[0.03] text-[14px] font-semibold hover:border-gold/50">
                  Ver os {INCLUDED.length} itens inclusos e os horários <ChevronRight className="h-4 w-4" />
                </motion.button>
              </motion.div>

              {info?.google?.count ? (
                <motion.div variants={rise} className="mb-3"><GoogleRatingCard g={info.google} where="espaco" /></motion.div>
              ) : null}

              <motion.div variants={rise} className="mb-3 flex items-start gap-3 rounded-[22px] border border-gold/30 bg-gold/[0.07] p-4">
                <CalendarHeart className="mt-0.5 h-5 w-5 shrink-0 text-gold-soft" />
                <div className="text-[13.5px]">
                  <p className="font-bold">Um evento por dia</p>
                  <p className="text-muted-foreground">No seu dia, o espaço inteiro é só seu e dos seus convidados.</p>
                </div>
              </motion.div>

              <motion.button variants={rise} whileTap={tap} onClick={() => { setMapOpen(true); track("mapa", step); }} className="surface flex w-full items-center gap-3.5 rounded-[22px] p-4 text-left hover:border-gold/40">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold/12 text-gold-soft"><MapPin className="h-[22px] w-[22px]" /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-[15.5px] font-bold">Onde ficamos</p>
                  <p className="text-[13px] text-muted-foreground">Botafogo, Justinópolis · toque para ver no mapa</p>
                </div>
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </motion.button>
            </>
          )}

          {/* ── 4. VALOR ──────────────────────────────────────────── */}
          {step === "valor" && date && total != null && (
            <>
              <StepHeading title="O valor da sua data" subtitle={`${weekday}, ${dateBR(date, { day: "numeric", month: "long", year: "numeric" })}`} />
              <motion.div variants={rise} className="glass-gold relative overflow-hidden rounded-[28px] px-5 pb-5 pt-6 text-center">
                <Mark className="absolute -left-4 -top-3 w-24 opacity-[0.12]" />
                <p className="relative text-[13px] font-semibold text-ink/75">{kind === "diaria" ? `${weekday} · ${kindLabel}` : kindLabel} · até {capacity} pessoas</p>
                <motion.p
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ ...springSoft, delay: 0.15 }}
                  className="relative my-1 font-display text-[50px] font-semibold leading-none tabular text-ink"
                >
                  {brl(total)}
                </motion.p>
                <div className="relative mx-auto mt-3 inline-flex items-stretch gap-4 rounded-2xl bg-ink/[0.08] px-4 py-2.5">
                  <div><p className="text-[11px] font-semibold text-ink/65">Sinal ({pct}%)</p><p className="tabular text-[17px] font-bold text-ink">{brl(deposit)}</p></div>
                  <div className="w-px bg-ink/15" />
                  <div><p className="text-[11px] font-semibold text-ink/65">Restante</p><p className="tabular text-[17px] font-bold text-ink">{brl(total - (deposit ?? 0))}</p></div>
                </div>
                <p className="relative mt-3 text-[12px] text-ink/70">
                  {addons > 0 ? `Locação ${brl(base)} + adicionais ${brl(addons)}` : "Valor fixo da diária, respeitado o limite de convidados."}
                </p>
              </motion.div>

              <motion.p variants={rise} className="mb-2.5 mt-6 px-1 text-[13px] font-semibold text-muted-foreground">Como podemos te ajudar?</motion.p>
              <div className="space-y-2.5">
                <ActionCard icon={CalendarHeart} title="Reservar esta data" text="Garanta o dia agora: seus dados, as regras e o contrato para assinar." highlight onClick={() => go("dados")} />
                <ActionCard icon={MapPin} title="Ver onde fica" text="Botafogo, Justinópolis · Ribeirão das Neves." onClick={() => { setMapOpen(true); track("mapa", step); }} />
              </div>
            </>
          )}

          {/* ── 5. DADOS ──────────────────────────────────────────── */}
          {step === "dados" && (
            <>
              <StepHeading title="Seus dados" subtitle="Eles vão direto para o contrato. O endereço se completa sozinho pelo CEP." />
              <motion.div
                variants={rise}
                className="glass rounded-[26px] p-5"
                onFocusCapture={(e) => trackField((e.target as HTMLElement).closest("label")?.querySelector("span")?.textContent)}
              >
                <ClientFields value={client} onChange={setClient} compact />
              </motion.div>
            </>
          )}

          {/* ── 6. REVISÃO ────────────────────────────────────────── */}
          {step === "revisao" && date && (
            <>
              <StepHeading title="Confira e reserve" subtitle="Está tudo certo? No próximo passo você lê as regras e assina." />

              <motion.div variants={rise} className="glass mb-3 rounded-[26px] p-5">
                <div className="flex items-center gap-4">
                  <div className="glass-gold grid h-[68px] w-[68px] shrink-0 place-items-center rounded-[20px] text-center text-ink">
                    <div className="leading-none">
                      <p className="font-display text-[28px] font-semibold">{format(new Date(date + "T12:00:00"), "dd")}</p>
                      <p className="mt-1 text-[11px] font-bold">{format(new Date(date + "T12:00:00"), "MMM yyyy", { locale: ptBR }).replace(".", "")}</p>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[17px] font-bold">{weekday}</p>
                    <p className="text-[14px] text-muted-foreground">{kindLabel}</p>
                    <p className="text-[13px] text-muted-foreground">até {capacity} convidados · {HOURS}h de evento</p>
                  </div>
                </div>
                <div className="hairline my-4" />
                <div className="space-y-2">
                  <DataRow label={kind === "diaria" ? "Locação (1 dia)" : "Pacote (2 dias)"} value={brl(base)} />
                  {gas && <DataRow label="Taxa de gás" value={brl(info?.addon_gas)} />}
                  {flip && <DataRow label="Fliperama" value={brl(info?.addon_fliperama)} />}
                  <div className="hairline !my-3" />
                  <DataRow label="Total" value={brl(total)} strong />
                  <DataRow label={`Sinal para confirmar (${pct}%)`} value={brl(deposit)} accent />
                  <DataRow label="Restante" value={brl(total != null && deposit != null ? total - deposit : null)} />
                </div>
              </motion.div>

              <motion.div variants={rise} className="glass mb-3 rounded-[26px] p-5">
                <div className="mb-3 flex items-center gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold/15 text-[14px] font-bold text-gold-soft">{initials(client.name || "?")}</div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-muted-foreground">Locatário(a)</p>
                    <p className="truncate font-bold">{client.name}</p>
                  </div>
                  <button onClick={() => go("dados")} className="ml-auto text-[13px] font-semibold text-gold-soft">Editar</button>
                </div>
                <div className="space-y-1.5">
                  <DataRow label="CPF" value={client.cpf} />
                  <DataRow label="WhatsApp" value={client.phone} />
                  <DataRow label="E-mail" value={<span className="break-all font-medium">{client.email}</span>} />
                  {client.street && <DataRow label="Endereço" value={<span className="font-medium">{`${client.street}${client.number ? `, ${client.number}` : ""} · ${client.district}`}</span>} />}
                </div>
              </motion.div>

              <motion.div variants={rise} className="surface rounded-[26px] p-5">
                <p className="mb-3 font-display text-[18px] font-semibold">Como fica daqui para frente</p>
                <ol className="relative space-y-4 before:absolute before:bottom-3 before:left-[15px] before:top-3 before:w-px before:bg-gold/30">
                  {[
                    ["Leia as regras e assine", "Você marca as regras do espaço e assina o contrato com sua rubrica, pelo celular."],
                    ["Pague o sinal", `${brl(deposit)} no Pix ou em dinheiro, como preferir.`],
                    ["Data garantida", "Com o sinal confirmado, o dia é seu."],
                  ].map(([t, d], i) => (
                    <li key={t} className="relative flex gap-3">
                      <span className="glass-gold relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold text-ink">{i + 1}</span>
                      <div className="pt-0.5"><p className="text-[14.5px] font-bold">{t}</p><p className="text-[13px] text-muted-foreground">{d}</p></div>
                    </li>
                  ))}
                </ol>
                <p className="mt-4 rounded-2xl bg-tint/[0.04] px-3.5 py-2.5 text-[12.5px] text-muted-foreground">
                  A data fica separada para você por <b className="text-foreground">{info?.hold_hours ?? 24} horas</b> enquanto você assina e paga o sinal. Depois disso, volta a ficar livre.
                </p>
              </motion.div>
            </>
          )}
      </motion.section>

      {/* Barra inferior */}
      <AnimatePresence>
        {step !== "agenda" && (
          <BottomBar key="bar">
            <motion.button whileTap={tap} onClick={back} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-tint/[0.06] hover:bg-tint/[0.1]" aria-label="Voltar">
              <ArrowLeft className="h-5 w-5" />
            </motion.button>
            <div className="min-w-0 flex-1 px-1">
              <p className="truncate text-[11.5px] font-semibold text-muted-foreground">
                {step === "valor" || step === "revisao" ? `Sinal (${pct}%)` : date ? cap(dateBR(date, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")) : ""}
              </p>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.p
                  key={String(step === "valor" || step === "revisao" ? deposit : total)}
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -10, opacity: 0 }}
                  transition={springSnappy}
                  className="tabular truncate text-[16px] font-bold"
                >
                  {brl(step === "valor" || step === "revisao" ? deposit : total)}
                </motion.p>
              </AnimatePresence>
            </div>
            {step === "evento" && (
              <Button onClick={() => go("espaco")} disabled={kind === "diaria" && !slot} className="h-12 shrink-0 px-5">Continuar <ArrowRight /></Button>
            )}
            {step === "espaco" && <Button onClick={() => go("valor")} className="h-12 shrink-0 px-5">Ver o valor <ArrowRight /></Button>}
            {step === "valor" && <Button onClick={() => go("dados")} className="h-12 shrink-0 px-5">Reservar <ArrowRight /></Button>}
            {step === "dados" && (
              <Button onClick={() => (dataOk ? go("revisao") : toast.error("Confira nome completo, CPF, WhatsApp e e-mail."))} className={cn("h-12 shrink-0 px-5", !dataOk && "opacity-60")}>
                Continuar <ArrowRight />
              </Button>
            )}
            {step === "revisao" && (
              <Button onClick={submit} disabled={sending} className="h-12 shrink-0 px-5">
                {sending ? <Loader2 className="animate-spin" /> : <Check />} Ir para o contrato
              </Button>
            )}
          </BottomBar>
        )}
      </AnimatePresence>

      <MapSheet open={mapOpen} onOpenChange={setMapOpen} />
      <IncludesSheet open={includesOpen} onOpenChange={setIncludesOpen} slots={info?.time_slots ?? []} capacity={capacity} gas={info?.addon_gas} fliperama={info?.addon_fliperama} />
    </PublicShell>
  );
}
