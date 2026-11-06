import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertTriangle, CalendarRange, Check, CircleDollarSign, Clock, Gift, Loader2, Minus, PartyPopper, Plus, Search,
  Sparkles, User, UserPlus, X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ClientFields, emptyClient, type ClientDraft } from "./ClientFields";
import { DuplicateHint } from "@/components/clients/DuplicateHint";
import { findDuplicate } from "@/lib/duplicates";
import { useClients, useSettings } from "@/data/queries";
import { addDays, dbError, generateContract, priceFor, saveReservation } from "@/data/actions";
import { brl, formatCpf, formatPhone, timeSlotLabel } from "@/lib/format";
import { cpfValid, onlyDigits } from "@/lib/masks";
import { cn } from "@/lib/utils";

const addDaysISO = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
import type { Client, ReservationRow } from "@/lib/types";
import { MoneyInput } from "@/components/form/MoneyInput";
import { moneyInput, parseMoney } from "@/lib/masks";
import { Avatar, Segmented, ToneIcon } from "@/components/kit";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MAX_DAYS = 14;

function daysCount(r?: ReservationRow | null) {
  if (!r || r.kind !== "diaria" || !r.event_date_end) return 1;
  return Math.round((new Date(r.event_date_end + "T12:00:00").getTime() - new Date(r.event_date + "T12:00:00").getTime()) / 86400000) + 1;
}

function Step({ n, icon, title, hint, children }: { n: number; icon: typeof User; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-espresso text-[12px] font-bold text-gold-bright dark:bg-gold dark:text-ink">{n}</span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[15px] font-bold">{title}</p>
          {hint && <p className="text-[12.5px] text-muted-foreground">{hint}</p>}
        </div>
        <ToneIcon icon={icon} tone="muted" size="sm" className="hidden sm:grid" />
      </div>
      {children}
    </section>
  );
}

export function ReservationForm({
  open, onOpenChange, editing, initialDate, initialClient, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing?: ReservationRow | null;
  initialDate?: string;
  initialClient?: Client | null;
  onSaved?: (id: string) => void;
}) {
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const { data: clients } = useClients();

  const [client, setClient] = useState<Client | null>(null);
  const [newClient, setNewClient] = useState<ClientDraft | null>(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"diaria" | "natal" | "ano_novo">("diaria");
  const [date, setDate] = useState("");
  const [days, setDays] = useState(1);
  const [slot, setSlot] = useState<string | null>(null);
  const [gas, setGas] = useState(false);
  const [flip, setFlip] = useState(false);
  const [custom, setCustom] = useState(false);
  const [total, setTotal] = useState("");
  const [calc, setCalc] = useState<{ base_value: number | null; addons_value: number; total_value: number | null; days: number } | null>(null);
  const [due, setDue] = useState("");
  const [notes, setNotes] = useState("");
  const [busyDays, setBusyDays] = useState<Record<string, boolean> | null>(null);
  const [makeContract, setMakeContract] = useState(true);
  const [saving, setSaving] = useState(false);

  // carregar dados ao abrir
  useEffect(() => {
    if (!open) return;
    if (editing) {
      setClient((clients ?? []).find((c) => c.id === editing.client_id) ?? ({ id: editing.client_id, name: editing.client_name, cpf: editing.client_cpf, phone: editing.client_phone } as Client));
      setNewClient(null);
      setKind(editing.kind); setDate(editing.event_date); setDays(daysCount(editing)); setSlot(editing.time_slot);
      setGas(editing.addon_gas); setFlip(editing.addon_fliperama);
      setCustom(false); setTotal(moneyInput(editing.total_value));
      setDue(editing.remaining_due_date ?? ""); setNotes(editing.notes ?? ""); setMakeContract(false);
    } else {
      setClient(initialClient ?? null); setNewClient(null); setQ(""); setKind("diaria"); setDate(initialDate ?? ""); setDays(1); setSlot(null);
      setGas(false); setFlip(false); setCustom(false); setTotal(""); setDue(""); setNotes(""); setMakeContract(true);
    }
  }, [open, editing, initialDate, initialClient, clients]);

  // Dias ocupados pela reserva (Natal/Ano Novo sempre 2; diária = quantas o cliente quer).
  const span = kind === "diaria" ? days : 2;
  const period = useMemo(() => (date ? Array.from({ length: span }, (_, i) => addDays(date, i)) : []), [date, span]);

  // preço pela regra (servidor) e checagem de cada dia
  useEffect(() => {
    if (!open || !date) { setCalc(null); setBusyDays(null); return; }
    let alive = true;
    priceFor(date, kind, gas, flip, kind === "diaria" ? days : 1).then((p) => alive && setCalc(p)).catch(() => alive && setCalc(null));
    Promise.all(period.map((d) => supabase.rpc("date_is_busy", { p_date: d, p_ignore: editing?.id ?? null })))
      .then((rs) => { if (alive) setBusyDays(Object.fromEntries(period.map((d, i) => [d, rs[i].data === true]))); })
      .catch(() => alive && setBusyDays(null));
    return () => { alive = false; };
  }, [open, date, kind, gas, flip, days, period, editing?.id]);

  const conflicts = period.filter((d) => busyDays?.[d]);
  const checked = !!busyDays && period.every((d) => d in busyDays);

  const results = useMemo(() => {
    const t = norm(q.trim());
    if (t.length < 2) return [];
    const d = onlyDigits(q);
    return (clients ?? []).filter((c) => norm(c.name).includes(t) || (d.length >= 3 && ((c.cpf || "").includes(d) || (c.phone || "").includes(d)))).slice(0, 6);
  }, [q, clients]);

  const dup = useMemo(() => (newClient ? findDuplicate(clients, newClient) : null), [newClient, clients]);

  const finalTotal = custom ? parseMoney(total) : calc?.total_value ?? null;
  const deposit = finalTotal != null && settings ? Math.round(finalTotal * settings.deposit_percent) / 100 : null;

  async function save() {
    if (!settings) return;
    if (!date) return toast.error("Escolha a data.");
    if (kind === "natal" && !date.endsWith("-12-24")) return toast.error("O pacote de Natal começa em 24/12.");
    if (kind === "ano_novo" && !date.endsWith("-12-31")) return toast.error("O pacote de Ano Novo começa em 31/12.");
    if (conflicts.length) return toast.error(`${conflicts.length === 1 ? "Uma data está ocupada" : "Algumas datas estão ocupadas"}: ${conflicts.map((d) => d.slice(8) + "/" + d.slice(5, 7)).join(", ")}.`);
    setSaving(true);
    try {
      let clientId = client?.id;
      if (!clientId && newClient) {
        if (dup) throw new Error(`${dup.client.name} já está cadastrado. Toque em “Usar este cliente”.`);
        if (newClient.name.trim().split(/\s+/).length < 2) throw new Error("Informe o nome completo do cliente.");
        if (newClient.cpf && !cpfValid(newClient.cpf)) throw new Error("CPF inválido.");
        const { data, error } = await supabase.from("clients").insert({
          name: newClient.name.trim(), cpf: onlyDigits(newClient.cpf) || null, phone: onlyDigits(newClient.phone) || null,
          email: newClient.email.trim().toLowerCase() || null, cep: onlyDigits(newClient.cep) || null,
          street: newClient.street || null, number: newClient.number || null, complement: newClient.complement || null,
          district: newClient.district || null, city: newClient.city || null, state: newClient.state.toUpperCase() || null, source: "painel",
        }).select("id").single();
        if (error) throw error;
        clientId = data.id;
      }
      if (!clientId) throw new Error("Escolha ou cadastre o cliente.");

      const id = await saveReservation({
        id: editing?.id,
        client_id: clientId,
        event_date: date,
        days: kind === "diaria" ? days : 1,
        kind,
        time_slot: kind === "diaria" ? slot : null,
        addon_gas: gas,
        addon_fliperama: flip,
        base_value: custom ? (finalTotal != null ? finalTotal - (calc?.addons_value ?? 0) : null) : calc?.base_value ?? null,
        addons_value: calc?.addons_value ?? 0,
        total_value: finalTotal,
        deposit_percent: editing?.deposit_percent ?? settings.deposit_percent,
        remaining_due_date: due || null,
        notes: notes.trim() || null,
      });
      if (makeContract && !editing) await generateContract(id);
      await Promise.all(["calendar", "reservations", "reservation", "clients", "client-res", "reservation-extras", "contracts"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast.success(editing ? "Reserva atualizada." : makeContract ? "Reserva criada e contrato gerado." : "Reserva criada.");
      if (editing?.contract_status === "assinado") {
        const newEnd = kind === "diaria" ? (days > 1 ? addDaysISO(date, days - 1) : null) : addDaysISO(date, 1);
        const changed = date !== editing.event_date || (newEnd ?? null) !== (editing.event_date_end ?? null) || (kind === "diaria" ? slot : null) !== editing.time_slot
          || Number(finalTotal ?? 0) !== Number(editing.total_value ?? 0) || gas !== editing.addon_gas || flip !== editing.addon_fliperama;
        if (changed) toast.warning("O contrato assinado ficou com os dados antigos. Na ficha, aba Contrato, toque em Gerar novo contrato.", { duration: 9000 });
      }
      onSaved?.(id);
      onOpenChange(false);
    } catch (e) {
      toast.error(dbError(e, "Não foi possível salvar a reserva."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-6 sm:max-w-2xl">
        <div className="hero-espresso -mx-6 -mt-6 px-6 pb-5 pt-7 sm:-mx-7 sm:-mt-7 sm:rounded-t-2xl sm:px-7">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gold/20 text-gold-bright"><PartyPopper className="h-5 w-5" /></span>
            <div>
              <DialogTitle className="text-[22px] font-bold text-espresso-fg">{editing ? "Editar reserva" : "Nova reserva"}</DialogTitle>
              <DialogDescription className="text-[13.5px] text-espresso-muted">
                {editing
                  ? editing.contract_status === "assinado"
                    ? "Contrato já assinado: se mudar data ou valor, gere um novo contrato na aba Contrato."
                    : "Se o contrato ainda não foi assinado, ele é atualizado junto."
                  : "Uma ou várias diárias seguidas no mesmo contrato."}
              </DialogDescription>
            </div>
          </div>
        </div>

        {/* 1. Cliente */}
        <Step n={1} icon={User} title="Cliente" hint="Busque pelo nome, CPF ou telefone — cliente que já reservou não é cadastrado de novo.">
          {client ? (
            <div className="flex items-center gap-3 rounded-2xl border border-success/30 bg-success/[0.06] px-4 py-3">
              <Avatar name={client.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{client.name}</p>
                <p className="text-[13px] text-muted-foreground">{formatPhone(client.phone)} · CPF {formatCpf(client.cpf)}</p>
              </div>
              {!editing && (
                <button onClick={() => setClient(null)} className="grid h-9 w-9 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Trocar cliente"><X className="h-4 w-4" /></button>
              )}
            </div>
          ) : newClient ? (
            <div className="space-y-3">
              <DuplicateHint match={dup} action="Usar este cliente" onUse={() => { if (dup) { setClient(dup.client); setNewClient(null); } }} />
              <ClientFields value={newClient} onChange={setNewClient} />
              <button className="text-[14px] font-semibold text-gold-soft" onClick={() => setNewClient(null)}>Buscar cliente já cadastrado</button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
                <input className="field pl-11" placeholder="Buscar por nome, CPF ou telefone" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
              </div>
              {results.map((c) => (
                <button key={c.id} onClick={() => setClient(c)} className="card card-hover flex w-full items-center gap-3 px-3 py-2.5 text-left">
                  <Avatar name={c.name} className="h-9 w-9" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{c.name}</p>
                    <p className="text-[13px] text-muted-foreground">{formatPhone(c.phone)} · CPF {formatCpf(c.cpf)}</p>
                  </div>
                </button>
              ))}
              <button onClick={() => setNewClient({ ...emptyClient, name: /\d/.test(q) ? "" : q })} className="flex items-center gap-2 rounded-full px-1 py-1 text-[14px] font-semibold text-gold-soft">
                <UserPlus className="h-4 w-4" /> Cadastrar novo cliente
              </button>
            </div>
          )}
        </Step>

        {/* 2. Datas */}
        <Step n={2} icon={CalendarRange} title="Datas" hint="Para alugar dias seguidos (ex.: sábado e domingo), aumente a quantidade de diárias.">
          <Segmented
            layoutId="res-kind"
            value={kind}
            onChange={(k) => { setKind(k); if (k !== "diaria") setDays(1); }}
            options={[
              { id: "diaria", label: "Diárias", icon: CalendarRange },
              { id: "natal", label: "Natal", icon: Gift },
              { id: "ano_novo", label: "Ano Novo", icon: Sparkles },
            ]}
          />
          <div className={cn("grid gap-3", kind === "diaria" && "sm:grid-cols-[1fr_auto]")}>
            <label className="block">
              <span className="label mb-2 block">{kind === "diaria" ? "Primeiro dia" : "Início do pacote"}</span>
              <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            {kind === "diaria" && (
              <div>
                <span className="label mb-2 block">Diárias seguidas</span>
                <div className="flex h-12 items-center gap-1 rounded-xl border border-input bg-[hsl(var(--field))] p-1">
                  <button type="button" onClick={() => setDays((d) => Math.max(1, d - 1))} disabled={days <= 1} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-tint/[0.06] disabled:opacity-30" aria-label="Menos uma diária"><Minus className="h-4 w-4" /></button>
                  <span className="tabular w-16 text-center text-[16px] font-bold">{days} {days === 1 ? "dia" : "dias"}</span>
                  <button type="button" onClick={() => setDays((d) => Math.min(MAX_DAYS, d + 1))} disabled={days >= MAX_DAYS} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-tint/[0.06] disabled:opacity-30" aria-label="Mais uma diária"><Plus className="h-4 w-4" /></button>
                </div>
              </div>
            )}
          </div>

          {period.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {period.map((d, i) => {
                const dt = new Date(d + "T12:00:00");
                const busy = busyDays?.[d];
                const weekend = dt.getDay() === 0 || dt.getDay() === 6;
                return (
                  <motion.div
                    key={d}
                    initial={{ opacity: 0, y: 6, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ delay: i * 0.03 }}
                    className={cn(
                      "flex min-w-[78px] flex-col items-center rounded-2xl border px-3 py-2",
                      busy ? "border-destructive/40 bg-destructive/[0.07]" : busyDays ? "border-success/35 bg-success/[0.06]" : "border-border bg-tint/[0.03]",
                    )}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{WD[dt.getDay()]}</span>
                    <span className="tabular text-[18px] font-bold leading-tight">{d.slice(8)}/{d.slice(5, 7)}</span>
                    <span className={cn("mt-0.5 text-[11px] font-semibold", busy ? "text-destructive" : busyDays ? "text-success" : "text-muted-foreground")}>
                      {busy ? "Ocupado" : busyDays ? (weekend ? "Livre · fds" : "Livre") : "…"}
                    </span>
                  </motion.div>
                );
              })}
            </div>
          )}
          {conflicts.length > 0 && (
            <p className="flex items-center gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-[13.5px] font-medium text-destructive">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {conflicts.length === 1 ? "Uma das datas já está ocupada" : "Algumas datas já estão ocupadas"} (reserva ou manutenção). Escolha outro período.
            </p>
          )}
          {checked && !conflicts.length && date && (
            <p className="flex items-center gap-2 text-[13.5px] font-medium text-success"><Check className="h-4 w-4" /> {period.length > 1 ? `As ${period.length} datas estão livres.` : "Data livre."}</p>
          )}
        </Step>

        {/* 3. Horário e adicionais */}
        <Step n={3} icon={Clock} title={kind === "diaria" ? "Horário e adicionais" : "Adicionais"} hint={kind === "diaria" && days > 1 ? "O horário vale para todas as diárias. Adicionais são cobrados por dia." : undefined}>
          {kind === "diaria" && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {(settings?.time_slots ?? []).map((s) => (
                  <button key={s} onClick={() => setSlot(slot === s ? null : s)} className={cn("h-12 rounded-2xl border text-[14px] font-semibold transition-colors", slot === s ? "border-espresso bg-espresso text-espresso-fg dark:border-gold dark:bg-gold dark:text-ink" : "border-border hover:border-gold/45 hover:bg-tint/[0.03]")}>
                    {timeSlotLabel(s)}
                  </button>
                ))}
              </div>
              {!slot && <p className="text-[12.5px] text-muted-foreground">Pode deixar em branco se ainda não foi combinado.</p>}
            </>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="card flex cursor-pointer items-center justify-between px-4 py-3">
              <span className="text-[14px] font-medium">Taxa de gás <span className="block text-[12.5px] text-muted-foreground">+ {brl(settings?.addon_gas)}{kind === "diaria" && days > 1 ? " por dia" : ""}</span></span>
              <Switch checked={gas} onCheckedChange={setGas} />
            </label>
            <label className="card flex cursor-pointer items-center justify-between px-4 py-3">
              <span className="text-[14px] font-medium">Fliperama <span className="block text-[12.5px] text-muted-foreground">+ {brl(settings?.addon_fliperama)}{kind === "diaria" && days > 1 ? " por dia" : ""}</span></span>
              <Switch checked={flip} onCheckedChange={setFlip} />
            </label>
          </div>
        </Step>

        {/* 4. Valor */}
        <Step n={4} icon={CircleDollarSign} title="Valor e contrato">
          <div className="overflow-hidden rounded-2xl border border-gold/35">
            <div className="flex items-end justify-between gap-3 bg-gold/[0.08] px-4 py-3.5">
              <div>
                <p className="text-[12.5px] font-semibold text-muted-foreground">Total{kind === "diaria" && days > 1 ? ` · ${days} diárias` : ""}</p>
                <p className="tabular text-[26px] font-bold leading-tight">{finalTotal == null ? "A definir" : brl(finalTotal)}</p>
              </div>
              {deposit != null && (
                <div className="text-right">
                  <p className="text-[12.5px] font-semibold text-muted-foreground">Sinal ({settings?.deposit_percent}%)</p>
                  <p className="tabular text-[17px] font-bold text-gold-soft">{brl(deposit)}</p>
                </div>
              )}
            </div>
            {calc && !custom && (calc.addons_value ?? 0) > 0 && (
              <p className="border-t border-gold/20 px-4 py-2 text-[12.5px] text-muted-foreground">
                Locação {brl(calc.base_value)} + adicionais {brl(calc.addons_value)}
              </p>
            )}
            <label className="flex items-center justify-between gap-3 border-t border-gold/20 px-4 py-3 text-[14px]">
              <span>Valor combinado diferente da tabela</span>
              <Switch checked={custom} onCheckedChange={(v) => { setCustom(v); if (v && !total && calc?.total_value) setTotal(moneyInput(calc.total_value)); }} />
            </label>
            {custom && <div className="px-4 pb-4"><MoneyInput value={total} onChange={setTotal} /></div>}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label mb-2 block">Prazo do restante</span>
              <input type="date" className="field" value={due} onChange={(e) => setDue(e.target.value)} />
              <span className="mt-1 block text-[12px] text-muted-foreground">Em branco: {settings?.remaining_due_days ?? 7} dias antes do evento.</span>
            </label>
            <label className="block">
              <span className="label mb-2 block">Observações</span>
              <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" />
            </label>
          </div>

          {!editing && (
            <label className="card flex cursor-pointer items-center justify-between px-4 py-3 text-[14px] font-medium">
              <span>Gerar o contrato agora <span className="block text-[12.5px] font-normal text-muted-foreground">Pronto para enviar pelo WhatsApp e assinar no celular.</span></span>
              <Switch checked={makeContract} onCheckedChange={setMakeContract} />
            </label>
          )}
        </Step>

        <div className="sticky bottom-0 -mx-6 -mb-6 border-t border-border bg-[hsl(var(--surface)/0.95)] px-6 py-4 backdrop-blur sm:-mx-7 sm:-mb-7 sm:rounded-b-2xl sm:px-7">
          <Button onClick={save} disabled={saving || conflicts.length > 0} size="lg" className="w-full">
            {saving && <Loader2 className="animate-spin" />} {editing ? "Salvar alterações" : `Criar reserva${finalTotal != null ? ` · ${brl(finalTotal)}` : ""}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
