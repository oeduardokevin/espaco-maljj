import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Flame, Gamepad2, Gift, Loader2, ShieldCheck,
} from "lucide-react";
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PublicShell } from "@/components/public/PublicShell";
import { Button } from "@/components/ui/button";
import { ClientFields, emptyClient, type ClientDraft } from "@/components/reservations/ClientFields";
import { brl, dateBR, dateLong, timeSlotLabel } from "@/lib/format";
import { cpfValid, onlyDigits } from "@/lib/masks";
import { todayISO } from "@/lib/dates";
import { cn } from "@/lib/utils";

interface Info {
  price_weekday: number; price_weekend: number; addon_gas: number; addon_fliperama: number;
  package_natal: number | null; package_ano_novo: number | null; deposit_percent: number; hold_hours: number;
  capacity: number; time_slots: string[];
}
type Kind = "diaria" | "natal" | "ano_novo";
const STEPS = ["Data", "Horário", "Adicionais", "Seus dados", "Revisão"];
const iso = (d: Date) => format(d, "yyyy-MM-dd");
const EASE = [0.22, 1, 0.36, 1] as const;

function useBookingData(from: string, to: string) {
  return useQuery({
    queryKey: ["public-booking", from, to],
    queryFn: async () => {
      const [info, avail, hol] = await Promise.all([
        supabase.rpc("public_booking_info"),
        supabase.rpc("get_availability", { p_from: from, p_to: to }),
        supabase.from("holidays").select("date, name").gte("date", from).lte("date", to),
      ]);
      if (info.error) throw info.error;
      const state = new Map<string, string>();
      for (const a of (avail.data as { date: string; state: string }[]) ?? []) state.set(a.date, a.state);
      const holidays = new Map<string, string>();
      for (const h of (hol.data as { date: string; name: string }[]) ?? []) holidays.set(h.date, h.name);
      return { info: info.data as Info, state, holidays };
    },
    placeholderData: (p) => p,
  });
}

export default function Reservar() {
  const navigate = useNavigate();
  const today = todayISO();
  const [step, setStep] = useState(0);
  const [cursor, setCursor] = useState(() => startOfMonth(new Date(today + "T12:00:00")));
  const [date, setDate] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("diaria");
  const [slot, setSlot] = useState<string | null>(null);
  const [gas, setGas] = useState(false);
  const [flip, setFlip] = useState(false);
  const [client, setClient] = useState<ClientDraft>(emptyClient);
  const [sending, setSending] = useState(false);

  const gridStart = startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 });
  const gridEnd = endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 });
  const { data, isLoading } = useBookingData(iso(gridStart), iso(gridEnd));
  const info = data?.info;

  const days = useMemo(() => eachDayOfInterval({ start: gridStart, end: gridEnd }), [gridStart.getTime(), gridEnd.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  const dayPrice = (d: string): { kind: Kind; price: number | null } | null => {
    if (!info) return null;
    const md = d.slice(5);
    if (md === "12-24") return { kind: "natal", price: info.package_natal };
    if (md === "12-31") return { kind: "ano_novo", price: info.package_ano_novo };
    if (md === "12-25" || md === "01-01") return null; // segundo dia do pacote
    const dow = new Date(d + "T12:00:00").getDay();
    return { kind: "diaria", price: dow === 0 || dow === 6 || data?.holidays.has(d) ? info.price_weekend : info.price_weekday };
  };

  const base = date ? dayPrice(date)?.price ?? null : null;
  const addons = (gas ? info?.addon_gas ?? 0 : 0) + (flip ? info?.addon_fliperama ?? 0 : 0);
  const total = base != null ? base + addons : null;
  const deposit = total != null && info ? Math.round(total * info.deposit_percent) / 100 : null;

  const canNext = [
    !!date,
    kind !== "diaria" || !!slot,
    true,
    client.name.trim().split(/\s+/).length >= 2 && cpfValid(client.cpf) && onlyDigits(client.phone).length >= 10 && /\S+@\S+\.\S+/.test(client.email),
    true,
  ][step];

  function pick(d: string) {
    const p = dayPrice(d);
    if (!p) return;
    if (p.price == null) return toast("Os pacotes de fim de ano são combinados pelo WhatsApp.", { description: "Toque em “Dúvidas?” no topo." });
    setDate(d); setKind(p.kind); if (p.kind !== "diaria") setSlot(null);
  }

  function next() {
    if (!canNext) {
      if (step === 3) toast.error("Confira nome completo, CPF, WhatsApp e e-mail.");
      return;
    }
    if (step === 0 && kind !== "diaria") return setStep(2); // pacote não escolhe horário
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function back() {
    if (step === 2 && kind !== "diaria") return setStep(0);
    setStep((s) => Math.max(0, s - 1));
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
      if (/ocupad|reservada/i.test(error.message)) { setStep(0); setDate(null); }
      return;
    }
    navigate(`/contrato/${(res as { token: string }).token}`, { replace: true });
  }

  const title = (() => { const s = format(cursor, "MMMM 'de' yyyy", { locale: ptBR }); return s[0].toUpperCase() + s.slice(1); })();
  const minMonth = startOfMonth(new Date(today + "T12:00:00"));

  return (
    <PublicShell>
      <div className="mb-5 mt-2">
        <h1 className="font-display text-[34px] leading-tight tracking-wide sm:text-[40px]">Reserve sua data</h1>
        <p className="mt-1 text-[15px] text-muted-foreground">
          12 horas de evento · até {info?.capacity ?? 100} pessoas · confirmação com {info?.deposit_percent ?? 30}% de sinal no Pix
        </p>
      </div>

      {/* Progresso */}
      <div className="mb-5 flex items-center gap-1.5">
        {STEPS.map((s, i) => (
          <div key={s} className="flex-1">
            <div className={cn("h-1.5 rounded-full transition-all duration-500 ease-liquid", i <= step ? "bg-gold" : "bg-tint/10")} />
            <p className={cn("mt-1.5 hidden text-[11px] font-semibold sm:block", i === step ? "text-gold-soft" : "text-muted-foreground")}>{s}</p>
          </div>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.35, ease: EASE }}>
          {/* 1. Data */}
          {step === 0 && (
            <section className="glass rounded-[26px] p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <button disabled={cursor <= minMonth} onClick={() => setCursor(addMonths(cursor, -1))} className="grid h-10 w-10 place-items-center rounded-full hover:bg-tint/[0.06] disabled:opacity-30" aria-label="Mês anterior">
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <p className="text-lg font-bold tracking-tight">{title}</p>
                <button onClick={() => setCursor(addMonths(cursor, 1))} className="grid h-10 w-10 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Próximo mês">
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {["D", "S", "T", "Q", "Q", "S", "S"].map((w, i) => <span key={i} className={cn("pb-1 text-[12px] font-bold", i === 0 || i === 6 ? "text-gold-soft" : "text-muted-foreground")}>{w}</span>)}
                {days.map((d) => {
                  const k = iso(d);
                  const inMonth = isSameMonth(d, cursor);
                  const past = k <= today;
                  const st = data?.state.get(k);
                  const p = dayPrice(k);
                  const busy = st && st !== "livre";
                  const disabled = !inMonth || past || busy || !p;
                  const sel = date === k || (date && kind !== "diaria" && k === iso(new Date(new Date(date + "T12:00:00").getTime() + 86400000)));
                  const pkg = p && p.kind !== "diaria";
                  return (
                    <button
                      key={k}
                      disabled={!!disabled}
                      onClick={() => pick(k)}
                      className={cn(
                        "relative flex aspect-square flex-col items-center justify-center rounded-2xl text-[15px] font-semibold tabular transition-all",
                        !inMonth && "invisible",
                        sel ? "glass-gold scale-[1.04]" : !disabled && "hover:bg-gold/10",
                        disabled && inMonth && "text-muted-foreground/45",
                        busy && inMonth && !past && "line-through decoration-1",
                      )}
                      title={busy ? "Data indisponível" : data?.holidays.get(k) || undefined}
                    >
                      {format(d, "d")}
                      {!disabled && p && (
                        <span className={cn("text-[9px] font-semibold leading-none sm:text-[10px]", sel ? "text-ink/75" : pkg ? "text-gold-soft" : "text-muted-foreground")}>
                          {pkg ? "pacote" : p.price != null ? (p.price >= 1000 ? `${(p.price / 1000).toLocaleString("pt-BR")}mil` : p.price) : ""}
                        </span>
                      )}
                      {data?.holidays.has(k) && !disabled && !sel && <i className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-gold" />}
                    </button>
                  );
                })}
              </div>
              {isLoading && <p className="mt-3 text-center text-sm text-muted-foreground">Carregando datas…</p>}
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-muted-foreground">
                <span>Seg a sex: <b className="text-foreground">{brl(info?.price_weekday)}</b></span>
                <span>Sáb, dom e feriado: <b className="text-foreground">{brl(info?.price_weekend)}</b></span>
                <span className="flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-gold" /> feriado</span>
                <span className="line-through">riscado</span><span>= indisponível</span>
              </div>
            </section>
          )}

          {/* 2. Horário */}
          {step === 1 && (
            <section className="space-y-3">
              <p className="flex items-center gap-2 text-[15px] text-muted-foreground"><Clock className="h-4 w-4 text-gold-soft" /> 12 horas de evento. Escolha a faixa:</p>
              {(info?.time_slots ?? []).map((s) => (
                <button key={s} onClick={() => setSlot(s)} className={cn("flex w-full items-center justify-between rounded-[22px] p-5 text-left transition-all", slot === s ? "glass-gold" : "glass hover:-translate-y-0.5")}>
                  <span className="text-xl font-bold tracking-tight">{timeSlotLabel(s)}</span>
                  <span className={cn("grid h-7 w-7 place-items-center rounded-full border-2", slot === s ? "border-ink bg-ink text-gold" : "border-border")}>{slot === s && <Check className="h-4 w-4" />}</span>
                </button>
              ))}
            </section>
          )}

          {/* 3. Adicionais */}
          {step === 2 && (
            <section className="space-y-3">
              {kind !== "diaria" && (
                <div className="glass flex items-center gap-3 rounded-[22px] p-4">
                  <Gift className="h-5 w-5 text-gold-soft" />
                  <p className="text-[15px]"><b>{kind === "natal" ? "Pacote de Natal" : "Pacote de Ano Novo"}</b> — duas datas numa reserva só.</p>
                </div>
              )}
              {[
                { on: gas, set: setGas, icon: Flame, title: "Taxa de gás", text: "Para usar o fogão industrial de 4 bocas.", price: info?.addon_gas },
                { on: flip, set: setFlip, icon: Gamepad2, title: "Fliperama", text: "Diversão extra para a criançada e os adultos.", price: info?.addon_fliperama },
              ].map((a) => (
                <button key={a.title} onClick={() => a.set(!a.on)} className={cn("flex w-full items-center gap-4 rounded-[22px] p-5 text-left transition-all", a.on ? "glass pill-active" : "glass")}>
                  <div className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", a.on ? "bg-gold text-ink" : "bg-gold/12 text-gold-soft")}><a.icon className="h-5 w-5" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{a.title} <span className="font-semibold text-gold-soft">+ {brl(a.price)}</span></p>
                    <p className="text-[13px] text-muted-foreground">{a.text}</p>
                  </div>
                  <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full border-2", a.on ? "border-gold bg-gold text-ink" : "border-border")}>{a.on && <Check className="h-4 w-4" />}</span>
                </button>
              ))}
              <p className="px-1 text-[13px] text-muted-foreground">Opcionais. Dá para pular.</p>
            </section>
          )}

          {/* 4. Dados */}
          {step === 3 && (
            <section className="glass rounded-[26px] p-5">
              <p className="mb-4 text-[15px] text-muted-foreground">Esses dados vão para o contrato. O endereço se preenche pelo CEP.</p>
              <ClientFields value={client} onChange={setClient} />
            </section>
          )}

          {/* 5. Revisão */}
          {step === 4 && date && (
            <section className="space-y-3">
              <div className="glass rounded-[26px] p-5">
                <p className="label mb-3">Sua reserva</p>
                <p className="flex items-center gap-2 text-lg font-bold"><CalendarDays className="h-5 w-5 text-gold-soft" />{dateLong(date)}</p>
                <p className="mt-1 text-[15px] text-muted-foreground">
                  {kind === "diaria" ? timeSlotLabel(slot) : kind === "natal" ? "Pacote de Natal (24 e 25/12)" : "Pacote de Ano Novo (31/12 e 01/01)"}
                </p>
                <div className="hairline my-4" />
                <div className="space-y-1.5 text-[15px]">
                  <div className="flex justify-between"><span>Locação</span><span className="tabular">{brl(base)}</span></div>
                  {gas && <div className="flex justify-between"><span>Taxa de gás</span><span className="tabular">{brl(info?.addon_gas)}</span></div>}
                  {flip && <div className="flex justify-between"><span>Fliperama</span><span className="tabular">{brl(info?.addon_fliperama)}</span></div>}
                  <div className="flex justify-between pt-1 text-lg font-bold"><span>Total</span><span className="tabular">{brl(total)}</span></div>
                  <div className="flex justify-between font-semibold text-gold-soft"><span>Sinal para confirmar ({info?.deposit_percent}%)</span><span className="tabular">{brl(deposit)}</span></div>
                </div>
              </div>
              <div className="glass rounded-[26px] p-5 text-[15px]">
                <p className="label mb-2">Locatário(a)</p>
                <p className="font-semibold">{client.name}</p>
                <p className="text-muted-foreground">CPF {client.cpf} · {client.phone}</p>
                <p className="text-muted-foreground">{client.email}</p>
              </div>
              <div className="flex items-start gap-3 rounded-2xl px-2 text-[13px] text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold-soft" />
                <p>
                  A data fica reservada para você por {info?.hold_hours ?? 24} horas. No próximo passo você lê o contrato, assina com sua rubrica e paga o sinal pelo Pix.
                  Sem o sinal no prazo, a data volta a ficar livre. O sinal não é devolvido em caso de cancelamento.
                </p>
              </div>
            </section>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Barra inferior */}
      <div className="fixed inset-x-0 z-40 px-4" style={{ bottom: "calc(var(--safe-bottom) + 12px)" }}>
        <div className="glass-strong mx-auto flex max-w-2xl items-center gap-3 rounded-full p-2 pl-5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold text-muted-foreground">{date ? dateBR(date, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "") : "Escolha uma data"}</p>
            <p className="tabular truncate text-[17px] font-bold">{total != null ? brl(total) : "—"}</p>
          </div>
          {step > 0 && (
            <button onClick={back} className="grid h-12 w-12 shrink-0 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Voltar"><ArrowLeft className="h-5 w-5" /></button>
          )}
          {step < STEPS.length - 1 ? (
            <Button onClick={next} disabled={!canNext} className="h-12 shrink-0 px-6">Continuar <ArrowRight /></Button>
          ) : (
            <Button onClick={submit} disabled={sending} className="h-12 shrink-0 px-6">
              {sending ? <Loader2 className="animate-spin" /> : <Check />} Ir para o contrato
            </Button>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
