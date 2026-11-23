import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Banknote, Gift, Landmark, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useSettings } from "@/data/queries";
import type { Settings } from "@/lib/types";
import { SettingsSection } from "./SettingsSection";
import { MoneyInput } from "@/components/form/MoneyInput";
import { moneyInput, parseMoney } from "@/lib/masks";
import { PIX_PLACEHOLDER, PIX_TYPE_LABEL, displayPixKey, guessPixType, maskPixInput, normalizePixKey, pixKeyError, type PixKeyType } from "@/lib/pixKey";
import { cn } from "@/lib/utils";

type Form = Record<
  "price_weekday" | "price_weekend" | "addon_gas" | "addon_fliperama" | "package_natal" | "package_ano_novo" | "deposit_percent" | "remaining_due_days",
  string
> & { pix_key: string; pix_key_type: PixKeyType; pix_holder: string; pix_bank: string };

const toForm = (s: Settings): Form => ({
  price_weekday: moneyInput(s.price_weekday),
  price_weekend: moneyInput(s.price_weekend),
  addon_gas: moneyInput(s.addon_gas),
  addon_fliperama: moneyInput(s.addon_fliperama),
  package_natal: moneyInput(s.package_natal),
  package_ano_novo: moneyInput(s.package_ano_novo),
  deposit_percent: String(s.deposit_percent ?? ""),
  remaining_due_days: s.remaining_due_days == null ? "" : String(s.remaining_due_days),
  pix_key: displayPixKey(s.pix_key_type, s.pix_key),
  pix_key_type: (s.pix_key_type as PixKeyType) || guessPixType(s.pix_key),
  pix_holder: s.pix_holder,
  pix_bank: s.pix_bank,
});

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

function Money({ label, hint, value, onChange, placeholder }: { label: string; hint?: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block">
      <span className="label mb-2 block">{label}</span>
      <MoneyInput value={value} placeholder={placeholder} onChange={onChange} />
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
      price_weekday: parseMoney(f.price_weekday),
      price_weekend: parseMoney(f.price_weekend),
      addon_gas: parseMoney(f.addon_gas),
      addon_fliperama: parseMoney(f.addon_fliperama),
      package_natal: parseMoney(f.package_natal),
      package_ano_novo: parseMoney(f.package_ano_novo),
      deposit_percent: num(f.deposit_percent),
      remaining_due_days: f.remaining_due_days.trim() === "" ? null : Math.round(Number(f.remaining_due_days)),
      pix_key: normalizePixKey(f.pix_key_type, f.pix_key),
      pix_key_type: f.pix_key_type,
      pix_holder: f.pix_holder.trim(),
      pix_bank: f.pix_bank.trim(),
    };
    const required = ["price_weekday", "price_weekend", "addon_gas", "addon_fliperama", "deposit_percent"] as const;
    if (required.some((k) => payload[k] == null || Number.isNaN(payload[k]))) return toast.error("Preencha os valores obrigatórios.");
    const pixErr = pixKeyError(f.pix_key_type, payload.pix_key);
    if (pixErr) return toast.error(pixErr);
    if (payload.pix_holder.length < 3) return toast.error("Informe o nome do titular da chave Pix.");
    setSaving(true);
    const { error } = await supabase.from("settings").update(payload).eq("id", 1);
    setSaving(false);
    if (error) {
      console.error("Erro ao salvar valores e Pix:", error);
      // Mostra o motivo de verdade (antes só dizia "Não foi possível salvar"), para dar para corrigir.
      const why = /check constraint|violates/i.test(error.message) ? "um dos valores não é aceito pelo sistema"
        : /permission|policy|row-level/i.test(error.message) ? "seu usuário não tem permissão para alterar isso"
        : error.message;
      return toast.error(`Não foi possível salvar: ${why}.`, { duration: 10_000 });
    }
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

      <SettingsSection icon={Landmark} title="Sinal e Pix" description="A reserva só é confirmada com o sinal. A chave Pix vai no QR Code, no contrato e na conferência dos comprovantes; ao trocar, os contratos ainda não assinados são atualizados.">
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
          <div className="sm:col-span-2">
            <span className="label mb-2 block">Tipo da chave Pix</span>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(PIX_TYPE_LABEL) as PixKeyType[]).map((t) => (
                <button key={t} type="button"
                  onClick={() => setF({ ...f, pix_key_type: t, pix_key: t === f.pix_key_type ? f.pix_key : "" })}
                  className={cn("h-10 rounded-full border px-4 text-[14px] font-semibold transition-colors",
                    f.pix_key_type === t ? "pill-active text-gold-soft" : "border-border text-foreground/75 hover:bg-tint/[0.05]")}>
                  {PIX_TYPE_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="label mb-2 block">Chave Pix ({PIX_TYPE_LABEL[f.pix_key_type]})</span>
            <input
              className="field tabular"
              inputMode={f.pix_key_type === "email" ? "email" : f.pix_key_type === "aleatoria" ? "text" : "numeric"}
              placeholder={PIX_PLACEHOLDER[f.pix_key_type]}
              value={f.pix_key}
              onChange={(e) => set("pix_key")(maskPixInput(f.pix_key_type, e.target.value))}
            />
          </label>
          <label className="block">
            <span className="label mb-2 block">Banco</span>
            <input className="field" value={f.pix_bank} onChange={(e) => set("pix_bank")(e.target.value)} />
          </label>
          <label className="block sm:col-span-2">
            <span className="label mb-2 block">Titular (nome que aparece no Pix)</span>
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
