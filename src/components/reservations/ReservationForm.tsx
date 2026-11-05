import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Loader2, Search, UserPlus, X } from "lucide-react";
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
import type { Client, ReservationRow } from "@/lib/types";
import { MoneyInput } from "@/components/form/MoneyInput";
import { moneyInput, parseMoney } from "@/lib/masks";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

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
  const [slot, setSlot] = useState<string | null>(null);
  const [gas, setGas] = useState(false);
  const [flip, setFlip] = useState(false);
  const [custom, setCustom] = useState(false);
  const [total, setTotal] = useState("");
  const [calc, setCalc] = useState<{ base_value: number | null; addons_value: number; total_value: number | null } | null>(null);
  const [due, setDue] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<boolean | null>(null);
  const [makeContract, setMakeContract] = useState(true);
  const [saving, setSaving] = useState(false);

  // carregar dados ao abrir
  useEffect(() => {
    if (!open) return;
    if (editing) {
      setClient((clients ?? []).find((c) => c.id === editing.client_id) ?? ({ id: editing.client_id, name: editing.client_name, cpf: editing.client_cpf, phone: editing.client_phone } as Client));
      setNewClient(null);
      setKind(editing.kind); setDate(editing.event_date); setSlot(editing.time_slot);
      setGas(editing.addon_gas); setFlip(editing.addon_fliperama);
      setCustom(false); setTotal(moneyInput(editing.total_value));
      setDue(editing.remaining_due_date ?? ""); setNotes(editing.notes ?? ""); setMakeContract(false);
    } else {
      setClient(initialClient ?? null); setNewClient(null); setQ(""); setKind("diaria"); setDate(initialDate ?? ""); setSlot(null);
      setGas(false); setFlip(false); setCustom(false); setTotal(""); setDue(""); setNotes(""); setMakeContract(true);
    }
  }, [open, editing, initialDate, initialClient, clients]);

  // preço pela regra (servidor) e checagem de data
  useEffect(() => {
    if (!open || !date) { setCalc(null); setBusy(null); return; }
    let alive = true;
    priceFor(date, kind, gas, flip).then((p) => alive && setCalc(p)).catch(() => alive && setCalc(null));
    const days = kind === "diaria" ? [date] : [date, addDays(date, 1)];
    Promise.all(days.map((d) => supabase.rpc("date_is_busy", { p_date: d, p_ignore: editing?.id ?? null })))
      .then((rs) => alive && setBusy(rs.some((r) => r.data === true)))
      .catch(() => alive && setBusy(null));
    return () => { alive = false; };
  }, [open, date, kind, gas, flip, editing?.id]);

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
    if (busy) return toast.error("Essa data já está ocupada.");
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
      await Promise.all(["calendar", "reservations", "clients", "client-res", "reservation-extras", "contracts"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast.success(editing ? "Reserva atualizada." : makeContract ? "Reserva criada e contrato gerado." : "Reserva criada.");
      onSaved?.(id);
      onOpenChange(false);
    } catch (e) {
      toast.error(dbError(e, "Não foi possível salvar a reserva."));
    } finally {
      setSaving(false);
    }
  }

  const seg = (active: boolean) =>
    cn("h-11 flex-1 rounded-full text-[14px] font-semibold transition-colors", active ? "pill-active text-gold-soft" : "text-foreground/70 hover:bg-tint/[0.05]");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogTitle>{editing ? "Editar reserva" : "Nova reserva"}</DialogTitle>
        <DialogDescription className="-mt-3">
          {editing ? "Se o contrato ainda não foi assinado, ele é atualizado junto." : "Valor calculado pela tabela; dá para ajustar."}
        </DialogDescription>

        {/* Cliente */}
        <section className="space-y-3">
          <p className="label">Cliente</p>
          {client ? (
            <div className="surface flex items-center gap-3 rounded-2xl px-4 py-3">
              <Check className="h-4 w-4 text-success" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{client.name}</p>
                <p className="text-[13px] text-muted-foreground">{formatPhone(client.phone)} · CPF {formatCpf(client.cpf)}</p>
              </div>
              {!editing && (
                <button onClick={() => setClient(null)} className="grid h-8 w-8 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Trocar cliente"><X className="h-4 w-4" /></button>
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
                <button key={c.id} onClick={() => setClient(c)} className="surface flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left hover:border-gold/40">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{c.name}</p>
                    <p className="text-[13px] text-muted-foreground">{formatPhone(c.phone)} · CPF {formatCpf(c.cpf)}</p>
                  </div>
                </button>
              ))}
              <button onClick={() => setNewClient({ ...emptyClient, name: /\d/.test(q) ? "" : q })} className="flex items-center gap-2 px-1 py-1 text-[14px] font-semibold text-gold-soft">
                <UserPlus className="h-4 w-4" /> Cadastrar novo cliente
              </button>
            </div>
          )}
        </section>

        {/* Data e tipo */}
        <section className="space-y-3">
          <p className="label">Data</p>
          <div className="glass flex rounded-full p-1">
            <button className={seg(kind === "diaria")} onClick={() => setKind("diaria")}>Diária</button>
            <button className={seg(kind === "natal")} onClick={() => setKind("natal")}>Natal</button>
            <button className={seg(kind === "ano_novo")} onClick={() => setKind("ano_novo")}>Ano Novo</button>
          </div>
          <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
          {busy === true && (
            <p className="flex items-center gap-2 text-[14px] font-medium text-destructive"><AlertTriangle className="h-4 w-4" /> Data ocupada (reserva ou manutenção).</p>
          )}
          {busy === false && date && <p className="flex items-center gap-2 text-[14px] font-medium text-success"><Check className="h-4 w-4" /> Data livre.</p>}
          {kind !== "diaria" && date && <p className="text-[13px] text-muted-foreground">Ocupa também {addDays(date, 1).split("-").reverse().join("/")}.</p>}
        </section>

        {kind === "diaria" && (
          <section className="space-y-3">
            <p className="label">Horário (12 horas)</p>
            <div className="grid grid-cols-3 gap-2">
              {(settings?.time_slots ?? []).map((s) => (
                <button key={s} onClick={() => setSlot(s)} className={cn("h-12 rounded-2xl border text-[14px] font-semibold", slot === s ? "pill-active text-gold-soft" : "border-border hover:bg-tint/[0.04]")}>
                  {timeSlotLabel(s)}
                </button>
              ))}
            </div>
            {!slot && <p className="text-[13px] text-muted-foreground">Pode deixar em branco se ainda não foi combinado.</p>}
          </section>
        )}

        <section className="space-y-2">
          <p className="label">Adicionais</p>
          <label className="surface flex items-center justify-between rounded-2xl px-4 py-3">
            <span className="font-medium">Taxa de gás <span className="text-muted-foreground">+ {brl(settings?.addon_gas)}</span></span>
            <Switch checked={gas} onCheckedChange={setGas} />
          </label>
          <label className="surface flex items-center justify-between rounded-2xl px-4 py-3">
            <span className="font-medium">Fliperama <span className="text-muted-foreground">+ {brl(settings?.addon_fliperama)}</span></span>
            <Switch checked={flip} onCheckedChange={setFlip} />
          </label>
        </section>

        <section className="glass space-y-3 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Total</span>
            <span className="tabular text-xl font-bold">{finalTotal == null ? "A definir" : brl(finalTotal)}</span>
          </div>
          {deposit != null && <p className="text-[13px] text-muted-foreground">Sinal ({settings?.deposit_percent}%): {brl(deposit)}</p>}
          <label className="flex items-center justify-between text-[14px]">
            <span>Valor combinado diferente da tabela</span>
            <Switch checked={custom} onCheckedChange={(v) => { setCustom(v); if (v && !total && calc?.total_value) setTotal(moneyInput(calc.total_value)); }} />
          </label>
          {custom && (
            <MoneyInput value={total} onChange={setTotal} />
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label mb-2 block">Prazo do restante</span>
            <input type="date" className="field" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label className="block">
            <span className="label mb-2 block">Observações</span>
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" />
          </label>
        </section>

        {!editing && (
          <label className="flex items-center justify-between rounded-2xl px-1 text-[14px] font-medium">
            Gerar o contrato agora
            <Switch checked={makeContract} onCheckedChange={setMakeContract} />
          </label>
        )}

        <Button onClick={save} disabled={saving || busy === true} size="lg" className="w-full">
          {saving && <Loader2 className="animate-spin" />} {editing ? "Salvar alterações" : "Criar reserva"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
