import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Banknote, Gift, Landmark, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useSettings } from "@/data/queries";
import type { Settings } from "@/lib/types";
import { SettingsSection } from "./SettingsSection";

type Form = Record<
  "price_weekday" | "price_weekend" | "addon_gas" | "addon_fliperama" | "package_natal" | "package_ano_novo" | "deposit_percent" | "remaining_due_days",
  string
> & { pix_key: string; pix_holder: string; pix_bank: string };

const toForm = (s: Settings): Form => ({
  price_weekday: String(s.price_weekday ?? ""),
  price_weekend: String(s.price_weekend ?? ""),
  addon_gas: String(s.addon_gas ?? ""),
  addon_fliperama: String(s.addon_fliperama ?? ""),
  package_natal: s.package_natal == null ? "" : String(s.package_natal),
  package_ano_novo: s.package_ano_novo == null ? "" : String(s.package_ano_novo),
  deposit_percent: String(s.deposit_percent ?? ""),
  remaining_due_days: s.remaining_due_days == null ? "" : String(s.remaining_due_days),
  pix_key: s.pix_key,
  pix_holder: s.pix_holder,
  pix_bank: s.pix_bank,
});

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

function Money({ label, hint, value, onChange, placeholder }: { label: string; hint?: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block">
      <span className="label mb-2 block">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-muted-foreground">R$</span>
        <input
          className="field pl-11 tabular"
          inputMode="decimal"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
        />
      </div>
      {hint && <span className="mt-1.5 block text-[12px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function PricesSettings() {
  const { data } = useSettings();
  const qc = useQueryClient();
  const [f, setF] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (data && !f) setF(toForm(data)); }, [data, f]);
  if (!f) return <div className="skeleton h-72 rounded-[26px]" />;

  const set = (k: keyof Form) => (v: string) => setF({ ...f, [k]: v });

  async function save() {
    if (!f) return;
    const payload = {
      price_weekday: num(f.price_weekday),
      price_weekend: num(f.price_weekend),
      addon_gas: num(f.addon_gas),
      addon_fliperama: num(f.addon_fliperama),
      package_natal: num(f.package_natal),
      package_ano_novo: num(f.package_ano_novo),
      deposit_percent: num(f.deposit_percent),
      remaining_due_days: f.remaining_due_days.trim() === "" ? null : Math.round(Number(f.remaining_due_days)),
      pix_key: f.pix_key.trim(),
      pix_holder: f.pix_holder.trim(),
      pix_bank: f.pix_bank.trim(),
    };
    const required = ["price_weekday", "price_weekend", "addon_gas", "addon_fliperama", "deposit_percent"] as const;
    if (required.some((k) => payload[k] == null || Number.isNaN(payload[k]))) return toast.error("Preencha os valores obrigatórios.");
    if (!payload.pix_key) return toast.error("Informe a chave Pix.");
    setSaving(true);
    const { error } = await supabase.from("settings").update(payload).eq("id", 1);
    setSaving(false);
    if (error) return toast.error("Não foi possível salvar.");
    await qc.invalidateQueries({ queryKey: ["settings"] });
    toast.success("Valores salvos. Valem para as próximas reservas.");
  }

  return (
    <div className="space-y-3">
      <SettingsSection icon={Banknote} title="Diárias e adicionais" description="Valor fixo: não muda por tipo de evento nem por número de convidados.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Money label="Segunda a sexta" value={f.price_weekday} onChange={set("price_weekday")} />
          <Money label="Sábado, domingo e feriado" value={f.price_weekend} onChange={set("price_weekend")} />
          <Money label="Taxa de gás (opcional)" value={f.addon_gas} onChange={set("addon_gas")} />
          <Money label="Fliperama (opcional)" value={f.addon_fliperama} onChange={set("addon_fliperama")} />
        </div>
      </SettingsSection>

      <SettingsSection icon={Gift} title="Pacotes de fim de ano" description="Cada pacote ocupa duas datas numa reserva só.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Money label="Natal (24 e 25/12)" value={f.package_natal} onChange={set("package_natal")} placeholder="A definir" />
          <Money label="Ano Novo (31/12 e 01/01)" value={f.package_ano_novo} onChange={set("package_ano_novo")} placeholder="A definir" />
        </div>
        {(f.package_natal === "" || f.package_ano_novo === "") && (
          <p className="mt-3 text-[13px] text-muted-foreground">Enquanto o valor estiver em branco, o pacote aparece no site como "consulte".</p>
        )}
      </SettingsSection>

      <SettingsSection icon={Landmark} title="Sinal e Pix" description="A reserva só é confirmada com o sinal.">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label mb-2 block">Sinal (% do total)</span>
            <div className="relative">
              <input className="field pr-10 tabular" inputMode="decimal" value={f.deposit_percent} onChange={(e) => set("deposit_percent")(e.target.value.replace(/[^\d.,]/g, ""))} />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-semibold text-muted-foreground">%</span>
            </div>
          </label>
          <label className="block">
            <span className="label mb-2 block">Prazo do restante (dias antes do evento)</span>
            <input className="field tabular" inputMode="numeric" placeholder="A definir" value={f.remaining_due_days} onChange={(e) => set("remaining_due_days")(e.target.value.replace(/\D/g, ""))} />
          </label>
          <label className="block">
            <span className="label mb-2 block">Chave Pix (CNPJ)</span>
            <input className="field tabular" value={f.pix_key} onChange={(e) => set("pix_key")(e.target.value)} />
          </label>
          <label className="block">
            <span className="label mb-2 block">Banco</span>
            <input className="field" value={f.pix_bank} onChange={(e) => set("pix_bank")(e.target.value)} />
          </label>
          <label className="block sm:col-span-2">
            <span className="label mb-2 block">Titular</span>
            <input className="field" value={f.pix_holder} onChange={(e) => set("pix_holder")(e.target.value)} />
          </label>
        </div>
      </SettingsSection>

      <div className="flex justify-end">
        <Button onClick={save} disabled={saving} size="lg" className="w-full sm:w-auto">
          {saving && <Loader2 className="animate-spin" />} Salvar valores
        </Button>
      </div>
    </div>
  );
}
