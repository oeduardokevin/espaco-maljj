import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ScanText } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { useSettings } from "@/data/queries";
import { SettingsSection } from "./SettingsSection";

/** Leitura do comprovante por IA: o que ela confere e se confirma o sinal sozinha. */
export function ReceiptAiSettings() {
  const qc = useQueryClient();
  const { data: s } = useSettings();
  const [saving, setSaving] = useState(false);
  if (!s) return null;

  async function toggle(v: boolean) {
    setSaving(true);
    const { error } = await supabase.from("settings").update({ receipt_auto_confirm: v }).eq("id", 1);
    setSaving(false);
    if (error) return toast.error("Não foi possível salvar.");
    await qc.invalidateQueries({ queryKey: ["settings"] });
    toast.success(v ? "A IA vai confirmar o sinal quando tudo conferir." : "Você confirma cada sinal manualmente.");
  }

  return (
    <SettingsSection
      icon={ScanText}
      title="Leitura do comprovante (IA)"
      description="Quando o cliente envia o comprovante, a IA lê e confere: recebedor (a chave Pix e o titular cadastrados), valor do sinal, data, se o Pix foi concluído (e não só agendado) e se o mesmo comprovante já foi usado."
    >
      <label className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-border/70 bg-tint/[0.03] p-4">
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold">Confirmar o sinal sozinho quando tudo conferir</span>
          <span className="mt-0.5 block text-[13px] text-muted-foreground">
            Desligado: a IA só deixa o comprovante marcado como “confere” e você confirma com um toque. Ligado: o pagamento entra na hora e a reserva vira “sinal pago”.
          </span>
        </span>
        <Switch
          checked={s.receipt_auto_confirm}
          disabled={saving}
          onCheckedChange={toggle}
          className="mt-1 data-[state=checked]:bg-gold data-[state=unchecked]:bg-tint/15"
        />
      </label>
    </SettingsSection>
  );
}
