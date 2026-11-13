import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarClock, Check, CircleDollarSign, Clock3, GraduationCap, MapPin, Plus, Settings2, Sparkles, Wallet, Globe, Users } from "lucide-react";
import { useAuth, firstName } from "@/hooks/useAuth";
import { KIND_LABEL, bookingName, hhmm, isoDay, useBookings, type Booking } from "../agendaData";
import { useClasses } from "../escolinhaData";
import { SiteRequests } from "../components/SiteRequests";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  WEEKDAYS, WEEKDAYS_SHORT, WEEK_ORDER, hLabel, hoursText, openStatus, rangesOf, toMin, useArenaCourts, useArenaSettings, weeklyHours,
} from "../data";

function greeting(d: Date) {
  const h = d.getHours();
  return h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

/** Faixa do dia: do primeiro ao último horário, com a hora atual marcada. */
type Seg =
  | { type: "free"; s: number; e: number }
  | { type: "booking"; s: number; e: number; b: Booking }
  | { type: "closed"; s: number; e: number };

const fmtH = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;
const KIND_TONE: Record<string, string> = { mensalista: "var(--court-orange)", evento: "var(--plum)", aula: "var(--success)", avulso: "var(--gold)" };

/** Divide o dia em blocos: horas livres (uma por bloco), reservas (do tamanho que ocupam) e intervalos fechados. */
function daySegments(ranges: [string, string][], bookings: Booking[]): Seg[] {
  const bs = bookings.map((b) => ({ b, s: toMin(hhmm(b.start_time)), e: toMin(hhmm(b.end_time)) })).sort((x, y) => x.s - y.s);
  const open = ranges.map(([a, z]) => [toMin(a), toMin(z)] as const).sort((x, y) => x[0] - y[0]);
  const start = Math.min(...open.map((r) => r[0]), ...bs.map((x) => x.s));
  const end = Math.max(...open.map((r) => r[1]), ...bs.map((x) => x.e));
  const isOpen = (m: number) => open.some(([a, z]) => m >= a && m < z);
  const out: Seg[] = [];
  let m = start;
  while (m < end) {
    const hit = bs.find((x) => x.s <= m && x.e > m);
    if (hit) { out.push({ type: "booking", s: hit.s, e: hit.e, b: hit.b }); m = hit.e; continue; }
    const nextB = bs.find((x) => x.s > m)?.s ?? Infinity;
    if (isOpen(m)) {
      const closeAt = open.find(([a, z]) => m >= a && m < z)![1];
      const e = Math.min(m + 60 - (m % 60 || 0), closeAt, nextB, end);
      out.push({ type: "free", s: m, e });
      m = e;
    } else {
      const nextOpen = open.find(([a]) => a > m)?.[0] ?? end;
      const e = Math.min(nextOpen, nextB, end);
      const last = out[out.length - 1];
      if (last?.type === "closed") last.e = e; else out.push({ type: "closed", s: m, e });
      m = e;
    }
  }
  return out;
}

function DayStrip({ ranges, now, bookings = [], date }: { ranges: [string, string][]; now: Date; bookings?: Booking[]; date: string }) {
  const nowRef = useRef<HTMLAnchorElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const segs = useMemo(() => (ranges.length || bookings.length ? daySegments(ranges, bookings) : []), [ranges, bookings]);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  useEffect(() => {
    const el = nowRef.current, box = scroller.current;
    if (el && box && box.scrollWidth > box.clientWidth) box.scrollTo({ left: el.offsetLeft - 16, behavior: "smooth" });
  }, [segs.length]);

  if (!segs.length) {
    return <p className="rounded-2xl border border-dashed border-white/15 px-4 py-6 text-center text-[14px] text-espresso-muted">Hoje a quadra não abre.</p>;
  }
  return (
    <div ref={scroller} className="no-scrollbar -mx-5 overflow-x-auto px-5 sm:-mx-0 sm:px-0">
      <ol className="flex min-w-max gap-1.5 sm:min-w-0">
        {segs.map((g) => {
          const hours = (g.e - g.s) / 60;
          const past = g.e <= nowMin;
          const live = g.s <= nowMin && nowMin < g.e;
          const progress = live ? ((nowMin - g.s) / (g.e - g.s)) * 100 : 0;
          const style = { flexGrow: hours, flexBasis: 0, minWidth: `${Math.max(hours, g.type === "closed" ? 0.5 : 1) * (g.type === "closed" ? 56 : 116)}px` };
          if (g.type === "closed") {
            return (
              <li key={`c${g.s}`} style={style} className="grid place-items-center rounded-2xl bg-[repeating-linear-gradient(135deg,rgb(255_255_255/0.035)_0_6px,transparent_6px_12px)] px-2 text-center text-[11.5px] font-semibold text-espresso-muted/70">
                fechado
              </li>
            );
          }
          const time = `${fmtH(g.s)}–${fmtH(g.e)}`;
          const liveTag = live && (
            <span className="inline-flex items-center gap-1 rounded-full bg-gold px-1.5 py-px text-[10.5px] font-bold uppercase tracking-wider text-ink">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ink" /> agora
            </span>
          );
          const bar = live && (
            <span className="absolute inset-x-3 bottom-2 h-[3px] overflow-hidden rounded-full bg-white/10">
              <span className="block h-full rounded-full bg-gold" style={{ width: `${progress}%` }} />
            </span>
          );
          if (g.type === "free") {
            return (
              <li key={`f${g.s}`} style={style} className="flex">
                <Link
                  ref={live ? nowRef : undefined}
                  to={`/arena/agenda?novo=${date}&hora=${String(Math.floor(g.s / 60)).padStart(2, "0")}:${String(g.s % 60).padStart(2, "0")}`}
                  aria-label={`Livre das ${time}. Reservar`}
                  className={cn(
                    "group relative flex min-h-[84px] w-full flex-col justify-between rounded-2xl border border-dashed px-3 py-2.5 transition-colors",
                    past ? "border-white/[0.07] text-espresso-muted/45" : "border-white/[0.16] text-espresso-muted hover:border-gold/60 hover:bg-gold/[0.06] hover:text-espresso-fg",
                    live && "border-solid border-gold/70 bg-gold/[0.07] text-espresso-fg",
                  )}
                >
                  <span className="flex items-center justify-between gap-1 whitespace-nowrap text-[12px] font-semibold tabular">{time}{liveTag}</span>
                  <span className="flex items-center gap-1 text-[13.5px] font-semibold">
                    {past ? "Passou" : <>Livre <Plus className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" /></>}
                  </span>
                  {bar}
                </Link>
              </li>
            );
          }
          const b = g.b;
          const tone = KIND_TONE[b.kind] ?? KIND_TONE.avulso;
          return (
            <li key={b.id} style={style} className="flex">
              <Link
                ref={live ? nowRef : undefined}
                to={b.id.startsWith("aula:") ? `/arena/escolinha?turma=${b.id.slice(5)}` : `/arena/agenda?reserva=${b.id}`}
                className={cn("relative flex min-h-[84px] w-full flex-col justify-between overflow-hidden rounded-2xl px-3 py-2.5 text-espresso-fg transition-transform duration-200 hover:-translate-y-0.5", past && "opacity-55")}
                style={{
                  background: `linear-gradient(160deg, hsl(${tone} / 0.30), hsl(${tone} / 0.12))`,
                  boxShadow: live ? `inset 0 0 0 2px hsl(var(--gold))` : `inset 0 0 0 1px hsl(${tone} / 0.45)`,
                }}
              >
                <span className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full" style={{ background: `hsl(${tone})` }} />
                <span className="flex items-center justify-between gap-1 whitespace-nowrap text-[12px] font-semibold tabular text-espresso-fg/75">{time}{liveTag}</span>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-bold leading-tight">{bookingName(b)}</span>
                  <span className="block truncate text-[12px] text-espresso-fg/65">{KIND_LABEL[b.kind]}{b.kind !== "aula" && (b.payment_status === "pendente" || b.payment_status === "parcial") ? " · a receber" : ""}</span>
                </span>
                {bar}
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const ROADMAP = [
  { etapa: 1, title: "Base do sistema", text: "Troca entre Espaço e Arena, visual próprio, horários e preços", done: true, icon: Settings2 },
  { etapa: 2, title: "Agenda por hora", text: "Avulsos, eventos e mensalistas com valor combinado", done: true, icon: CalendarClock },
  { etapa: 3, title: "Escolinha", text: "Turmas, alunos, mensalidades e frequência", done: true, icon: GraduationCap },
  { etapa: 4, title: "Cobranças", text: "Entradas, a receber, despesas e lembrete no WhatsApp", done: true, icon: Wallet },
  { etapa: 5, title: "Site de reserva", text: "O cliente escolhe o horário, paga no Pix e envia o comprovante", done: true, icon: Globe },
  { etapa: 7, title: "Painel e polimento", text: "Ocupação, mapa de horários, horários vagos e dados de exemplo", done: true, icon: Sparkles },
  { etapa: 6, title: "Gestão do grupo", text: "Espaço e Arena somados, extrato para o contador e quem está devendo", done: true, icon: Users },
];

export default function ArenaHome() {
  const { profile } = useAuth();
  const { data: s, isLoading } = useArenaSettings();
  const { data: courts } = useArenaCourts();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);

  const today = now.getDay();
  const todayRanges = useMemo(() => rangesOf(s?.hours, today), [s, today]);
  const status = s ? openStatus(s.hours, now) : null;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const court = courts?.[0];
  const todayIso = isoDay(now);
  const { data: realToday = [] } = useBookings(todayIso, todayIso);
  const { data: classes = [] } = useClasses();
  const todayBookings = useMemo<Booking[]>(() => [
    ...realToday,
    ...classes.filter((c) => c.weekday === now.getDay()).map((c) => ({
      id: `aula:${c.id}`, court_id: c.court_id, client_id: null, series_id: null, date: todayIso, start_time: c.start_time, end_time: c.end_time,
      kind: "aula" as const, title: c.name, price: 0, payment_status: "isento" as const, paid_amount: 0, payment_method: null, status: "ativa" as const, notes: null, client: null,
    })),
  ].sort((a, b) => a.start_time.localeCompare(b.start_time)), [realToday, classes, todayIso, now]);
  const todaySummary = useMemo(() => {
    const games = todayBookings.filter((b) => b.kind !== "aula").length;
    const lessons = todayBookings.length - games;
    const freeLeft = todayRanges.length ? daySegments(todayRanges, todayBookings).filter((g) => g.type === "free" && g.e > nowMinutes).length : 0;
    const parts = [
      games ? `${games} ${games === 1 ? "reserva" : "reservas"}` : "Nenhuma reserva",
      lessons ? `${lessons} ${lessons === 1 ? "aula" : "aulas"}` : "",
      todayRanges.length ? (freeLeft ? `${freeLeft} ${freeLeft === 1 ? "horário livre" : "horários livres"}` : "lotado") : "",
    ];
    return parts.filter(Boolean).join(" · ");
  }, [todayBookings, todayRanges, nowMinutes]);
  const dateLabel = now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="space-y-5">
      {/* Cabeçalho em faixa marinho: quadra agora */}
      <section className="relative overflow-hidden rounded-[26px] bg-espresso p-5 text-espresso-fg shadow-lift sm:p-7">
        <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-[hsl(var(--court-blue)/0.30)] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-[hsl(var(--court-orange)/0.16)] blur-3xl" />
        {/* três faixas da logo */}
        <div className="pointer-events-none absolute -right-10 top-6 hidden rotate-[-14deg] flex-col gap-2 opacity-80 sm:flex" aria-hidden>
          <span className="h-2.5 w-56 rounded-full bg-gold/70" />
          <span className="ml-6 h-2.5 w-52 rounded-full bg-[hsl(var(--court-orange)/0.75)]" />
          <span className="ml-12 h-2.5 w-48 rounded-full bg-[hsl(var(--court-blue)/0.8)]" />
        </div>

        <div className="relative">
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-espresso-muted first-letter:uppercase">{dateLabel}</p>
          <h1 className="mt-1.5 font-display text-[30px] leading-[1.02] sm:text-[40px]">
            {greeting(now)}{firstName(profile) ? `, ${firstName(profile)}` : ""}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {status && (
              <span className={cn("inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[14px] font-bold", status.open ? "bg-success/20 text-[hsl(150_60%_70%)]" : "bg-white/[0.08] text-espresso-fg")}>
                <span className={cn("h-2 w-2 rounded-full", status.open ? "bg-[hsl(150_60%_60%)]" : "bg-espresso-muted")} />
                {status.label}
              </span>
            )}
            {court && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1.5 text-[13px] font-medium text-espresso-muted">
                {court.name} · {court.surface.toLowerCase()}{court.covered ? ", coberta" : ""}
              </span>
            )}
          </div>

          <div className="mt-6">
            <div className="mb-2.5 flex items-baseline justify-between gap-3">
              <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-espresso-muted">Hoje na quadra</p>
              <p className="text-[13px] text-espresso-muted">{isLoading ? "…" : hoursText(todayRanges)}</p>
            </div>
            {isLoading ? <div className="h-[84px] animate-pulse rounded-2xl bg-white/[0.05]" /> : <DayStrip ranges={todayRanges} now={now} bookings={todayBookings} date={todayIso} />}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13.5px] text-espresso-muted">
                {todaySummary}
              </p>
              <Link to="/arena/agenda" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-gold px-4 text-[14px] font-bold text-ink transition-transform active:scale-95">
                Abrir agenda <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <SiteRequests />

      <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        {/* Semana */}
        <section className="card p-5 sm:p-6">
          <header className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-[hsl(var(--court-blue)/0.14)] text-[hsl(var(--court-blue))]"><Clock3 className="h-[18px] w-[18px]" /></span>
              <div>
                <h2 className="text-[17px] font-bold leading-tight">Horário da semana</h2>
                <p className="text-[13px] text-muted-foreground">{s ? `${weeklyHours(s.hours).toLocaleString("pt-BR")} horas de quadra por semana` : " "}</p>
              </div>
            </div>
            <Link to="/arena/configuracoes" className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold text-gold-soft hover:bg-gold/10">Editar <ArrowUpRight className="h-3.5 w-3.5" /></Link>
          </header>
          <ul className="divide-y divide-border">
            {WEEK_ORDER.map((d) => {
              const r = rangesOf(s?.hours, d);
              const isToday = d === today;
              return (
                <li key={d} className={cn("flex items-center justify-between gap-3 py-2.5 text-[14.5px]", isToday && "font-semibold")}>
                  <span className="flex items-center gap-2.5">
                    <span className={cn("grid h-7 w-10 place-items-center rounded-lg text-[12px] font-bold uppercase", isToday ? "bg-gold text-ink" : "bg-tint/[0.05] text-muted-foreground")}>{WEEKDAYS_SHORT[d]}</span>
                    <span className="hidden sm:inline">{WEEKDAYS[d]}</span>
                  </span>
                  <span className={cn("tabular", !r.length && "text-muted-foreground")}>{s ? hoursText(r) : "…"}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="space-y-5">
          {/* Preços */}
          <section className="card p-5 sm:p-6">
            <header className="mb-4 flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-gold/15 text-gold-soft"><CircleDollarSign className="h-[18px] w-[18px]" /></span>
              <div>
                <h2 className="text-[17px] font-bold leading-tight">Valor da hora</h2>
                <p className="text-[13px] text-muted-foreground">Base para a agenda e o site</p>
              </div>
            </header>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { label: "Avulso", v: s?.price_avulso },
                { label: "Mensalista", v: s?.price_mensalista },
                { label: "Evento", v: s?.price_evento },
              ].map((p) => (
                <div key={p.label} className="rounded-2xl bg-tint/[0.04] p-3 text-center ring-1 ring-inset ring-border">
                  <p className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">{p.label}</p>
                  <p className="mt-1 font-display text-[21px] leading-none tabular">{p.v != null ? brl(p.v).replace(",00", "") : "…"}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Endereço */}
          <section className="card flex items-start gap-3 p-5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[hsl(var(--court-orange)/0.14)] text-[hsl(var(--court-orange))]"><MapPin className="h-[18px] w-[18px]" /></span>
            <div className="text-[14px] leading-snug">
              <p className="font-semibold">{s?.address ?? "Rua Candelária, 380 · Botafogo"}</p>
              <p className="mt-1 text-muted-foreground">Bar · Play infantil · Sinuca</p>
            </div>
          </section>
        </div>
      </div>

      {/* Construção do sistema */}
      <section className="card p-5 sm:p-6">
        <header className="mb-4 flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-tint/[0.06] text-foreground/80"><Users className="h-[18px] w-[18px]" /></span>
          <div>
            <h2 className="text-[17px] font-bold leading-tight">O que vem por aí</h2>
            <p className="text-[13px] text-muted-foreground">Cada etapa entra no sistema assim que fica pronta</p>
          </div>
        </header>
        <ol className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {ROADMAP.map((r) => {
            const Icon = r.icon;
            return (
              <li key={r.etapa} className={cn("relative rounded-2xl p-4 ring-1 ring-inset", r.done ? "bg-gold/[0.12] ring-gold/40" : "bg-tint/[0.03] ring-border")}>
                <div className="flex items-center justify-between">
                  <span className={cn("grid h-8 w-8 place-items-center rounded-lg", r.done ? "bg-gold text-ink" : "bg-tint/[0.06] text-muted-foreground")}>
                    {r.done ? <Check className="h-4 w-4" strokeWidth={3} /> : <Icon className="h-4 w-4" />}
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Etapa {r.etapa}</span>
                </div>
                <p className="mt-3 font-semibold leading-tight">{r.title}</p>
                <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{r.text}</p>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
