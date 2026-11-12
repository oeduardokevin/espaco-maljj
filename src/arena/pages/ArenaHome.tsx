import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarClock, Check, CircleDollarSign, Clock3, GraduationCap, MapPin, Settings2, Wallet, Globe, Users } from "lucide-react";
import { useAuth, firstName } from "@/hooks/useAuth";
import { bookingName, hhmm, isoDay, useBookings, type Booking } from "../agendaData";
import { useClasses } from "../escolinhaData";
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
function DayStrip({ ranges, now, bookings = [] }: { ranges: [string, string][]; now: Date; bookings?: Booking[] }) {
  if (!ranges.length) {
    return <p className="rounded-2xl border border-dashed border-white/15 px-4 py-6 text-center text-[14px] text-espresso-muted">Hoje a quadra não abre.</p>;
  }
  const start = Math.min(...ranges.map(([a]) => toMin(a)), ...bookings.map((b) => toMin(hhmm(b.start_time))));
  const end = Math.max(...ranges.map(([, b]) => toMin(b)), ...bookings.map((b) => toMin(hhmm(b.end_time))));
  const span = end - start;
  const hours: number[] = [];
  for (let m = Math.ceil(start / 60) * 60; m <= end; m += 60) hours.push(m);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nowPct = ((nowMin - start) / span) * 100;
  return (
    <div>
      {/* Trilho em pílula de vidro: tudo dentro dele também é pílula */}
      <div className="relative h-14 rounded-full bg-white/[0.03] p-1.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.06),inset_0_-8px_18px_-12px_rgb(0_0_0/0.6)] ring-1 ring-inset ring-white/[0.09]">
        <div className="relative h-full">
          {/* horário aberto: vidro claro */}
          {ranges.map(([a, b]) => (
            <div
              key={a}
              className="absolute inset-y-0 rounded-full bg-[linear-gradient(180deg,rgb(243_237_226/0.10),rgb(243_237_226/0.04))] ring-1 ring-inset ring-[rgb(243_237_226/0.12)]"
              style={{ left: `${((toMin(a) - start) / span) * 100}%`, width: `${((toMin(b) - toMin(a)) / span) * 100}%` }}
            />
          ))}
          {/* marcas das horas: pontinhos discretos */}
          {hours.slice(1, -1).map((m) => (
            <span key={m} className="absolute top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/20" style={{ left: `${((m - start) / span) * 100}%` }} />
          ))}
          {bookings.map((b) => {
            const s = toMin(hhmm(b.start_time)), e = toMin(hhmm(b.end_time));
            const tone = b.kind === "mensalista" ? "var(--court-orange)" : b.kind === "evento" ? "var(--plum)" : b.kind === "aula" ? "var(--success)" : "var(--gold)";
            return (
              <Link
                key={b.id}
                to={b.id.startsWith("aula:") ? `/arena/escolinha?turma=${b.id.slice(5)}` : `/arena/agenda?reserva=${b.id}`}
                title={`${bookingName(b)} · ${hLabel(hhmm(b.start_time))}–${hLabel(hhmm(b.end_time))}`}
                className="absolute inset-y-0 z-[5] flex items-center gap-1.5 overflow-hidden rounded-full px-3 text-[12.5px] font-semibold text-espresso-fg backdrop-blur-md transition-transform duration-200 hover:-translate-y-px"
                style={{
                  left: `calc(${((s - start) / span) * 100}% + 2px)`,
                  width: `calc(${((e - s) / span) * 100}% - 4px)`,
                  background: `linear-gradient(180deg, hsl(${tone} / 0.34), hsl(${tone} / 0.18))`,
                  boxShadow: `inset 0 0 0 1px hsl(${tone} / 0.55), inset 0 1px 0 rgb(255 255 255 / 0.18), 0 6px 18px -10px hsl(${tone} / 0.9)`,
                }}
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `hsl(${tone})` }} />
                <span className="truncate">{bookingName(b)}</span>
              </Link>
            );
          })}
          {nowPct >= 0 && nowPct <= 100 && (
            <span className="absolute -inset-y-1 z-10 w-[3px] -translate-x-1/2 rounded-full bg-gold shadow-[0_0_14px_2px_hsl(var(--gold)/0.6)]" style={{ left: `${nowPct}%` }} />
          )}
        </div>
      </div>
      <div className="relative mx-1.5 mt-2 h-4 text-[11.5px] font-semibold tabular text-espresso-muted">
        {hours.map((m, i) => (
          <span key={m} className={cn("absolute -translate-x-1/2", i === 0 && "translate-x-0", i === hours.length - 1 && "-translate-x-full")} style={{ left: `${((m - start) / span) * 100}%` }}>
            {hLabel(`${String(Math.floor(m / 60)).padStart(2, "0")}:00`)}
          </span>
        ))}
      </div>
    </div>
  );
}

const ROADMAP = [
  { etapa: 1, title: "Base do sistema", text: "Troca entre Espaço e Arena, visual próprio, horários e preços", done: true, icon: Settings2 },
  { etapa: 2, title: "Agenda por hora", text: "Avulsos, eventos e mensalistas com valor combinado", done: true, icon: CalendarClock },
  { etapa: 3, title: "Escolinha", text: "Turmas, alunos, mensalidades e frequência", done: true, icon: GraduationCap },
  { etapa: 4, title: "Cobranças", text: "Entradas, a receber, despesas e lembrete no WhatsApp", done: true, icon: Wallet },
  { etapa: 5, title: "Site de reserva", text: "O cliente escolhe o horário e paga na hora", icon: Globe },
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
            {isLoading ? <div className="h-14 animate-pulse rounded-2xl bg-white/[0.05]" /> : <DayStrip ranges={todayRanges} now={now} bookings={todayBookings} />}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13.5px] text-espresso-muted">
                {todayBookings.length === 0 ? "Nenhuma reserva hoje." : `${todayBookings.length} ${todayBookings.length === 1 ? "reserva" : "reservas"} hoje`}
              </p>
              <Link to="/arena/agenda" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-gold px-4 text-[14px] font-bold text-ink transition-transform active:scale-95">
                Abrir agenda <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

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
              <p className="font-semibold">Rua Candelária, 380 · Botafogo</p>
              <p className="text-muted-foreground">Justinópolis, Ribeirão das Neves</p>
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
        <ol className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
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
