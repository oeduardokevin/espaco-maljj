import { AlertTriangle, CheckCircle2, CircleHelp, Loader2, ScanText, Sparkles, XCircle } from "lucide-react";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Receipt, ReceiptAiStatus } from "@/lib/types";

const TONE: Record<ReceiptAiStatus | "nao_lido", { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  confere: { label: "IA: confere", cls: "border-success/30 bg-success/10 text-success", Icon: CheckCircle2 },
  divergente: { label: "IA: atenção", cls: "border-destructive/30 bg-destructive/10 text-destructive", Icon: AlertTriangle },
  ilegivel: { label: "IA: não conseguiu ler", cls: "border-warning/30 bg-warning/10 text-warning", Icon: CircleHelp },
  erro: { label: "IA: erro", cls: "border-warning/30 bg-warning/10 text-warning", Icon: XCircle },
  lendo: { label: "Lendo…", cls: "border-gold/30 bg-gold/10 text-gold-soft", Icon: Loader2 },
  nao_lido: { label: "Não lido", cls: "border-border bg-tint/[0.04] text-muted-foreground", Icon: ScanText },
};

export function ReceiptAiBadge({ r, reading }: { r: Pick<Receipt, "ai_status">; reading?: boolean }) {
  const t = TONE[reading ? "lendo" : r.ai_status ?? "nao_lido"];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold", t.cls)}>
      <t.Icon className={cn("h-3 w-3", (reading || r.ai_status === "lendo") && "animate-spin")} /> {t.label}
    </span>
  );
}

const fmtDoc = (s: string | null | undefined) => s || "—";

/** O que a IA leu do comprovante + os alertas da conferência. */
export function ReceiptAiDetails({ r }: { r: Receipt }) {
  const d = r.ai_data;
  const notes = r.ai_notes ?? [];
  if (!d && notes.length === 0) return null;
  const when = r.ai_paid_at
    ? new Date(r.ai_paid_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })
    : d?.data ? d.data.split("-").reverse().join("/") : "—";
  const rows: [string, string][] = d
    ? [
        ["Valor", r.ai_amount != null ? brl(r.ai_amount) : "—"],
        ["Data", when],
        ["Pagador", [d.pagador_nome, d.pagador_banco].filter(Boolean).join(" · ") || "—"],
        ["Recebedor", [d.recebedor_nome, d.recebedor_documento || d.recebedor_chave].filter(Boolean).join(" · ") || "—"],
        ["Tipo", d.tipo === "pix" ? "Pix" : d.tipo === "transferencia" ? "Transferência" : d.tipo === "deposito" ? "Depósito" : d.tipo === "boleto" ? "Boleto" : "Outro"],
        ["ID da transação", fmtDoc(d.id_transacao)],
      ]
    : [];
  const bad = r.ai_status === "divergente";
  return (
    <div className="mt-2.5 rounded-2xl border border-border/70 bg-background/60 p-3">
      {rows.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className={cn("min-w-0 break-words text-right font-semibold", k === "Valor" && "tabular text-[14px]")}>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {notes.length > 0 && (
        <ul className={cn("space-y-1 text-[12.5px]", rows.length > 0 && "mt-2.5 border-t border-border/70 pt-2.5")}>
          {notes.map((n) => (
            <li key={n} className={cn("flex gap-1.5", bad ? "text-destructive" : "text-muted-foreground")}>
              {bad ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-soft" />}
              <span>{n}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
