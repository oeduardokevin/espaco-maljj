import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CircleDollarSign, Clock3, Loader2, Minus, Plus, Store, Volleyball } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { MoneyInput } from "@/components/form/MoneyInput";
import { maskPhone, moneyInput, onlyDigits, parseMoney } from "@/lib/masks";
import { cn } from "@/lib/utils";
import {
  WEEKDAYS, WEEK_ORDER, fromMin, hLabel, toMin, useArenaCourts, useArenaSettings, useSaveArenaCourt, useSaveArenaSettings,
  type ArenaCourt, type Hours, type Range,
} from "../data";

/** Horários de meia em meia hora; "24:00" = meia-noite (fim do dia). */
const TIMES = Array.from({ length: 49 }, (_, i) => fromMin(i * 30));
const SPORTS = ["Vôlei", "Beach Tennis", "Futevôlei", "Peteca", "Altinha"];

function Section({ icon: Icon, title, subtitle, children }: { icon: typeof Clock3; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <header className="mb-5 flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-espresso text-gold"><Icon className="h-5 w-5" /></span>
        <div>
          <h2 className="text-[17px] font-bold leading-tight">{title}</h2>
          {subtitle && <p className="text-[13px] text-muted-foreground">{subtitle}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

function TimeSelect({ value, onChange, label, min, max }: { value: string; onChange: (v: string) => void; label: string; min?: string; max?: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="field h-10 w-[88px] px-2.5 text-center tabular"
    >
      {TIMES.filter((t) => (!min || toMin(t) > toMin(min)) && (!max || toMin(t) < toMin(max))).map((t) => (
        <option key={t} value={t}>{hLabel(t)}</option>
      ))}
    </select>
  );
}

function DayRow({ day, ranges, onChange }: { day: number; ranges: Range[]; onChange: (r: Range[]) => void }) {
  const open = ranges.length > 0;
  const set = (i: number, r: Range) => onChange(ranges.map((x, j) => (j === i ? r : x)));
  const add = () => {
    const last = ranges[ranges.length - 1];
    const start = last ? Math.min(toMin(last[1]) + 60, 23 * 60) : 17 * 60;
    onChange([...ranges, [fromMin(start), fromMin(Math.min(start + 120, 24 * 60))]]);
  };
  return (
    <div className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-start">
      <div className="flex w-full items-center justify-between gap-3 sm:w-44 sm:pt-2">
        <span className="text-[15px] font-semibold">{WEEKDAYS[day]}</span>
        <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
          {open ? "Aberta" : "Fechada"}
          <Switch checked={open} onCheckedChange={(v) => onChange(v ? [["17:00", "23:00"]] : [])} aria-label={`${WEEKDAYS[day]} aberta`} />
        </label>
      </div>
      {open && (
        <div className="flex flex-1 flex-col gap-2">
          {ranges.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <TimeSelect label={`Abre ${WEEKDAYS[day]}`} value={r[0]} max={r[1]} onChange={(v) => set(i, [v, r[1]])} />
              <span className="text-[13px] text-muted-foreground">às</span>
              <TimeSelect label={`Fecha ${WEEKDAYS[day]}`} value={r[1]} min={r[0]} onChange={(v) => set(i, [r[0], v])} />
              {ranges.length > 1 && (
                <button type="button" onClick={() => onChange(ranges.filter((_, j) => j !== i))} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-tint/[0.06] hover:text-foreground" aria-label="Tirar esta faixa">
                  <Minus className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          {ranges.length < 3 && (
            <button type="button" onClick={add} className="inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold text-gold-soft hover:bg-gold/10">
              <Plus className="h-3.5 w-3.5" /> Outra faixa no mesmo dia
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const overlaps = (r: Range[]) => {
  const s = [...r].sort((a, b) => toMin(a[0]) - toMin(b[0]));
  return s.some((x, i) => i > 0 && toMin(x[0]) < toMin(s[i - 1][1]));
};

export default function ArenaSettings() {
  const { data: s, isLoading } = useArenaSettings();
  const { data: courts } = useArenaCourts();
  const saveSettings = useSaveArenaSettings();
  const saveCourt = useSaveArenaCourt();

  const [name, setName] = useState("");
  const [whats, setWhats] = useState("");
  const [prices, setPrices] = useState({ avulso: "", mensalista: "", evento: "" });
  const [hours, setHours] = useState<Hours>({});
  const [court, setCourt] = useState<ArenaCourt | null>(null);

  useEffect(() => {
    if (!s) return;
    setName(s.name);
    setWhats(s.whatsapp ? maskPhone(s.whatsapp.replace(/^55/, "")) : "");
    setPrices({ avulso: moneyInput(s.price_avulso), mensalista: moneyInput(s.price_mensalista), evento: moneyInput(s.price_evento) });
    setHours(s.hours ?? {});
  }, [s]);
  useEffect(() => { if (courts?.[0]) setCourt(courts[0]); }, [courts]);

  const badDays = useMemo(() => WEEK_ORDER.filter((d) => overlaps(hours[String(d)] ?? [])), [hours]);
  const busy = saveSettings.isPending || saveCourt.isPending;

  async function save() {
    if (badDays.length) return toast.error(`Faixas se cruzando em ${badDays.map((d) => WEEKDAYS[d]).join(", ")}.`);
    const pa = parseMoney(prices.avulso), pm = parseMoney(prices.mensalista), pe = parseMoney(prices.evento);
    if (pa == null || pm == null || pe == null) return toast.error("Preencha o valor da hora dos três tipos.");
    const digits = onlyDigits(whats);
    try {
      const clean: Hours = {};
      for (const d of WEEK_ORDER) clean[String(d)] = [...(hours[String(d)] ?? [])].sort((a, b) => toMin(a[0]) - toMin(b[0]));
      await saveSettings.mutateAsync({
        name: name.trim() || "Arena Maljj",
        whatsapp: digits ? `55${digits}` : null,
        price_avulso: pa, price_mensalista: pm, price_evento: pe,
        hours: clean,
      });
      if (court) await saveCourt.mutateAsync({ id: court.id, name: court.name.trim() || "Quadra", surface: court.surface, covered: court.covered, sports: court.sports });
      toast.success("Configurações da Arena salvas.");
    } catch (e) {
      console.error(e);
      toast.error("Não foi possível salvar agora. Tente de novo.");
    }
  }

  if (isLoading || !s) {
    return <div className="space-y-4"><div className="skeleton h-10 w-56" /><div className="skeleton h-64" /><div className="skeleton h-80" /></div>;
  }

  return (
    <div className="space-y-5 pb-24">
      <div>
        <h1 className="hidden font-display text-[34px] leading-none lg:block">Configurações</h1>
        <p className="text-[14.5px] text-muted-foreground lg:mt-2">Horário, preços e quadra. A agenda e o site de reserva usam estes dados.</p>
      </div>

      <Section icon={Clock3} title="Horário de funcionamento" subtitle="Cada dia pode ter mais de uma faixa (ex.: manhã e tarde)">
        <div className="divide-y divide-border">
          {WEEK_ORDER.map((d) => (
            <DayRow key={d} day={d} ranges={hours[String(d)] ?? []} onChange={(r) => setHours((h) => ({ ...h, [String(d)]: r }))} />
          ))}
        </div>
        {badDays.length > 0 && <p className="mt-3 text-[13.5px] font-semibold text-destructive">Ajuste as faixas que se cruzam em {badDays.map((d) => WEEKDAYS[d]).join(", ")}.</p>}
      </Section>

      <Section icon={CircleDollarSign} title="Valor da hora" subtitle="Valor de partida; cada mensalista pode ter um valor combinado">
        <div className="grid gap-4 sm:grid-cols-3">
          {([["avulso", "Avulso"], ["mensalista", "Mensalista"], ["evento", "Evento"]] as const).map(([k, label]) => (
            <label key={k} className="block">
              <span className="mb-1.5 block text-[13.5px] font-semibold">{label}</span>
              <MoneyInput value={prices[k]} onChange={(v) => setPrices((p) => ({ ...p, [k]: v }))} aria-label={`Valor da hora ${label}`} />
            </label>
          ))}
        </div>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section icon={Volleyball} title="Quadra">
          {court ? (
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-[13.5px] font-semibold">Nome</span>
                <input className="field" value={court.name} onChange={(e) => setCourt({ ...court, name: e.target.value })} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1.5 block text-[13.5px] font-semibold">Piso</span>
                  <select className="field" value={court.surface} onChange={(e) => setCourt({ ...court, surface: e.target.value })}>
                    {["Areia", "Grama sintética", "Cimento", "Saibro"].map((o) => <option key={o}>{o}</option>)}
                  </select>
                </label>
                <label className="flex items-end justify-between gap-3 rounded-2xl bg-tint/[0.04] px-3.5 py-2.5 ring-1 ring-inset ring-border">
                  <span className="text-[14px] font-semibold">Coberta</span>
                  <Switch checked={court.covered} onCheckedChange={(v) => setCourt({ ...court, covered: v })} />
                </label>
              </div>
              <div>
                <span className="mb-2 block text-[13.5px] font-semibold">Esportes</span>
                <div className="flex flex-wrap gap-2">
                  {SPORTS.map((sp) => {
                    const on = court.sports.includes(sp);
                    return (
                      <button
                        key={sp}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setCourt({ ...court, sports: on ? court.sports.filter((x) => x !== sp) : [...court.sports, sp] })}
                        className={cn("rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold ring-1 ring-inset transition-colors", on ? "bg-gold text-ink ring-gold" : "bg-transparent text-muted-foreground ring-border hover:text-foreground")}
                      >
                        {sp}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : <div className="skeleton h-40" />}
        </Section>

        <Section icon={Store} title="Arena">
          <div className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-[13.5px] font-semibold">Nome que aparece no site</span>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[13.5px] font-semibold">WhatsApp da Arena</span>
              <input className="field tabular" inputMode="tel" placeholder="(31) 99999-9999" value={whats} onChange={(e) => setWhats(maskPhone(e.target.value))} />
            </label>
          </div>
        </Section>
      </div>

      <div className="fixed bottom-[calc(var(--safe-bottom)+92px)] right-4 z-30 lg:bottom-6 lg:right-8">
        <Button onClick={save} disabled={busy} className="h-12 px-6 shadow-lift">
          {busy ? <Loader2 className="animate-spin" /> : null} Salvar configurações
        </Button>
      </div>
    </div>
  );
}
