import { useEffect, useState } from "react";
import { Loader2, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { dbError, registerPayment } from "@/data/actions";
import { todayISO } from "@/lib/dates";
import { brl } from "@/lib/format";

export interface PaymentPreset {
  reservationId: string;
  suggested: number | null;
  kind?: "sinal" | "restante" | "parcial" | "outro";
  receiptId?: string | null;
  receiptPath?: string | null;
}

const KINDS = [
  { id: "sinal", label: "Sinal" },
  { id: "restante", label: "Restante" },
  { id: "parcial", label: "Parcial" },
  { id: "outro", label: "Outro" },
] as const;

const METHODS = [
  { id: "pix", label: "Pix" },
  { id: "dinheiro", label: "Dinheiro" },
  { id: "cartao", label: "Cartão" },
  { id: "transferencia", label: "Transferência" },
] as const;

export function PaymentDialog({ preset, onClose, onSaved }: { preset: PaymentPreset | null; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [kind, setKind] = useState<string>("sinal");
  const [method, setMethod] = useState<string>("pix");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!preset) return;
    setAmount(preset.suggested ? preset.suggested.toFixed(2).replace(".", ",") : "");
    setKind(preset.kind ?? "sinal");
    setDate(todayISO()); setMethod("pix"); setNotes(""); setFile(null);
  }, [preset]);

  async function save() {
    if (!preset) return;
    const v = Number(amount.replace(/\./g, "").replace(",", "."));
    if (!v || v <= 0) return toast.error("Informe o valor pago.");
    setSaving(true);
    try {
      await registerPayment({
        reservation_id: preset.reservationId, amount: v, paid_at: date, kind, method, notes,
        receiptFile: file, receiptId: preset.receiptId, receiptPath: preset.receiptPath,
      });
      toast.success(`Pagamento de ${brl(v)} registrado.`);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(dbError(e, "Não foi possível registrar o pagamento."));
    } finally {
      setSaving(false);
    }
  }

  const chip = (active: boolean) =>
    `h-10 rounded-full border px-4 text-[14px] font-semibold transition-colors ${active ? "pill-active text-gold-soft" : "border-border text-foreground/75 hover:bg-tint/[0.05]"}`;

  return (
    <Dialog open={!!preset} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>{preset?.receiptId ? "Confirmar pagamento do comprovante" : "Registrar pagamento"}</DialogTitle>
        <DialogDescription className="-mt-3">O status da reserva atualiza sozinho (sinal pago, pago).</DialogDescription>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label mb-2 block">Valor</span>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-muted-foreground">R$</span>
                <input className="field pl-11 tabular" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))} autoFocus />
              </div>
            </label>
            <label className="block">
              <span className="label mb-2 block">Data do pagamento</span>
              <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>

          <div>
            <span className="label mb-2 block">Tipo</span>
            <div className="flex flex-wrap gap-2">
              {KINDS.map((k) => <button key={k.id} type="button" className={chip(kind === k.id)} onClick={() => setKind(k.id)}>{k.label}</button>)}
            </div>
          </div>
          <div>
            <span className="label mb-2 block">Forma</span>
            <div className="flex flex-wrap gap-2">
              {METHODS.map((m) => <button key={m.id} type="button" className={chip(method === m.id)} onClick={() => setMethod(m.id)}>{m.label}</button>)}
            </div>
          </div>

          {!preset?.receiptId && (
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-3 text-[14px] hover:border-gold/50">
              <Paperclip className="h-4 w-4 text-gold-soft" />
              <span className="flex-1 truncate">{file ? file.name : "Anexar comprovante (opcional)"}</span>
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          )}

          <label className="block">
            <span className="label mb-2 block">Observação</span>
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" />
          </label>
        </div>

        <Button onClick={save} disabled={saving} size="lg" className="w-full">
          {saving && <Loader2 className="animate-spin" />} Salvar pagamento
        </Button>
      </DialogContent>
    </Dialog>
  );
}
