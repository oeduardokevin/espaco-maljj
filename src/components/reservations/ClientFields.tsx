import { useState } from "react";
import { Loader2 } from "lucide-react";
import { lookupCep, maskCep, maskCpf, maskPhone, onlyDigits } from "@/lib/masks";

export interface ClientDraft {
  name: string; cpf: string; phone: string; email: string;
  cep: string; street: string; number: string; complement: string; district: string; city: string; state: string;
}

export const emptyClient: ClientDraft = {
  name: "", cpf: "", phone: "", email: "", cep: "", street: "", number: "", complement: "", district: "", city: "", state: "",
};

function L({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={`block ${className}`}><span className="label mb-2 block">{label}</span>{children}</label>;
}

/** Campos de cliente com máscara e endereço automático pelo CEP (usado no site e no painel). */
export function ClientFields({ value, onChange, compact = false }: { value: ClientDraft; onChange: (v: ClientDraft) => void; compact?: boolean }) {
  const [cepLoading, setCepLoading] = useState(false);
  const [cepMsg, setCepMsg] = useState<string | null>(null);
  const set = (k: keyof ClientDraft) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value });

  async function onCep(e: React.ChangeEvent<HTMLInputElement>) {
    const cep = maskCep(e.target.value);
    const next = { ...value, cep };
    onChange(next);
    setCepMsg(null);
    if (onlyDigits(cep).length === 8) {
      setCepLoading(true);
      const r = await lookupCep(cep);
      setCepLoading(false);
      if (r) onChange({ ...next, street: r.street || next.street, district: r.district || next.district, city: r.city, state: r.state });
      else setCepMsg("CEP não encontrado. Preencha o endereço abaixo.");
    }
  }

  return (
    <div className={`grid gap-4 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-6"}`}>
      <L label="Nome completo" className={compact ? "sm:col-span-2" : "sm:col-span-6"}>
        <input className="field" value={value.name} onChange={set("name")} autoComplete="name" />
      </L>
      <L label="CPF" className={compact ? "" : "sm:col-span-3"}>
        <input className="field tabular" inputMode="numeric" value={value.cpf} onChange={(e) => onChange({ ...value, cpf: maskCpf(e.target.value) })} placeholder="000.000.000-00" />
      </L>
      <L label="WhatsApp" className={compact ? "" : "sm:col-span-3"}>
        <input className="field tabular" inputMode="tel" value={value.phone} onChange={(e) => onChange({ ...value, phone: maskPhone(e.target.value) })} placeholder="(31) 90000-0000" autoComplete="tel" />
      </L>
      <L label="E-mail" className={compact ? "sm:col-span-2" : "sm:col-span-6"}>
        <input className="field" type="email" inputMode="email" value={value.email} onChange={set("email")} autoComplete="email" />
      </L>
      <L label="CEP" className={compact ? "" : "sm:col-span-2"}>
        <div className="relative">
          <input className="field tabular" inputMode="numeric" value={value.cep} onChange={onCep} placeholder="00000-000" autoComplete="postal-code" />
          {cepLoading && <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gold-soft" />}
        </div>
        {cepMsg && <span className="mt-1.5 block text-[12px] text-warning">{cepMsg}</span>}
      </L>
      <L label="Rua" className={compact ? "" : "sm:col-span-4"}>
        <input className="field" value={value.street} onChange={set("street")} autoComplete="address-line1" />
      </L>
      <L label="Número" className={compact ? "" : "sm:col-span-2"}>
        <input className="field" value={value.number} onChange={set("number")} />
      </L>
      <L label="Complemento" className={compact ? "" : "sm:col-span-4"}>
        <input className="field" value={value.complement} onChange={set("complement")} placeholder="Opcional" />
      </L>
      <L label="Bairro" className={compact ? "" : "sm:col-span-2"}>
        <input className="field" value={value.district} onChange={set("district")} />
      </L>
      <L label="Cidade" className={compact ? "" : "sm:col-span-3"}>
        <input className="field" value={value.city} onChange={set("city")} />
      </L>
      <L label="UF" className={compact ? "" : "sm:col-span-1"}>
        <input className="field uppercase" maxLength={2} value={value.state} onChange={set("state")} />
      </L>
    </div>
  );
}
