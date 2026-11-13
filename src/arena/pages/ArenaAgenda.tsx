import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarPlus, ChevronLeft, ChevronRight, Globe, Plus, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/kit";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";
import { WEEKDAYS, WEEKDAYS_SHORT, fromMin, hLabel, rangesOf, toMin, useArenaSettings, type Hours } from "../data";
import {
  KIND_LABEL, KIND_STYLE, PAY_LABEL, PAY_STYLE, addDays, bookingName, dowOf, dueOf, hhmm, isoDay, useBookings, weekStart,
  type Booking, type BookingKind,
} from "../agendaData";
import { BookingForm, type BookingDraft } from "../components/BookingForm";
import { BookingSheet } from "../components/BookingSheet";
import { useClasses, type ArenaClass } from "../escolinhaData";

/** Aulas da escolinha viram blocos na agenda (não são reservas: vêm das turmas). */
function classBlocks(classes: ArenaClass[], iso: string): Booking[] {
  const dow = dowOf(iso);
  return classes.filter((c) => c.weekday === dow).map((c) => ({
    id: `aula:${c.id}`, court_id: c.court_id, client_id: null, series_id: null, date: iso, start_time: c.start_time, end_time: c.end_time,
    kind: "aula", title: c.name, price: 0, payment_status: "isento", paid_amount: 0, payment_method: null, status: "ativa",
    notes: c.teacher?.name ?? null, client: null,
  }));
}

type View = "dia" | "semana";

/** Faixa de horas mostrada num dia: horário de funcionamento + qualquer reserva fora dele. */
function hourSpan(hours: Hours | undefined, days: string[], bookings: Booking[]): [number, number] {
  let a = 24 * 60, b = 0;
  for (const d of days) for (const [s, e] of rangesOf(hours, dowOf(d))) { a = Math.min(a, toMin(s)); b = Math.max(b, toMin(e)); }
  for (const x of bookings) { a = Math.min(a, toMin(hhmm(x.start_time))); b = Math.max(b, toMin(hhmm(x.end_time))); }
  if (a >= b) return [17 * 60, 23 * 60];
  return [Math.floor(a / 60) * 60, Math.ceil(b / 60) * 60];
}

const isOpenAt = (hours: Hours | undefined, iso: string, m: number) =>
  rangesOf(hours, dowOf(iso)).some(([s, e]) => m >= toMin(s) && m < toMin(e));

/** Cartão da reserva dentro da grade (posição pela hora). */
function Block({ b, top, height, compact, onOpen }: { b: Booking; top: number; height: number; compact?: boolean; onOpen: () => void }) {
  const k = KIND_STYLE[b.kind];
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{ top, height: Math.max(height - 4, 26) }}
      className={cn(
        "absolute inset-x-1.5 isolate z-[2] overflow-hidden rounded-xl text-left ring-1 ring-inset transition-transform duration-150 active:scale-[0.99]",
        "before:absolute before:inset-y-0 before:left-0 before:z-[1] before:w-1",
        k.block,
        compact ? "px-2 py-1 pl-2.5" : "px-3 py-2 pl-3.5",
      )}
    >
      {/* fundo opaco + cor do tipo: as linhas da grade não aparecem por cima */}
      <span className="absolute inset-0 -z-20 bg-surface" aria-hidden />
      <span className={cn("absolute inset-0 -z-10", k.fill)} aria-hidden />
      {/* triângulo no canto = situação do pagamento (como na agenda que a equipe já usa) */}
      {b.kind !== "aula" && <span className={cn("absolute right-0 top-0 h-0 w-0 border-l-[18px] border-t-[18px] border-l-transparent", PAY_STYLE[b.payment_status].corner)} aria-hidden />}
      <p className={cn("truncate pr-4 font-bold leading-tight", compact ? "text-[12.5px]" : "text-[15px]")}>{b.source === "site" && <Globe className="mr-1 inline h-3.5 w-3.5 -translate-y-px opacity-80" aria-label="Pelo site" />}{bookingName(b)}</p>
      {height >= (compact ? 44 : 50) && (
        <p className={cn("mt-0.5 flex items-center gap-1 truncate text-muted-foreground", compact ? "text-[11.5px]" : "text-[13px]")}>
          {b.kind === "mensalista" && <Repeat className="h-3 w-3 shrink-0" />}
          {hLabel(hhmm(b.start_time))}–{hLabel(hhmm(b.end_time))}
          {!compact && (b.kind === "aula"
            ? <> · Aula{b.notes ? ` · ${b.notes}` : ""}</>
            : <> · {KIND_LABEL[b.kind]} · <span className={cn(b.payment_status === "pendente" && "font-semibold text-destructive")}>{PAY_LABEL[b.payment_status]}</span></>)}
        </p>
      )}
    </button>
  );
}

function DayColumn({ iso, span, hourH, bookings, hours, compact, onNew, onOpen }: {
  iso: string; span: [number, number]; hourH: number; bookings: Booking[]; hours: Hours | undefined; compact?: boolean;
  onNew: (d: BookingDraft) => void; onOpen: (id: string) => void;
}) {
  const [a, b] = span;
  const slots: number[] = [];
  for (let m = a; m < b; m += 60) slots.push(m);
  const busy = (m: number) => bookings.some((x) => toMin(hhmm(x.start_time)) < m + 60 && toMin(hhmm(x.end_time)) > m);
  return (
    <div className="relative" style={{ height: ((b - a) / 60) * hourH }}>
      {slots.map((m) => {
        const open = isOpenAt(hours, iso, m);
        const top = ((m - a) / 60) * hourH;
        if (busy(m)) return <div key={m} className="absolute inset-x-0 border-t border-border/70" style={{ top, height: hourH }} />;
        return open ? (
          <button
            key={m}
            type="button"
            onClick={() => onNew({ date: iso, start: fromMin(m) })}
            className="group absolute inset-x-0 border-t border-border/70 px-1.5 py-1"
            style={{ top, height: hourH }}
            aria-label={`Reservar ${hLabel(fromMin(m))}`}
          >
            <span className={cn(
              "flex h-full w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-transparent font-semibold text-muted-foreground/0 transition-colors",
              "group-hover:border-gold/50 group-hover:bg-gold/[0.06] group-hover:text-gold-soft",
              !compact && "text-muted-foreground/45 max-lg:border-border max-lg:text-muted-foreground/70",
              compact ? "text-[11.5px]" : "text-[13.5px]",
            )}>
              <Plus className="h-3.5 w-3.5" /> {compact ? "" : "Livre"}
            </span>
          </button>
        ) : (
          <div key={m} className="absolute inset-x-0 border-t border-border/70 bg-[repeating-linear-gradient(135deg,transparent_0_7px,hsl(var(--tint)/0.035)_7px_9px)]" style={{ top, height: hourH }} />
        );
      })}
      {bookings.map((x) => {
        const s = toMin(hhmm(x.start_time)), e = toMin(hhmm(x.end_time));
        return <Block key={x.id} b={x} compact={compact} top={((s - a) / 60) * hourH + 2} height={((e - s) / 60) * hourH} onOpen={() => onOpen(x.id)} />;
      })}
    </div>
  );
}

function HourRail({ span, hourH }: { span: [number, number]; hourH: number }) {
  const out: number[] = [];
  for (let m = span[0]; m < span[1]; m += 60) out.push(m);
  return (
    <div className="relative w-12 shrink-0 sm:w-14" style={{ height: ((span[1] - span[0]) / 60) * hourH }}>
      {out.map((m) => (
        <span key={m} className="absolute right-2 -translate-y-1/2 text-[12px] font-semibold tabular text-muted-foreground" style={{ top: ((m - span[0]) / 60) * hourH + (m === span[0] ? 8 : 0) }}>
          {hLabel(fromMin(m))}
        </span>
      ))}
    </div>
  );
}

/** Linha da hora atual (só no dia de hoje). */
function NowLine({ span, hourH }: { span: [number, number]; hourH: number }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const m = now.getHours() * 60 + now.getMinutes();
  if (m < span[0] || m > span[1]) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 z-10" style={{ top: ((m - span[0]) / 60) * hourH }}>
      <div className="relative h-[2px] bg-[hsl(var(--court-orange))]"><span className="absolute -left-1.5 -top-[5px] h-3 w-3 rounded-full bg-[hsl(var(--court-orange))]" /></div>
    </div>
  );
}

export default function ArenaAgenda() {
  const { data: settings } = useArenaSettings();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>(() => (params.get("v") === "semana" ? "semana" : "dia"));
  const today = isoDay(new Date());
  const [day, setDay] = useState(() => { const d = params.get("novo"); return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today; });
  // ?novo=AAAA-MM-DD&hora=HH:MM abre a reserva já preenchida (vem dos horários livres do Início)
  const [draft, setDraft] = useState<BookingDraft | null>(() => {
    const d = params.get("novo");
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d, start: params.get("hora") ?? undefined } : null;
  });
  const [openId, setOpenId] = useState<string | null>(params.get("reserva"));

  useEffect(() => {
    setParams((p) => { const n = new URLSearchParams(p); if (view === "semana") n.set("v", "semana"); else n.delete("v"); return n; }, { replace: true });
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  const from = weekStart(day);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(from, i)), [from]);
  const { data: realBookings = [], isLoading } = useBookings(from, days[6]);
  const { data: classes = [] } = useClasses();
  const navigate = useNavigate();
  const bookings = useMemo(() => [...realBookings, ...days.flatMap((d) => classBlocks(classes, d))], [realBookings, classes, days]);
  const byDay = useMemo(() => {
    const m: Record<string, Booking[]> = {};
    for (const b of bookings) (m[b.date] ||= []).push(b);
    return m;
  }, [bookings]);
  const openBooking = (id: string) => (id.startsWith("aula:") ? navigate(`/arena/escolinha?turma=${id.slice(5)}`) : setOpenId(id));

  const dayBookings = byDay[day] ?? [];
  const shownDays = view === "semana" ? days : [day];
  const span = hourSpan(settings?.hours, shownDays, view === "semana" ? bookings : dayBookings);
  const step = view === "semana" ? 7 : 1;

  const summary = useMemo(() => {
    const list = (view === "semana" ? bookings : dayBookings).filter((b) => b.kind !== "aula");
    const hours = list.reduce((s, b) => s + (toMin(hhmm(b.end_time)) - toMin(hhmm(b.start_time))) / 60, 0);
    const total = list.reduce((s, b) => s + (b.payment_status === "isento" ? 0 : b.price), 0);
    const due = list.reduce((s, b) => s + dueOf(b), 0);
    return { count: list.length, hours, total, due };
  }, [view, bookings, dayBookings]);

  const title = view === "semana"
    ? `${new Date(days[0] + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "short" })} – ${new Date(days[6] + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}`
    : `${WEEKDAYS[dowOf(day)]}, ${new Date(day + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}`;

  return (
    <div className="space-y-4">
      {/* Cabeçalho: data, navegação e visão */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[24px] leading-tight first-letter:uppercase sm:text-[30px]">{title}</h1>
          <p className="mt-0.5 text-[13.5px] text-muted-foreground">
            {isLoading ? "Carregando…" : summary.count === 0 ? "Nenhuma reserva" : `${summary.count} ${summary.count === 1 ? "reserva" : "reservas"} · ${summary.hours.toLocaleString("pt-BR")}h · ${brl(summary.total)}${summary.due > 0 ? ` · ${brl(summary.due)} a receber` : ""}`}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setDay(addDays(day, -step))} aria-label="Anterior"><ChevronLeft /></Button>
          <Button variant="outline" className="h-10 rounded-full px-4" onClick={() => setDay(today)} disabled={view === "dia" ? day === today : days.includes(today)}>Hoje</Button>
          <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setDay(addDays(day, step))} aria-label="Próximo"><ChevronRight /></Button>
        </div>
        <Segmented size="sm" className="hidden lg:flex" value={view} onChange={(v) => setView(v as View)} options={[{ id: "dia", label: "Dia" }, { id: "semana", label: "Semana" }]} />
        <Button className="hidden h-10 lg:inline-flex" onClick={() => setDraft({ date: day })}><CalendarPlus /> Reservar</Button>
      </div>

      {/* Dias da semana (toque para trocar o dia) */}
      {view === "dia" && (
        <div className="grid grid-cols-7 gap-1.5">
          {days.map((d) => {
            const n = byDay[d]?.length ?? 0;
            const on = d === day;
            const closed = rangesOf(settings?.hours, dowOf(d)).length === 0;
            return (
              <button key={d} type="button" onClick={() => setDay(d)}
                className={cn("relative flex flex-col items-center rounded-2xl py-2 ring-1 ring-inset transition-colors",
                  on ? "bg-gold text-ink ring-gold" : "ring-border hover:bg-tint/[0.04]", closed && !on && "opacity-55")}>
                <span className={cn("text-[11px] font-bold uppercase tracking-wider", on ? "text-ink/70" : "text-muted-foreground")}>{WEEKDAYS_SHORT[dowOf(d)]}</span>
                <span className={cn("text-[18px] font-bold tabular leading-tight", d === today && !on && "text-gold-soft")}>{Number(d.slice(8))}</span>
                <span className={cn("mt-0.5 h-1.5 w-1.5 rounded-full", n ? (on ? "bg-ink" : "bg-gold-soft") : "bg-transparent")} />
              </button>
            );
          })}
        </div>
      )}

      {/* Legenda */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-muted-foreground">
        {(["avulso", "mensalista", "evento", "aula"] as BookingKind[]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className={cn("h-2.5 w-2.5 rounded-full", KIND_STYLE[k].dot)} />{KIND_LABEL[k]}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span className="h-0 w-0 border-l-[10px] border-t-[10px] border-l-transparent border-t-destructive" />Não pago</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0 w-0 border-l-[10px] border-t-[10px] border-l-transparent border-t-success" />Pago</span>
      </div>

      {/* Grade */}
      <div className="card overflow-hidden p-0">
        {view === "semana" && (
          <div className="flex border-b border-border">
            <div className="w-14 shrink-0" />
            {days.map((d) => (
              <button key={d} type="button" onClick={() => { setDay(d); setView("dia"); }} className="flex-1 border-l border-border py-2.5 text-center hover:bg-tint/[0.03]">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{WEEKDAYS_SHORT[dowOf(d)]}</span>
                <span className={cn("text-[17px] font-bold tabular", d === today && "text-gold-soft")}>{Number(d.slice(8))}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex pr-1.5 pt-2">
          <HourRail span={span} hourH={view === "semana" ? 56 : 72} />
          {shownDays.map((d) => (
            <div key={d} className={cn("relative min-w-0 flex-1", view === "semana" && "border-l border-border")}>
              {d === today && <NowLine span={span} hourH={view === "semana" ? 56 : 72} />}
              <DayColumn
                iso={d}
                span={span}
                hourH={view === "semana" ? 56 : 72}
                bookings={byDay[d] ?? []}
                hours={settings?.hours}
                compact={view === "semana"}
                onNew={setDraft}
                onOpen={openBooking}
              />
            </div>
          ))}
        </div>
        {view === "dia" && rangesOf(settings?.hours, dowOf(day)).length === 0 && dayBookings.length === 0 && (
          <p className="border-t border-border px-4 py-3 text-center text-[13.5px] text-muted-foreground">A quadra não abre neste dia. Para reservar mesmo assim, use o botão de reservar.</p>
        )}
      </div>

      {/* Celular: botão flutuante de reservar */}
      <button
        type="button"
        onClick={() => setDraft({ date: day })}
        className="glass-gold fixed right-4 z-40 grid h-14 w-14 place-items-center rounded-full active:scale-95 lg:hidden"
        style={{ bottom: "calc(var(--safe-bottom) + 86px)" }}
        aria-label="Nova reserva"
      >
        <Plus className="h-6 w-6" strokeWidth={2.4} />
      </button>

      <BookingForm open={!!draft} onOpenChange={(o) => { if (!o) { setDraft(null); setParams((p) => { const n = new URLSearchParams(p); n.delete("novo"); n.delete("hora"); return n; }, { replace: true }); } }} draft={draft} onSaved={(d) => setDay(d)} />
      <BookingSheet id={openId} onClose={() => { setOpenId(null); setParams((p) => { const n = new URLSearchParams(p); n.delete("reserva"); return n; }, { replace: true }); }} />
    </div>
  );
}
