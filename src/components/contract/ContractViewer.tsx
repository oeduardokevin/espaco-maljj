import { useState } from "react";
import { CheckCircle2, Clock, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ContractBody } from "./ContractBody";
import { downloadContractPdf } from "@/lib/contractPdf";
import type { Contract } from "@/lib/types";

export function ContractStatusBadge({ c }: { c: Pick<Contract, "status" | "signed_at"> }) {
  if (c.status === "assinado")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/12 px-2.5 py-1 text-xs font-semibold text-success">
        <CheckCircle2 className="h-3.5 w-3.5" /> Assinado
      </span>
    );
  if (c.status === "cancelado")
    return <span className="inline-flex rounded-full border border-border bg-tint/[0.05] px-2.5 py-1 text-xs font-semibold text-muted-foreground">Cancelado</span>;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/12 px-2.5 py-1 text-xs font-semibold text-warning">
      <Clock className="h-3.5 w-3.5" /> Aguardando assinatura
    </span>
  );
}

export function ContractViewer({ contract, clientName, open, onOpenChange }: {
  contract: Contract | null; clientName?: string; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  if (!contract) return null;
  const signedAt = contract.signed_at
    ? new Date(contract.signed_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long", timeStyle: "short" })
    : null;

  async function pdf() {
    setBusy(true);
    try { await downloadContractPdf(contract!, clientName); }
    catch { toast.error("Não foi possível gerar o PDF."); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
          <div>
            <DialogTitle>Contrato nº {String(contract.number).padStart(4, "0")}</DialogTitle>
            <DialogDescription>{clientName}</DialogDescription>
          </div>
          <ContractStatusBadge c={contract} />
        </div>

        <div className="surface max-h-[52dvh] overflow-y-auto rounded-2xl p-5 sm:max-h-[56dvh]">
          <ContractBody body={contract.body} />
          {contract.signature_png && (
            <div className="mt-8 border-t border-border pt-5">
              <img src={contract.signature_png} alt="Rubrica do locatário" className="h-20 w-auto rounded-lg bg-white p-1" />
              <p className="mt-2 text-[14px] font-semibold">{contract.signer_name}</p>
            </div>
          )}
        </div>

        {contract.status === "assinado" && (
          <div className="rounded-2xl bg-success/[0.08] px-4 py-3 text-[13px] text-foreground/85">
            Assinado por <b>{contract.signer_name}</b> em {signedAt} (horário de Brasília)
            {contract.signer_ip && <> · IP {contract.signer_ip}</>}
          </div>
        )}

        <Button onClick={pdf} disabled={busy} variant="outline" className="w-full sm:w-auto sm:self-end">
          {busy ? <Loader2 className="animate-spin" /> : <Download />} Baixar PDF
        </Button>
      </DialogContent>
    </Dialog>
  );
}
