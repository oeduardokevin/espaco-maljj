import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Lightbulb, Minus, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useTheme } from "@/hooks/useTheme";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";
import { WEEKDAYS_SHORT, WEEK_ORDER, toMin, useArenaSettings, type Hours } from "../data";
import { addMonths, monthLabel, monthStart, useClasses, type ArenaClass } from "../escolinhaData";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const BAR = { light: "#A87508", dark: "#B98414" };
const N = (v: unknown) => Number(v ?? 0);

interface Row { date: string; start_time: string; end_time: string; kind: string; price: number; client_id: string | null; client?: { name: string } | null }

const lastDay = (first: string) => { const d = new Date(first + "T12:00:00"); d.setMonth(d.getMonth() + 1); d.setDate(0); return d.toLocaleDateString("en-CA"); };
const daysOf = (first: string) => { const out: string[] = []; const d = new Date(first + "T12:00:00"); const m = d.getMonth(); while (d.getMonth() === m) { out.push(d.toLocaleDateString("en-CA")); d.setDate(d.getDate() + 1); } return out; };
const hours = (r: { start_time: string; end_time: string }) => (toMin(r.end_time.slice(0, 5)) - toMin(r.start_time.slice(0, 5))) / 60;

function useMonthRows(first: string) {
  return useQuery({
    queryKey: ["arena", "panel", "rows", first],
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await db.from("arena_bookings").select("date, start_time, end_time, kind, price, client_id, client:arena_clients(name)")
        .eq("status", "ativa").gte("date", first).lte("date", lastDay(first));
      if (error) throw error;
      return (data ?? []).map((r: Row) => ({ ...r, price: N(r.price) }));
    },
    staleTime: 60_000,
  });
}

/** Recebido por mês (reservas pelo dia do pagamento + mensalidades pagas), últimos 6 meses. */
function useRevenue6(first: string) {
  return useQuery({
    queryKey: ["arena", "panel", "rev6", first],
    queryFn: async () => {
      const from = addMonths(first, -5), to = lastDay(first);
      const [b, f] = await Promise.all([
        db.from("arena_bookings").select("paid_at, price, paid_amount, payment_status").in("payment_status", ["pago", "parcial"]).gte("paid_at", from).lte("paid_at", to),
        db.from("arena_fees").select("paid_at, amount").eq("status", "pago").gte("paid_at", from).lte("paid_at", to),
      ]);
      if (b.error) throw b.error;
      if (f.error) throw f.error;
      const months = Array.from({ length: 6 }, (_, i) => addMonths(from, i));
      const sum: Record<string, number> = Object.fromEntries(months.map((m) => [m, 0]));
      for (const r of b.data ?? []) { const k = String(r.paid_at).slice(0, 8) + "01"; if (k in sum) sum[k] += r.payment_status === "pago" ? N(r.price) : N(r.paid_amount); }
      for (const r of f.data ?? []) { const k = String(r.paid_at).slice(0, 8) + "01"; if (k in sum) sum[k] += N(r.amount); }
      return months.map((m) => ({ month: m, value: sum[m] }));
    },
    staleTime: 60_000,
  });
}

interface Cell { wd: number; h: number; open: number; used: number }
interface Stats {
  openH: number; gameH: number; classH: number; occ: number; revenue: number; perHour: number; games: number;
  grid: Cell[]; hoursRange: [number, number]; mix: { label: string; value: number }[]; top: { name: string; h: number; v: number }[];
}

function compute(first: string, hoursCfg: Hours | undefined, rows: Row[], classes: ArenaClass[]): Stats {
  const days = daysOf(first);
  const cells = new Map<string, Cell>();
  let openH = 0, minH = 24, maxH = 0;
  const cell = (wd: number, h: number) => { const k = `${wd}:${h}`; if (!cells.has(k)) cells.set(k, { wd, h, open: 0, used: 0 }); return cells.get(k)!; };
  const used = new Set<string>();
  const mark = (date: string, s: string, e: string) => { for (let m = toMin(s.slice(0, 5)); m < toMin(e.slice(0, 5)); m += 60) used.add(`${date}:${Math.floor(m / 60)}`); };
  for (const r of rows) mark(r.date, r.start_time, r.end_time);
  let classH = 0;
  for (const d of days) {
    const wd = new Date(d + "T12:00:00").getDay();
    for (const c of classes.filter((c) => c.active && c.weekday === wd)) { mark(d, c.start_time, c.end_time); classH += hours(c); }
    for (const [a, z] of hoursCfg?.[String(wd)] ?? []) {
      for (let m = toMin(a); m + 60 <= Math.min(toMin(z), 24 * 60); m += 60) {
        const h = Math.floor(m / 60);
        openH += 1; minH = Math.min(minH, h); maxH = Math.max(maxH, h);
        const c = cell(wd, h); c.open += 1; if (used.has(`${d}:${h}`)) c.used += 1;
      }
    }
  }
  const games = rows.filter((r) => r.kind !== "aula");
  const gameH = games.reduce((s, r) => s + hours(r), 0);
  const revenue = games.reduce((s, r) => s + r.price, 0);
  const usedOpen = [...cells.values()].reduce((s, c) => s + c.used, 0);
  const byKind = (k: string) => games.filter((r) => r.kind === k).reduce((s, r) => s + hours(r), 0);
  const per = new Map<string, { name: string; h: number; v: number }>();
  for (const r of games) {
    if (!r.client_id) continue;
    const p = per.get(r.client_id) ?? { name: r.client?.name ?? "Cliente", h: 0, v: 0 };
    p.h += hours(r); p.v += r.price; per.set(r.client_id, p);
  }
  return {
    openH, gameH, classH, games: games.length, revenue,
    occ: openH ? usedOpen / openH : 0,
    perHour: gameH ? revenue / gameH : 0,
    grid: [...cells.values()], hoursRange: [minH, maxH],
    mix: [{ label: "Mensalistas", value: byKind("mensalista") }, { label: "Avulsos", value: byKind("avulso") }, { label: "Eventos", value: byKind("evento") }, { label: "Aulas da escolinha", value: classH }],
    top: [...per.values()].sort((a, b) => b.h - a.h).slice(0, 5),
  };
}

function Delta({ now, before, pct }: { now: number; before: number; pct?: boolean }) {
  if (!before) return null;
  const d = pct ? (now - before) * 100 : ((now - before) / before) * 100;
  const flat = Math.abs(d) < 1;
  const Icon = flat ? Minus : d > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-[12.5px] font-semibold tabular", flat ? "text-muted-foreground" : d > 0 ? "text-success" : "text-destructive")}>
      <Icon className="h-3.5 w-3.5" />{flat ? "igual" : `${d > 0 ? "+" : ""}${Math.round(d)}${pct ? " p.p." : "%"}`}
      <span className="hidden font-normal text-muted-foreground sm:inline">&nbsp;vs. mês anterior</span>
    </span>
  );
}

function Tile({ label, value, hint, delta }: { label: string; value: string; hint?: string; delta?: React.ReactNode }) {
  return (
    <div className="card p-4 sm:p-5">
      <p className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1.5 font-display text-[20px] leading-none tabular min-[400px]:text-[22px] sm:text-[28px]">{value}</p>
      <div className="mt-2 min-h-[18px]">{delta}</div>
      {hint && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

const hh = (h: number) => `${h}h`;

export default function ArenaPanel() {
  const { theme } = useTheme();
  const bar = theme === "dark" ? BAR.dark : BAR.light;
  const [month, setMonth] = useState(monthStart());
  const prev = addMonths(month, -1);
  const { data: settings } = useArenaSettings();
  const { data: classes = [] } = useClasses();
  const { data: rows, isLoading } = useMonthRows(month);
  const { data: prevRows } = useMonthRows(prev);
  const { data: rev6 } = useRevenue6(month);
  const [hover, setHover] = useState<number | null>(null);

  const st = useMemo(() => (rows && settings ? compute(month, settings.hours, rows, classes) : null), [rows, settings, classes, month]);
  const pv = useMemo(() => (prevRows && settings ? compute(prev, settings.hours, prevRows, classes) : null), [prevRows, settings, classes, prev]);

  const idle = useMemo(() => (st ? [...st.grid].filter((c) => c.open >= 2).sort((a, b) => a.used / a.open - b.used / b.open || a.h - b.h).slice(0, 5) : []), [st]);
  const strong = useMemo(() => (st ? [...st.grid].filter((c) => c.open >= 2).sort((a, b) => b.used / b.open - a.used / a.open)[0] : null), [st]);
  const lostValue = st && settings ? st.grid.reduce((s, c) => s + (c.open - c.used), 0) * settings.price_avulso : 0;
  const maxRev = Math.max(...(rev6 ?? []).map((r) => r.value), 1);
  const mixTotal = st ? st.mix.reduce((s, m) => s + m.value, 0) || 1 : 1;
  const hoursList = st ? Array.from({ length: st.hoursRange[1] - st.hoursRange[0] + 1 }, (_, i) => st.hoursRange[0] + i) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="hidden font-display text-[34px] leading-none lg:block">Painel</h1>
          <p className="text-[14.5px] text-muted-foreground lg:mt-2">Como a quadra está sendo usada e onde dá para crescer.</p>
        </div>
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
          <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior"><ChevronLeft /></Button>
          <span className="min-w-[160px] text-center font-display text-[18px] first-letter:uppercase">{monthLabel(month)}</span>
          <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês"><ChevronRight /></Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Ocupação" value={st ? `${Math.round(st.occ * 100)}%` : "…"} hint={st ? `${(st.gameH + st.classH).toLocaleString("pt-BR")}h de ${st.openH}h abertas` : undefined} delta={st && pv ? <Delta now={st.occ} before={pv.occ} pct /> : null} />
        <Tile label="Faturamento do mês" value={st ? brl(st.revenue) : "…"} hint="Jogos do mês, pagos ou não" delta={st && pv ? <Delta now={st.revenue} before={pv.revenue} /> : null} />
        <Tile label="Horas vendidas" value={st ? `${st.gameH.toLocaleString("pt-BR")}h` : "…"} hint={st ? `${st.games} jogos` : undefined} delta={st && pv ? <Delta now={st.gameH} before={pv.gameH} /> : null} />
        <Tile label="Média por hora" value={st ? brl(st.perHour) : "…"} hint="Valor médio de cada hora vendida" delta={st && pv ? <Delta now={st.perHour} before={pv.perHour} /> : null} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        {/* Mapa de ocupação */}
        <section className="card p-5 sm:p-6">
          <header className="mb-4">
            <h2 className="text-[17px] font-bold">Mapa de ocupação</h2>
            <p className="text-[13px] text-muted-foreground">Quanto cada horário ficou ocupado no mês. Mais escuro = mais cheio.</p>
          </header>
          {isLoading || !st ? <div className="skeleton h-72" /> : (
            <div>
              <table className="w-full table-fixed border-separate border-spacing-[3px] text-center sm:border-spacing-1">
                <thead>
                  <tr>
                    <th className="w-9 sm:w-12" />
                    {WEEK_ORDER.map((wd) => <th key={wd} className="pb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground sm:text-[12px] sm:tracking-wider">{WEEKDAYS_SHORT[wd]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {hoursList.map((h) => (
                    <tr key={h}>
                      <th className="pr-1 text-right text-[11px] font-semibold tabular text-muted-foreground sm:text-[12px]">{hh(h)}</th>
                      {WEEK_ORDER.map((wd) => {
                        const c = st.grid.find((x) => x.wd === wd && x.h === h);
                        if (!c) return <td key={wd} className="h-8 rounded-md sm:h-10 sm:rounded-lg bg-[repeating-linear-gradient(135deg,hsl(var(--tint)/0.04)_0_5px,transparent_5px_10px)]" aria-label="fechado" />;
                        const rate = c.used / c.open;
                        return (
                          <td key={wd} title={`${WEEKDAYS_SHORT[wd]} ${hh(h)}: ocupado em ${c.used} de ${c.open} dias`}
                            className={cn("h-8 rounded-md text-[10.5px] font-bold tabular sm:h-10 sm:rounded-lg sm:text-[12.5px]", rate >= 0.55 ? "text-ink" : "text-foreground/80")}
                            style={{ background: `hsl(var(--gold) / ${(0.07 + rate * 0.88).toFixed(2)})` }}>
                            {Math.round(rate * 100)}%
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 flex items-center gap-2 text-[12px] text-muted-foreground">
                <span>Vazio</span>
                <span className="h-2.5 w-28 rounded-full" style={{ background: "linear-gradient(90deg, hsl(var(--gold)/0.07), hsl(var(--gold)/0.95))" }} />
                <span>Cheio</span>
                <span className="ml-3 inline-block h-2.5 w-5 rounded bg-[repeating-linear-gradient(135deg,hsl(var(--tint)/0.15)_0_3px,transparent_3px_6px)]" /> Fechado
              </div>
            </div>
          )}
        </section>

        {/* Horários vagos */}
        <section className="card p-5 sm:p-6">
          <header className="mb-4 flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gold/15 text-gold-soft"><Lightbulb className="h-[18px] w-[18px]" /></span>
            <div>
              <h2 className="text-[17px] font-bold leading-tight">Horários mais vagos</h2>
              <p className="text-[13px] text-muted-foreground">Bons para promoção, aula nova ou mensalista</p>
            </div>
          </header>
          {!st ? <div className="skeleton h-48" /> : (
            <>
              <ul className="space-y-2">
                {idle.map((c) => (
                  <li key={`${c.wd}${c.h}`} className="flex items-center gap-3 rounded-2xl bg-tint/[0.03] px-3.5 py-2.5 ring-1 ring-inset ring-border">
                    <span className="w-[78px] shrink-0 whitespace-nowrap font-display text-[16px] tabular">{WEEKDAYS_SHORT[c.wd]} {hh(c.h)}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-tint/[0.06]"><span className="block h-full rounded-full" style={{ width: `${(c.used / c.open) * 100}%`, background: bar }} /></span>
                    <span className="w-28 text-right text-[13px] text-muted-foreground">livre {c.open - c.used} de {c.open} {c.open === 1 ? "vez" : "vezes"}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 space-y-1.5 rounded-2xl bg-gold/[0.08] p-4 text-[13.5px] leading-relaxed ring-1 ring-inset ring-gold/30">
                {strong && <p><b>Horário mais forte:</b> {WEEKDAYS_SHORT[strong.wd]} às {hh(strong.h)} ({Math.round((strong.used / strong.open) * 100)}% ocupado).</p>}
                {settings && <p><b>Potencial parado:</b> as horas vagas do mês valeriam até <b className="tabular">{brl(lostValue)}</b> no preço avulso.</p>}
              </div>
            </>
          )}
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Recebido por mês */}
        <section className="card p-5 sm:p-6 lg:col-span-2">
          <header className="mb-4">
            <h2 className="text-[17px] font-bold">Recebido por mês</h2>
            <p className="text-[13px] text-muted-foreground">Reservas e mensalidades, pelo mês em que o dinheiro entrou</p>
          </header>
          {!rev6 ? <div className="skeleton h-56" /> : (
            <div className="relative flex h-56 items-end gap-3 border-b border-border pb-0 sm:gap-6" role="img" aria-label={`Recebido nos últimos 6 meses: ${rev6.map((r) => `${monthLabel(r.month)} ${brl(r.value)}`).join(", ")}`}>
              {rev6.map((r, i) => (
                <div key={r.month} className="relative flex h-full flex-1 flex-col items-center justify-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <span className={cn("mb-1.5 whitespace-nowrap text-[12px] font-semibold tabular transition-opacity", hover === i || r.month === month ? "opacity-100" : "opacity-0 sm:opacity-60")}>
                    {r.value >= 1000 ? `R$ ${(r.value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(r.value).replace(",00", "")}
                  </span>
                  <span className="w-full max-w-[44px] rounded-t-[4px] transition-[height] duration-500" style={{ height: `${Math.max((r.value / maxRev) * 82, r.value ? 2 : 0)}%`, background: bar, opacity: r.month === month ? 1 : 0.55 }} />
                  <span className="absolute -bottom-6 text-[12px] font-semibold capitalize text-muted-foreground">{monthLabel(r.month).slice(0, 3)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="h-6" />
        </section>

        {/* Mix de horas */}
        <section className="card p-5 sm:p-6">
          <h2 className="mb-4 text-[17px] font-bold">Uso da quadra</h2>
          {!st ? <div className="skeleton h-40" /> : (
            <ul className="space-y-3.5">
              {st.mix.filter((m) => m.value > 0).map((m) => (
                <li key={m.label}>
                  <div className="mb-1.5 flex items-baseline justify-between text-[14px]"><span className="font-medium">{m.label}</span><span className="tabular"><b>{m.value.toLocaleString("pt-BR")}h</b> <span className="text-muted-foreground">· {Math.round((m.value / mixTotal) * 100)}%</span></span></div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-tint/[0.06]"><div className="h-full rounded-full" style={{ width: `${(m.value / mixTotal) * 100}%`, background: bar }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Quem mais joga */}
      <section className="card p-5 sm:p-6">
        <header className="mb-4 flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gold/15 text-gold-soft"><Trophy className="h-[18px] w-[18px]" /></span>
          <h2 className="text-[17px] font-bold">Quem mais jogou no mês</h2>
        </header>
        {!st ? <div className="skeleton h-32" /> : st.top.length === 0 ? <p className="py-4 text-center text-muted-foreground">Nenhum jogo neste mês.</p> : (
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {st.top.map((t, i) => (
              <li key={t.name} className="flex items-center gap-3 rounded-2xl bg-tint/[0.03] px-3.5 py-3 ring-1 ring-inset ring-border">
                <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full font-display text-[14px]", i === 0 ? "bg-gold text-ink" : "bg-tint/[0.07]")}>{i + 1}</span>
                <span className="min-w-0"><span className="block truncate font-semibold">{t.name}</span><span className="block text-[12.5px] tabular text-muted-foreground">{t.h.toLocaleString("pt-BR")}h · {brl(t.v)}</span></span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-[13px] text-muted-foreground">Veja o histórico de cada um em <Link to="/arena/clientes" className="font-semibold text-gold-soft hover:underline">Clientes</Link>.</p>
      </section>
    </div>
  );
}
