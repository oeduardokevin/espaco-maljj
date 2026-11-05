import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { dbError, deleteReservation } from "@/data/actions";
import { brl, dateBR } from "@/lib/format";

export interface DeleteTarget {
  id: string;
  clientName: string;
  eventDate: string;
  eventDateEnd?: string | null;
  contractNumber?: number | null;
  paidTotal?: number;
}

/** Confirmação forte para excluir reserva + contrato juntos (não dá para desfazer). */
export function DeleteReservationDialog({ target, onClose, onDeleted }: { target: DeleteTarget | null; onClose: () => void; onDeleted?: () => void }) {
  const qc = useQueryClient();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (target) setTyped(""); }, [target]);

  const word = "EXCLUIR";
  const ok = typed.trim().toUpperCase() === word;

  async function run() {
    if (!target || !ok) return;
    setBusy(true);
    try {
      await deleteReservation(target.id);
      await Promise.all(["calendar", "reservations", "reservation", "reservation-extras", "contracts", "receipts", "client-res", "finance", "notifications"]
        .map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast.success(`Reserva de ${target.clientName} excluída. A data ${dateBR(target.eventDate, { day: "2-digit", month: "2-digit" })} está livre.`);
      onDeleted?.();
      onClose();
    } catch (e) {
      toast.error(dbError(e, "Não foi possível excluir."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-destructive/10 text-destructive"><Trash2 className="h-5 w-5" /></span>
          <div>
            <DialogTitle>Excluir permanentemente?</DialogTitle>
            <DialogDescription className="mt-1">Não dá para desfazer.</DialogDescription>
          </div>
        </div>

        {target && (
          <div className="rounded-2xl border border-destructive/25 bg-destructive/[0.05] p-4 text-[14px]">
            <p className="font-bold">{target.clientName}</p>
            <p className="text-muted-foreground">
              Festa {dateBR(target.eventDate)}{target.eventDateEnd ? ` a ${dateBR(target.eventDateEnd)}` : ""}
              {target.contractNumber ? ` · contrato nº ${String(target.contractNumber).padStart(4, "0")}` : ""}
            </p>
            <ul className="mt-3 space-y-1 text-[13.5px]">
              <li>• A reserva some da agenda e a data fica livre (também no Google Agenda).</li>
              <li>• O contrato e o link dele deixam de existir.</li>
              <li>• Comprovantes e pagamentos desta reserva são apagados{target.paidTotal ? <> (<b>{brl(target.paidTotal)}</b> saem do financeiro)</> : ""}.</li>
              <li>• O cadastro do cliente continua.</li>
            </ul>
          </div>
        )}

        {!!target?.paidTotal && (
          <p className="flex gap-2 text-[13px] text-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Se o cliente desistiu, prefira <b>Cancelar reserva</b>: a data fica livre e os pagamentos continuam no histórico.</p>
        )}

        <label className="block">
          <span className="label mb-2 block">Para confirmar, digite {word}</span>
          <input className="field uppercase tracking-wider" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={word} autoComplete="off" />
        </label>

        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Voltar</Button>
          <Button variant="destructive" className="flex-1" onClick={run} disabled={!ok || busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Trash2 />} Excluir para sempre
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
