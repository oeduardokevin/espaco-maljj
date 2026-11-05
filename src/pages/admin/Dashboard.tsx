import { useMemo } from "react";
import { Link } from "react-router-dom";
import { motion, type Variants } from "framer-motion";
import {
  AlertTriangle, ArrowRight, CalendarHeart, CalendarRange, CircleDollarSign, Gift, MessageCircle, Sparkles,
} from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { useAllReservations, useCalendarData } from "@/data/queries";
import { useAuth, firstName } from "@/hooks/useAuth";
import { greeting, longToday, todayISO } from "@/lib/dates";
import {
  KIND_LABEL, PAYMENT_SHORT, PAYMENT_TONE, brl, dateBR, dateLong, formatPhone, timeSlotLabel, waLink, firstWord,
} from "@/lib/format";
import { cn } from "@/lib/utils";

const item: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.05 * i, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } }),
};

function daysUntil(dateIso: string, today: string) {
  return Math.round((new Date(dateIso + "T12:00:00").getTime() - new Date(today + "T12:00:00").getTime()) / 86400000);
}

export default function Dashboard() {
  const { profile } = useAuth();
  const name = firstName(profile);
  const today = todayISO();
  const monthStart = today.slice(0, 8) + "01";
  const monthEnd = (() => {
    const [y, m] = today.split("-").map(Number);
    return `${y}-${String(m).padStart(2, "0")}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  })();

  const { data: all, isLoading } = useAllReservations();
  const { data: month } = useCalendarData(monthStart, monthEnd);

  const s = useMemo(() => {
    const list = all ?? [];
    const future = list.filter((r) => (r.event_date_end ?? r.event_date) >= today);
    const next = future[0];
    const thisMonth = list.filter((r) => r.event_date >= monthStart && r.event_date <= monthEnd);
    const toConfirm = future.filter((r) => r.payment_status === "nao_informado" || r.payment_status === "pendente").length;
    const conflictDates = new Set(future.filter((r) => r.conflicts > 0).map((r) => r.event_date));
    const year = today.slice(0, 4);
    const inYear = list.filter((r) => r.event_date.startsWith(year)).length;
    const known = future.filter((r) => r.payment_status !== "nao_informado" && r.remaining != null);
    const toReceive = known.reduce((a, r) => a + (r.remaining ?? 0), 0);

    const busy = new Set<string>();
    const inMonth = (d: string | null) => !!d && d >= monthStart && d <= monthEnd;
    for (const r of month?.reservations ?? []) { if (inMonth(r.event_date)) busy.add(r.event_date); if (inMonth(r.event_date_end)) busy.add(r.event_date_end!); }
    for (const b of month?.blocks ?? []) if (inMonth(b.date)) busy.add(b.date);
    const totalDays = Number(monthEnd.slice(8));
    return {
      next, upcoming: future.slice(next ? 1 : 0, 7), monthCount: thisMonth.length, toConfirm,
      conflicts: conflictDates.size, inYear, toReceive, freeDays: Math.max(0, totalDays - busy.size),
    };
  }, [all, month, today, monthStart, monthEnd]);

  const next = s.next;
  const wa = next ? waLink(next.client_phone, `Olá, ${firstWord(next.client_name)}! Aqui é do Espaço Maljj.`) : null;

  return (
    <>
      <motion.header initial="hidden" animate="show" custom={0} variants={item} className="mb-7">
        <p className="text-[15px] text-muted-foreground">{longToday()}</p>
        <h1 className="mt-1 font-display text-[36px] leading-tight lg:text-[44px]">
          {greeting()}{name ? `, ${name}` : ""}.
        </h1>
      </motion.header>

      {s.conflicts > 0 && (
        <motion.div initial="hidden" animate="show" custom={1} variants={item}>
          <Link
            to="/admin/agenda"
            className="mb-4 flex items-center gap-3 rounded-2xl border border-destructive/35 bg-destructive/[0.07] px-4 py-3 text-[14px] font-medium text-destructive"
          >
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span className="flex-1">
              {s.conflicts} {s.conflicts === 1 ? "data tem" : "datas têm"} mais de uma reserva. Abra a agenda para decidir qual vale.
            </span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </motion.div>
      )}

      <div className="grid gap-3 lg:grid-cols-3">
        <motion.div initial="hidden" animate="show" custom={2} variants={item} className="glass rounded-[26px] p-5 lg:col-span-2 lg:p-6">
          <div className="flex items-center justify-between">
            <span className="label">Próximo evento</span>
            <CalendarHeart className="h-4 w-4 text-gold-soft" strokeWidth={1.8} />
          </div>
          {isLoading ? (
            <div className="mt-4 space-y-2"><div className="skeleton h-7 w-2/3" /><div className="skeleton h-5 w-1/2" /></div>
          ) : next ? (
            <>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-2xl font-bold tracking-tight">{next.client_name}</p>
                  <p className="mt-1 text-[15px] text-muted-foreground">
                    {dateLong(next.event_date)} · {next.kind !== "diaria" ? KIND_LABEL[next.kind] : timeSlotLabel(next.time_slot)}
                  </p>
                </div>
                <span className="rounded-full bg-gold/15 px-3 py-1 text-[13px] font-bold text-gold-soft">
                  {(() => { const d = daysUntil(next.event_date, today); return d <= 0 ? "Hoje" : d === 1 ? "Amanhã" : `Em ${d} dias`; })()}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", PAYMENT_TONE[next.payment_status].chip)}>
                  {PAYMENT_SHORT[next.payment_status]}
                </span>
                <span className="text-[13px] text-muted-foreground">{next.total_value == null ? "Valor a definir" : brl(next.total_value)}</span>
                <span className="text-[13px] text-muted-foreground">· {formatPhone(next.client_phone)}</span>
                {wa && (
                  <a href={wa} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-success/12 px-3 py-1.5 text-[13px] font-semibold text-success hover:bg-success/20">
                    <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                  </a>
                )}
              </div>
            </>
          ) : (
            <p className="mt-5 text-lg font-bold">Nenhum evento marcado.</p>
          )}
        </motion.div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
          <motion.div initial="hidden" animate="show" custom={3} variants={item}>
            <StatCard glass label="Reservas no mês" value={isLoading ? "…" : s.monthCount} icon={CalendarRange} />
          </motion.div>
          <motion.div initial="hidden" animate="show" custom={4} variants={item}>
            <StatCard glass label="Datas livres no mês" value={isLoading ? "…" : s.freeDays} icon={Sparkles} />
          </motion.div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Pagamentos a confirmar" value={isLoading ? "…" : s.toConfirm} icon={CircleDollarSign} hint="Não informado ou pendente" />
        <StatCard label="Conflitos" value={isLoading ? "…" : s.conflicts} icon={AlertTriangle} hint="Datas com mais de uma reserva" />
        <StatCard label="Eventos no ano" value={isLoading ? "…" : s.inYear} icon={CalendarHeart} />
        <StatCard label="A receber (informado)" value={isLoading ? "…" : brl(s.toReceive)} icon={CircleDollarSign} hint="Só reservas com pagamento registrado" />
      </div>

      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight">Próximas datas</h2>
          <Link to="/admin/agenda" className="inline-flex items-center gap-1 text-[14px] font-semibold text-gold-soft">
            Ver agenda <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="space-y-2">
          {isLoading && Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-16" />)}
          {s.upcoming.map((r) => (
            <div key={r.id} className={cn("surface flex items-center gap-3 rounded-2xl px-4 py-3", r.conflicts > 0 && "border-destructive/40")}>
              <div className="w-14 shrink-0 text-center">
                <p className="text-[20px] font-bold leading-none tabular">{r.event_date.slice(8)}</p>
                <p className="mt-0.5 text-[11px] font-semibold uppercase text-muted-foreground">
                  {new Date(r.event_date + "T12:00:00").toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}
                </p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate font-semibold">
                  {r.kind !== "diaria" && <Gift className="h-4 w-4 shrink-0 text-gold-soft" />}
                  {r.conflicts > 0 && <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />}
                  <span className="truncate">{r.client_name}</span>
                </p>
                <p className="truncate text-[13px] text-muted-foreground">
                  {dateBR(r.event_date, { weekday: "long" })} · {r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)}
                </p>
              </div>
              <span className={cn("hidden rounded-full border px-2.5 py-0.5 text-xs font-semibold sm:inline-flex", PAYMENT_TONE[r.payment_status].chip)}>
                {PAYMENT_SHORT[r.payment_status]}
              </span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
