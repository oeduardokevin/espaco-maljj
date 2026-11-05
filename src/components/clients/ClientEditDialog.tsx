import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Info, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClientFields, emptyClient, type ClientDraft } from "@/components/reservations/ClientFields";
import { LEAD_LABEL } from "@/lib/format";
import { cpfValid, maskCep, maskCpf, maskPhone, onlyDigits } from "@/lib/masks";
import type { Client, LeadSource } from "@/lib/types";
import { useClients } from "@/data/queries";
import { findDuplicate } from "@/lib/duplicates";
import { DuplicateHint } from "./DuplicateHint";

const NONE = "nenhuma";

function toDraft(c: Client): ClientDraft {
  return {
    name: c.name ?? "",
    cpf: c.cpf ? maskCpf(c.cpf) : "",
    phone: c.phone ? maskPhone(c.phone) : "",
    email: c.email ?? "",
    cep: c.cep ? maskCep(c.cep) : "",
    street: c.street ?? "",
    number: c.number ?? "",
    complement: c.complement ?? "",
    district: c.district ?? "",
    city: c.city ?? "",
    state: c.state ?? "",
  };
}

const orNull = (s: string) => (s.trim() ? s.trim() : null);

/** Cadastro e edição de cliente (dados pessoais, endereço pelo CEP, origem e observações). */
export function ClientEditDialog({
  open, onOpenChange, client, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Cliente a editar; sem ele, cadastra um novo. */
  client?: Client | null;
  onSaved?: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<ClientDraft>(emptyClient);
  const [lead, setLead] = useState<string>(NONE);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: clients } = useClients();
  const dup = useMemo(() => (open ? findDuplicate(clients, draft, client?.id) : null), [open, clients, draft, client?.id]);

  useEffect(() => {
    if (!open) return;
    setDraft(client ? toDraft(client) : emptyClient);
    setLead(client?.lead_source ?? NONE);
    setNotes(client?.notes ?? "");
  }, [open, client]);

  const legacyAddress = client?.address_raw && !client.street ? client.address_raw : null;

  async function save() {
    const name = draft.name.trim().replace(/\s+/g, " ");
    const cpf = onlyDigits(draft.cpf);
    const phone = onlyDigits(draft.phone);
    const email = draft.email.trim().toLowerCase();
    if (name.length < 3) return toast.error("Informe o nome completo.");
    if (cpf && !cpfValid(cpf)) return toast.error("CPF inválido. Confira os números.");
    if (phone && (phone.length < 10 || phone.length > 11)) return toast.error("Telefone incompleto. Use DDD + número.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast.error("E-mail inválido.");

    const row = {
      name,
      cpf: cpf || null,
      phone: phone || null,
      email: email || null,
      cep: onlyDigits(draft.cep) || null,
      street: orNull(draft.street),
      number: orNull(draft.number),
      complement: orNull(draft.complement),
      district: orNull(draft.district),
      city: orNull(draft.city),
      state: orNull(draft.state)?.toUpperCase() ?? null,
      lead_source: lead === NONE ? null : (lead as LeadSource),
      notes: orNull(notes),
    };

    if (dup?.by.includes("CPF")) return toast.error(`Esse CPF já é de ${dup.client.name}.`);
    if (dup && !client) return toast.error(`${dup.client.name} já está cadastrado. Abra o cadastro dele.`);

    setSaving(true);
    const res = client
      ? await supabase.from("clients").update(row).eq("id", client.id).select("id").single()
      : await supabase.from("clients").insert({ ...row, source: "painel" }).select("id").single();
    setSaving(false);

    if (res.error) {
      const m = res.error.message || "";
      if (res.error.code === "23505" || /duplicate|unique/i.test(m)) return toast.error("Já existe outro cliente com este CPF.");
      return toast.error("Não foi possível salvar o cliente.");
    }
    await Promise.all(["clients", "client-res", "calendar", "reservations", "reservation", "contracts"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    toast.success(client ? "Cliente atualizado." : "Cliente cadastrado.");
    onOpenChange(false);
    onSaved?.(res.data.id);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <div>
          <DialogTitle>{client ? "Editar cliente" : "Novo cliente"}</DialogTitle>
          <DialogDescription className="mt-1">
            {client ? "As mudanças aparecem nos próximos contratos e nos que ainda não foram assinados." : "Dados usados nas reservas e no contrato."}
          </DialogDescription>
        </div>

        <section className="space-y-4">
          <p className="label">Dados e endereço</p>
          {legacyAddress && (
            <div className="flex gap-2.5 rounded-2xl border border-gold/30 bg-gold/[0.07] px-4 py-3 text-[13px]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold-soft" />
              <p>
                <span className="font-semibold">Endereço que veio do PDF:</span> {legacyAddress}
                <span className="block text-muted-foreground">Digite o CEP para completar o endereço certinho.</span>
              </p>
            </div>
          )}
          <DuplicateHint match={dup} action="Abrir este cliente" onUse={() => { if (dup) { onOpenChange(false); onSaved?.(dup.client.id); } }} />
          <ClientFields value={draft} onChange={setDraft} />
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label mb-2 block">Como conheceu o espaço</span>
            <Select value={lead} onValueChange={setLead}>
              <SelectTrigger className="h-12 font-medium">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Não informado</SelectItem>
                {(Object.keys(LEAD_LABEL) as LeadSource[]).map((k) => (
                  <SelectItem key={k} value={k}>{LEAD_LABEL[k]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="block sm:col-span-2">
            <span className="label mb-2 block">Observações</span>
            <textarea
              className="field min-h-[96px] resize-y py-3 leading-relaxed"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Preferências, combinados, avisos sobre o cliente…"
            />
          </label>
        </section>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="h-11">Cancelar</Button>
          <Button onClick={save} disabled={saving} className="h-11 sm:min-w-[160px]">
            {saving && <Loader2 className="animate-spin" />} {client ? "Salvar alterações" : "Cadastrar cliente"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
