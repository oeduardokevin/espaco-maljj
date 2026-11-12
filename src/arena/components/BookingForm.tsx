import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Repeat } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/kit";
import { MoneyInput } from "@/components/form/MoneyInput";
import { brl } from "@/lib/format";
import { moneyInput, parseMoney } from "@/lib/masks";
import { cn } from "@/lib/utils";
import { WEEKDAYS, fromMin, hLabel, rangesOf, toMin, useArenaCourts, useArenaSettings } from "../data";
import {
  dowOf, friendlyError, useCreateBooking, useCreateSeries, METHOD_LABEL,
  type ArenaClient, type PayMethod, type PayStatus,
} from "../agendaData";
import { ClientPicker } from "./ClientPicker";

type Kind = "avulso" | "mensalista" | "evento";
const DURATIONS = [60, 90, 120, 180];
const MONTHS = [1, 2, 3, 6, 12];
const STARTS = Array.from({ length: 48 }, (_, i) => fromMin(i * 30));

export interface BookingDraft { date?: string; start?: string; client?: ArenaClient | null; kind?: Kind }

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div>
      <span className="mb-1.5 block text-[13.5px] font-semibold">{label}</span>
      {children}
      {hint && <p className="mt-1.5 text-[12.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Chips<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={cn("h-10 min-w-[64px] rounded-full px-4 text-[14px] font-semibold ring-1 ring-inset transition-colors", value === o.v ? "bg-gold text-ink ring-gold" : "ring-border hover:bg-tint/[0.05]")}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

export function BookingForm({ open, onOpenChange, draft, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; draft: BookingDraft | null; onSaved?: (date: string) => void }) {
  const { data: settings } = useArenaSettings();
  const { data: courts } = useArenaCourts();
  const createBooking = useCreateBooking();
  const createSeries = useCreateSeries();

  const [kind, setKind] = useState<Kind>("avulso");
  const [client, setClient] = useState<ArenaClient | null>(null);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [start, setStart] = useState("19:00");
  const [minutes, setMinutes] = useState(60);
  const [months, setMonths] = useState(3);
  const [priceHour, setPriceHour] = useState("");
  const [price, setPrice] = useState("");
  const [priceTouched, setPriceTouched] = useState(false);
  const [pay, setPay] = useState<PayStatus>("pendente");
  const [method, setMethod] = useState<PayMethod>("pix");
  const [notes, setNotes] = useState("");

  // Abre limpo a cada nova reserva, já com dia/horário tocados na agenda.
  useEffect(() => {
    if (!open) return;
    setKind(draft?.kind ?? "avulso");
    setClient(draft?.client ?? null);
    setTitle(""); setNotes(""); setPay("pendente"); setMethod("pix"); setMonths(3); setPriceTouched(false);
    setDate(draft?.date ?? new Date().toLocaleDateString("en-CA"));
    setStart(draft?.start ?? "19:00");
    setMinutes(settings?.min_minutes && settings.min_minutes > 60 ? settings.min_minutes : 60);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const end = fromMin(Math.min(toMin(start) + minutes, 24 * 60));
  const hours = minutes / 60;
  const baseHour = kind === "mensalista" ? settings?.price_mensalista : kind === "evento" ? settings?.price_evento : settings?.price_avulso;

  // Valor sugerido acompanha tipo e duração até a pessoa mexer no valor.
  useEffect(() => {
    if (baseHour == null) return;
    setPriceHour(moneyInput(kind === "mensalista" ? settings?.price_mensalista ?? baseHour : baseHour));
    if (!priceTouched) setPrice(moneyInput(baseHour * hours));
  }, [kind, minutes, baseHour]); // eslint-disable-line react-hooks/exhaustive-deps

  const dow = date ? dowOf(date) : 0;
  const outside = useMemo(() => {
    if (!settings || !date) return false;
    const r = rangesOf(settings.hours, dow);
    return !r.some(([a, b]) => toMin(start) >= toMin(a) && toMin(end) <= toMin(b));
  }, [settings, date, start, end, dow]);

  const seriesInfo = useMemo(() => {
    if (kind !== "mensalista" || !date) return null;
    const first = new Date(date + "T12:00:00");
    const last = new Date(first); last.setMonth(last.getMonth() + months); last.setDate(last.getDate() - 1);
    let n = 0; for (const d = new Date(first); d <= last; d.setDate(d.getDate() + 7)) n++;
    const ph = parseMoney(priceHour) ?? 0;
    return { last: last.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }), games: n, perGame: ph * hours };
  }, [kind, date, months, priceHour, hours]);

  const busy = createBooking.isPending || createSeries.isPending;

  async function submit() {
    const court = courts?.[0];
    if (!court) return toast.error("Cadastre a quadra em Configurações.");
    if (!date) return toast.error("Escolha a data.");
    if (kind !== "evento" && !client) return toast.error("Escolha ou cadastre o cliente.");
    if (kind === "evento" && !client && !title.trim()) return toast.error("Dê um nome ao evento ou escolha o cliente.");
    try {
      if (kind === "mensalista") {
        const ph = parseMoney(priceHour);
        if (ph == null) return toast.error("Informe o valor da hora combinado.");
        const r = await createSeries.mutateAsync({ client: client!.id, court: court.id, first: date, start, end, months, priceHour: ph, notes: notes || null });
        if (r.skipped.length) toast.warning(`Mensalista criado com ${r.created} jogos. Ficaram de fora (horário ocupado): ${r.skipped.join(", ")}.`, { duration: 9000 });
        else toast.success(`Mensalista criado: ${r.created} jogos na agenda.`);
      } else {
        const p = parseMoney(price);
        if (p == null) return toast.error("Informe o valor.");
        await createBooking.mutateAsync({
          court_id: court.id, client_id: client?.id ?? null, date, start_time: start, end_time: end,
          kind, title: kind === "evento" ? title.trim() || null : null, price: p,
          payment_status: p === 0 ? "isento" : pay, payment_method: pay === "pago" ? method : null, notes: notes || null,
        });
        toast.success("Reserva feita.");
      }
      onSaved?.(date);
      onOpenChange(false);
    } catch (e) {
      toast.error(friendlyError(e));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogTitle>Nova reserva</DialogTitle>
        <DialogDescription className="-mt-3">{date ? `${WEEKDAYS[dow]}, ${new Date(date + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}` : "Escolha o dia e o horário"}</DialogDescription>

        <div className="space-y-5">
          <Segmented
            value={kind}
            onChange={(v) => setKind(v as Kind)}
            options={[{ id: "avulso", label: "Avulso" }, { id: "mensalista", label: "Mensalista", icon: Repeat }, { id: "evento", label: "Evento" }]}
          />

          {kind === "evento" && (
            <Field label="Nome do evento">
              <input className="field" placeholder="Ex.: Aniversário, torneio, confraternização" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
          )}

          <Field label={kind === "evento" ? "Responsável" : "Cliente"}>
            <ClientPicker value={client} onChange={setClient} optional={kind === "evento"} />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={kind === "mensalista" ? "Primeiro jogo" : "Data"}>
              <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Começa às">
              <select className="field tabular" value={start} onChange={(e) => setStart(e.target.value)}>
                {STARTS.map((t) => <option key={t} value={t}>{hLabel(t)}</option>)}
              </select>
            </Field>
          </div>

          <Field label="Duração" hint={<>Termina às <b className="text-foreground">{hLabel(end)}</b></>}>
            <Chips<number> label="Duração" value={minutes} onChange={setMinutes} options={DURATIONS.map((m) => ({ v: m, l: m % 60 ? `${Math.floor(m / 60)}h${m % 60}` : `${m / 60}h` }))} />
          </Field>

          {outside && (
            <p className="flex items-start gap-2 rounded-2xl bg-warning/10 p-3 text-[13.5px] text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Fora do horário de funcionamento de {WEEKDAYS[dow].toLowerCase()}. Dá para salvar mesmo assim.
            </p>
          )}

          {kind === "mensalista" ? (
            <>
              <Field label="Por quanto tempo">
                <Chips<number> label="Meses" value={months} onChange={setMonths} options={MONTHS.map((m) => ({ v: m, l: m === 1 ? "1 mês" : `${m} meses` }))} />
              </Field>
              <Field label="Valor da hora combinado" hint={`Valor padrão do mensalista: ${brl(settings?.price_mensalista ?? 0)}`}>
                <MoneyInput value={priceHour} onChange={setPriceHour} />
              </Field>
              {seriesInfo && (
                <div className="rounded-2xl bg-[hsl(var(--court-orange)/0.10)] p-4 text-[14px] ring-1 ring-inset ring-[hsl(var(--court-orange)/0.3)]">
                  <p className="font-semibold">Toda {WEEKDAYS[dow].toLowerCase()}, {hLabel(start)} às {hLabel(end)}</p>
                  <p className="mt-0.5 text-muted-foreground">Até {seriesInfo.last} · {seriesInfo.games} jogos · {brl(seriesInfo.perGame)} por jogo</p>
                </div>
              )}
            </>
          ) : (
            <>
              <Field label="Valor" hint={baseHour != null ? `${brl(baseHour)} a hora (${kind})` : undefined}>
                <MoneyInput value={price} onChange={(v) => { setPrice(v); setPriceTouched(true); }} />
              </Field>
              <Field label="Pagamento">
                <Chips<PayStatus> label="Pagamento" value={pay} onChange={setPay} options={[{ v: "pendente", l: "Ainda não pagou" }, { v: "pago", l: "Já pagou" }, { v: "isento", l: "Isento" }]} />
                {pay === "pago" && (
                  <div className="mt-2.5">
                    <Chips<PayMethod> label="Forma" value={method} onChange={setMethod} options={(Object.keys(METHOD_LABEL) as PayMethod[]).map((m) => ({ v: m, l: METHOD_LABEL[m] }))} />
                  </div>
                )}
              </Field>
            </>
          )}

          <Field label="Observação">
            <input className="field" placeholder="Opcional" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          <Button size="lg" className="w-full" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} {kind === "mensalista" ? "Criar mensalista" : "Reservar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
