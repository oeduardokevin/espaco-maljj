import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowRight, CalendarDays, Check, Clock3, Loader2, QrCode, Sparkles, Timer, Umbrella } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { brl } from "@/lib/format";
import { maskPhone, onlyDigits } from "@/lib/masks";
import { cn } from "@/lib/utils";
import { SITE_BASE, SiteShell } from "./SiteShell";
import {
  durLabel, durationsFrom, hShort, hm, myBookings, rememberBooking, siteError, slotsOf, useBook, useBusy, useSiteBooking, useSiteInfo,
  type SiteInfo,
} from "./siteData";

const WD = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WD_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** Data e minuto de agora no horário de Brasília (o cliente pode estar com o relógio em outro fuso). */
function spNow() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date()).reduce<Record<string, string>>((a, x) => ({ ...a, [x.type]: x.value }), {});
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
const dayLabel = (iso: string) => { const d = new Date(iso + "T12:00:00"); return `${WD_LONG[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`; };

function PendingBanner() {
  const [token] = useState(() => myBookings()[0]);
  const { data } = useSiteBooking(token);
  if (!token || !data || (data.state !== "aguardando" && data.state !== "conferindo")) return null;
  return (
    <Link to={`${SITE_BASE}/reserva/${token}`} className="mx-auto mb-5 flex max-w-6xl items-center gap-3 rounded-2xl bg-gold/[0.12] px-4 py-3 text-[14px] ring-1 ring-inset ring-gold/40 sm:mx-6 lg:mx-auto">
      <Timer className="h-5 w-5 shrink-0 text-gold-soft" />
      <span className="flex-1"><b>{data.state === "aguardando" ? "Sua reserva está esperando o Pix." : "Recebemos seu comprovante."}</b> {dayLabel(data.date)}, {data.start.replace(":00", "h")}</span>
      <ArrowRight className="h-4 w-4" />
    </Link>
  );
}

function BookForm({ open, onOpenChange, info, date, start, minutes }: { open: boolean; onOpenChange: (o: boolean) => void; info: SiteInfo; date: string; start: number; minutes: number }) {
  const navigate = useNavigate();
  const book = useBook();
  const [name, setName] = useState(() => { try { return localStorage.getItem("arena:nome") ?? ""; } catch { return ""; } });
  const [phone, setPhone] = useState(() => { try { return localStorage.getItem("arena:whats") ?? ""; } catch { return ""; } });
  const price = (info.price * minutes) / 60;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 3) return toast.error("Digite seu nome.");
    if (onlyDigits(phone).length < 10) return toast.error("Digite seu WhatsApp com DDD.");
    try {
      const token = await book.mutateAsync({ date, start: hm(start), minutes, name: name.trim(), phone: onlyDigits(phone) });
      try { localStorage.setItem("arena:nome", name.trim()); localStorage.setItem("arena:whats", phone); } catch { /* ok */ }
      rememberBooking(token);
      navigate(`${SITE_BASE}/reserva/${token}`);
    } catch (err) { toast.error(siteError(err)); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>Quase lá</DialogTitle>
        <DialogDescription className="-mt-3">Só seu nome e WhatsApp para a Arena saber quem vem jogar.</DialogDescription>
        <div className="flex items-center gap-3 rounded-2xl bg-tint/[0.04] p-4 ring-1 ring-inset ring-border">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold text-ink"><CalendarDays className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold first-letter:uppercase">{dayLabel(date)}</span>
            <span className="block text-[13.5px] text-muted-foreground">{hShort(start)} às {hShort(start + minutes)} · {durLabel(minutes)}</span>
          </span>
          <span className="font-display text-[20px] tabular">{brl(price)}</span>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <label className="block"><span className="mb-1.5 block text-[13.5px] font-semibold">Seu nome</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Nome e sobrenome" /></label>
          <label className="block"><span className="mb-1.5 block text-[13.5px] font-semibold">WhatsApp</span>
            <input className="field tabular" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} inputMode="tel" autoComplete="tel" placeholder="(31) 99999-9999" /></label>
          <Button size="lg" type="submit" className="w-full" disabled={book.isPending}>
            {book.isPending ? <Loader2 className="animate-spin" /> : <QrCode />} Reservar e pagar no Pix
          </Button>
          <p className="text-center text-[12.5px] leading-relaxed text-muted-foreground">
            O horário fica guardado por {info.hold_minutes} minutos enquanto você faz o Pix.
          </p>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function ArenaSite() {
  const { data: info, isLoading, isError, refetch } = useSiteInfo();
  const [now, setNow] = useState(spNow);
  useEffect(() => { const t = setInterval(() => setNow(spNow()), 30_000); return () => clearInterval(t); }, []);
  const today = now.date;
  const last = info ? addDays(today, info.days_ahead) : null;
  const { data: busy = [], isLoading: loadingBusy } = useBusy(info ? today : null, last);
  const days = useMemo(() => (info ? Array.from({ length: info.days_ahead + 1 }, (_, i) => addDays(today, i)) : []), [info, today]);

  const freeCount = useMemo(() => {
    const m: Record<string, number> = {};
    if (info) for (const d of days) m[d] = slotsOf(info, d, busy, d === today ? now.min : null).filter((s) => s.free && !s.past).length;
    return m;
  }, [info, days, busy, today, now.min]);

  const [date, setDate] = useState<string | null>(null);
  const firstOpen = days.find((d) => freeCount[d] > 0) ?? days[0] ?? null;
  const day = date ?? firstOpen;
  const slots = useMemo(() => (info && day ? slotsOf(info, day, busy, day === today ? now.min : null) : []), [info, day, busy, today, now.min]);
  const [start, setStart] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const durations = info && start !== null ? durationsFrom(info, slots, start) : [];
  const dur = minutes && durations.includes(minutes) ? minutes : durations[0] ?? null;
  const [formOpen, setFormOpen] = useState(false);

  // Se o horário escolhido for ocupado por outra pessoa enquanto a página está aberta, solta a escolha.
  useEffect(() => {
    if (start !== null && !slots.some((s) => s.start === start && s.free && !s.past)) { setStart(null); }
  }, [slots, start]);

  const dayStrip = useRef<HTMLDivElement | null>(null);
  const price = info && dur ? (info.price * dur) / 60 : 0;

  if (isError) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-md px-6 py-24 text-center">
          <p className="font-display text-[26px]">Não conseguimos carregar a agenda.</p>
          <p className="mt-2 text-muted-foreground">Confira a internet e tente de novo.</p>
          <Button className="mt-6" onClick={() => refetch()}>Tentar de novo</Button>
        </div>
      </SiteShell>
    );
  }

  return (
    <SiteShell whatsapp={info?.whatsapp} address={info?.address} bottomBar={!!info?.open && start !== null && !!dur}>
      {/* Faixa de abertura */}
      <section className="relative overflow-hidden bg-espresso text-espresso-fg">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[hsl(var(--gold)/0.22)] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 left-[20%] h-72 w-72 rounded-full bg-[hsl(var(--court-orange)/0.18)] blur-3xl" />
        <svg aria-hidden className="pointer-events-none absolute -right-10 top-6 hidden h-48 w-[420px] opacity-90 md:block" viewBox="0 0 420 190" fill="none">
          <path d="M20 150 C 140 40, 260 20, 410 30" stroke="#F3B323" strokeWidth="14" strokeLinecap="round" />
          <path d="M40 178 C 160 80, 280 62, 410 70" stroke="#E9603A" strokeWidth="14" strokeLinecap="round" />
          <path d="M70 190 C 190 120, 300 104, 410 110" stroke="#C69C38" strokeWidth="10" strokeLinecap="round" opacity=".8" />
        </svg>
        <div className="relative mx-auto max-w-6xl px-4 pb-6 pt-6 sm:px-6 sm:pb-12 sm:pt-12">
          <p className="text-[12.5px] font-bold uppercase tracking-[0.16em] text-espresso-muted">
            {info?.court ? `${info.court.surface}${info.court.covered ? " · coberta" : ""} · Justinópolis` : "Arena de areia · Justinópolis"}
          </p>
          <h1 className="mt-2 max-w-[15ch] font-display text-[31px] leading-[1] sm:mt-3 sm:text-[58px]">Reserve sua quadra em um minuto.</h1>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-espresso-muted sm:mt-4 sm:text-[16px]">Escolha o dia e o horário, pague no Pix e pronto: a quadra é sua.</p>
          <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-6">
            <span className="inline-flex h-10 items-center rounded-full bg-gold px-4 text-[15px] font-bold text-ink tabular">{info ? `${brl(info.price).replace(",00", "")} a hora` : "…"}</span>
            {info?.court?.covered && <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/[0.07] px-3.5 text-[14px] font-semibold"><Umbrella className="h-4 w-4" /> Coberta<span className="hidden sm:inline">: chova ou faça sol</span></span>}
            {(info?.court?.sports ?? []).map((s) => <span key={s} className="hidden h-10 items-center rounded-full bg-white/[0.07] px-3.5 text-[14px] font-semibold sm:inline-flex">{s}</span>)}
          </div>
        </div>
      </section>

      <div className="pt-5 sm:pt-6"><PendingBanner /></div>

      {info && !info.open ? (
        <div className="mx-auto max-w-md px-6 py-16 text-center">
          <p className="font-display text-[24px]">Reservas pelo site pausadas</p>
          <p className="mt-2 text-muted-foreground">Fale com a Arena pelo WhatsApp para reservar.</p>
        </div>
      ) : (
        <section className="mx-auto grid max-w-6xl gap-6 px-4 pb-12 sm:px-6 lg:grid-cols-[1fr_340px] lg:pb-16">
          <div className="min-w-0 space-y-7">
            {/* 1. Dia */}
            <div>
              <h2 className="mb-3 flex items-center gap-2 text-[17px] font-bold"><span className="grid h-6 w-6 place-items-center rounded-full bg-gold text-[12.5px] font-extrabold text-ink">1</span> Escolha o dia</h2>
              <div ref={dayStrip} className="no-scrollbar -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
                {isLoading ? Array.from({ length: 7 }, (_, i) => <div key={i} className="skeleton h-[86px] w-[72px] shrink-0 rounded-2xl" />) : days.map((d) => {
                  const dt = new Date(d + "T12:00:00");
                  const closed = !(info?.hours?.[String(dt.getDay())]?.length);
                  const n = freeCount[d] ?? 0;
                  const sel = d === day;
                  return (
                    <button key={d} type="button" disabled={closed || n === 0} onClick={() => { setDate(d); setStart(null); }} aria-pressed={sel}
                      className={cn(
                        "flex h-[86px] w-[72px] shrink-0 snap-start flex-col items-center justify-center rounded-2xl ring-1 ring-inset transition-colors",
                        sel ? "bg-gold text-ink ring-gold shadow-[0_12px_28px_-14px_hsl(var(--gold))]" : "ring-border hover:ring-gold/50",
                        (closed || n === 0) && "opacity-40",
                      )}>
                      <span className={cn("text-[12px] font-bold uppercase tracking-wider", sel ? "text-ink/70" : "text-muted-foreground")}>{d === today ? "Hoje" : WD[dt.getDay()]}</span>
                      <span className="font-display text-[26px] leading-none tabular">{dt.getDate()}</span>
                      <span className={cn("mt-1 text-[11px] font-semibold", sel ? "text-ink/70" : "text-muted-foreground")}>{closed ? "fechado" : n === 0 ? "lotado" : MONTHS[dt.getMonth()]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Horário */}
            <div>
              <h2 className="mb-1 flex items-center gap-2 text-[17px] font-bold"><span className="grid h-6 w-6 place-items-center rounded-full bg-gold text-[12.5px] font-extrabold text-ink">2</span> Escolha o horário</h2>
              <p className="mb-3 text-[14px] text-muted-foreground first-letter:uppercase">{day ? dayLabel(day) : ""}</p>
              {isLoading || loadingBusy ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-16 rounded-2xl" />)}</div>
              ) : slots.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-muted-foreground">A Arena não abre neste dia.</p>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                  {slots.map((s) => {
                    const ok = s.free && !s.past;
                    const sel = s.start === start;
                    const inRange = start !== null && dur !== null && s.start > start && s.start < start + dur;
                    return (
                      <button key={s.start} type="button" disabled={!ok} onClick={() => { setStart(s.start); setMinutes(null); }} aria-pressed={sel}
                        className={cn(
                          "relative flex h-16 flex-col items-center justify-center rounded-2xl ring-1 ring-inset transition-all duration-150",
                          sel ? "bg-gold text-ink ring-gold" : inRange ? "bg-gold/[0.16] ring-gold/50" : ok ? "ring-border hover:-translate-y-0.5 hover:ring-gold/60" : "cursor-not-allowed ring-transparent bg-tint/[0.03]",
                        )}>
                        <span className={cn("font-display text-[19px] leading-none tabular", !ok && "text-muted-foreground/60 line-through decoration-1")}>{hShort(s.start)}</span>
                        <span className={cn("mt-1 text-[11.5px] font-semibold", sel ? "text-ink/70" : ok ? "text-success" : "text-muted-foreground/70")}>{sel ? "escolhido" : inRange ? "incluído" : ok ? "livre" : s.past ? "passou" : "ocupado"}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. Duração */}
            {start !== null && durations.length > 0 && (
              <div className="animate-in fade-in-0 slide-in-from-bottom-2 duration-300">
                <h2 className="mb-3 flex items-center gap-2 text-[17px] font-bold"><span className="grid h-6 w-6 place-items-center rounded-full bg-gold text-[12.5px] font-extrabold text-ink">3</span> Quanto tempo?</h2>
                <div className="flex flex-wrap gap-2">
                  {durations.map((m) => (
                    <button key={m} type="button" onClick={() => setMinutes(m)} aria-pressed={dur === m}
                      className={cn("flex h-14 min-w-[96px] flex-col items-center justify-center rounded-2xl px-4 ring-1 ring-inset", dur === m ? "bg-foreground text-background ring-foreground" : "ring-border hover:ring-gold/60")}>
                      <span className="text-[16px] font-bold">{durLabel(m)}</span>
                      <span className={cn("text-[12px] tabular", dur === m ? "text-background/70" : "text-muted-foreground")}>{brl((info!.price * m) / 60)}</span>
                    </button>
                  ))}
                </div>
                {durations.length === 1 && <p className="mt-2 text-[13px] text-muted-foreground">Depois desse horário a quadra já está ocupada ou fecha.</p>}
              </div>
            )}

            {/* Como funciona */}
            <div className="grid gap-3 pt-4 sm:grid-cols-3">
              {[
                { icon: Clock3, t: "Escolha o horário", d: "Veja na hora o que está livre." },
                { icon: QrCode, t: "Pague no Pix", d: `O horário fica guardado por ${info?.hold_minutes ?? 30} minutos.` },
                { icon: Sparkles, t: "Envie o comprovante", d: "A Arena confere e sua reserva está feita." },
              ].map((x, i) => (
                <div key={x.t} className="card flex items-start gap-3 p-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold-soft"><x.icon className="h-5 w-5" /></span>
                  <span><span className="block text-[12px] font-bold uppercase tracking-wider text-muted-foreground">Passo {i + 1}</span><span className="block font-semibold">{x.t}</span><span className="block text-[13.5px] text-muted-foreground">{x.d}</span></span>
                </div>
              ))}
            </div>
          </div>

          {/* Resumo: lateral no computador */}
          <aside className="hidden lg:block">
            <div className="card sticky top-24 p-5">
              <p className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground">Sua reserva</p>
              {start !== null && dur && day ? (
                <>
                  <p className="mt-3 font-semibold first-letter:uppercase">{dayLabel(day)}</p>
                  <p className="font-display text-[30px] leading-tight tabular">{hShort(start)} – {hShort(start + dur)}</p>
                  <div className="my-4 h-px bg-border" />
                  <div className="flex items-baseline justify-between"><span className="text-muted-foreground">{durLabel(dur)} de quadra</span><span className="font-display text-[26px] tabular">{brl(price)}</span></div>
                  <Button size="lg" className="mt-5 w-full" onClick={() => setFormOpen(true)}>Continuar <ArrowRight /></Button>
                </>
              ) : (
                <p className="mt-3 text-[14.5px] leading-relaxed text-muted-foreground">Escolha um dia e um horário livre para ver o valor.</p>
              )}
              <ul className="mt-5 space-y-2 text-[13.5px] text-muted-foreground">
                <li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-success" /> Pagamento no Pix, sem taxa</li>
                <li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-success" /> Confirmação pelo WhatsApp</li>
              </ul>
            </div>
          </aside>
        </section>
      )}

      {/* Barra fixa no celular */}
      {info?.open && (
        <div className={cn("fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/90 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur-xl transition-transform duration-300 lg:hidden", start !== null && dur ? "translate-y-0" : "translate-y-full")}>
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] text-muted-foreground first-letter:uppercase">{day ? dayLabel(day) : ""}</span>
              <span className="block font-bold tabular">{start !== null && dur ? `${hShort(start)}–${hShort(start + dur)} · ${brl(price)}` : ""}</span>
            </span>
            <Button size="lg" onClick={() => setFormOpen(true)}>Continuar <ArrowRight /></Button>
          </div>
        </div>
      )}

      {info && day && start !== null && dur && <BookForm open={formOpen} onOpenChange={setFormOpen} info={info} date={day} start={start} minutes={dur} />}
    </SiteShell>
  );
}
