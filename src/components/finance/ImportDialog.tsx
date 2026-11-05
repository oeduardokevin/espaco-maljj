import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Check, FileUp, Link2, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/form/MoneyInput";
import { useExpenseCategories } from "@/data/queries";
import { readFinanceDoc, saveEntry, uploadFinanceFile, type AiReadResult } from "@/data/financeActions";
import { dbError, registerPayment } from "@/data/actions";
import { moneyInput, parseMoney } from "@/lib/masks";
import { todayISO } from "@/lib/dates";
import { brl, dateBR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FinanceMethod } from "@/lib/types";
import { CategoryPicker, METHODS, chip } from "./shared";

type Sugg = { id: string; client_name: string; event_date: string; remaining: number };
type Row = {
  key: number;
  on: boolean;
  tipo: "entrada" | "despesa";
  amount: string;
  date: string;
  desc: string;
  cat: string | null;
  method: FinanceMethod | null;
  repetido: boolean;
  futura: boolean;
  reserva: Sugg | null;
  /** entrada vira pagamento da reserva sugerida */
  asPayment: boolean;
  raw: unknown;
};

const DOC_LABEL: Record<string, string> = {
  nota_fiscal: "Nota fiscal", cupom: "Cupom", recibo: "Recibo", comprovante: "Comprovante", extrato: "Extrato bancário", boleto: "Boleto", outro: "Documento",
};

type Phase = "escolher" | "lendo" | "revisar";

/** Envia foto ou PDF; a IA lê e separa o que é entrada e o que é despesa; a pessoa confere e salva. */
export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { data: categories } = useExpenseCategories();
  const input = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("escolher");
  const [fileName, setFileName] = useState("");
  const [path, setPath] = useState<string | null>(null);
  const [doc, setDoc] = useState<Pick<AiReadResult, "tipo_documento" | "resumo"> | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState(false);

  useEffect(() => {
    if (open) { setPhase("escolher"); setRows([]); setDoc(null); setPath(null); setFileName(""); }
  }, [open]);

  async function pick(file: File | undefined) {
    if (!file) return;
    if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
      return toast.error("Foto HEIC do iPhone não pode ser lida. Tire um print da foto ou envie em PDF/JPG.");
    }
    if (file.size > 15 * 1024 * 1024) return toast.error("Arquivo muito grande (máximo 15 MB).");
    setFileName(file.name); setPhase("lendo");
    try {
      const p = await uploadFinanceFile(file);
      setPath(p);
      const r = await readFinanceDoc(p, file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg"));
      setDoc({ tipo_documento: r.tipo_documento, resumo: r.resumo });
      const lines = r.lancamentos as (AiReadResult["lancamentos"][number] & { category_id: string | null; repetido: boolean; futura: boolean; reserva: Sugg | null })[];
      setRows(lines.map((l, i) => ({
        key: i,
        on: !l.repetido,
        tipo: l.tipo,
        amount: moneyInput(l.valor),
        date: l.data ?? todayISO(),
        desc: l.descricao,
        cat: l.category_id,
        method: l.forma,
        repetido: l.repetido,
        futura: l.futura,
        reserva: l.reserva,
        asPayment: !!l.reserva,
        raw: l,
      })));
      setPhase("revisar");
      if (!lines.length) toast.message("Nenhum lançamento encontrado nesse arquivo.");
    } catch (e) {
      setPhase("escolher");
      toast.error(dbError(e, "Não foi possível ler o arquivo."));
    }
  }

  const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const chosen = useMemo(() => rows.filter((r) => r.on), [rows]);
  const totals = useMemo(() => chosen.reduce((t, r) => {
    const v = parseMoney(r.amount) ?? 0;
    if (r.tipo === "entrada") t.in += v; else t.out += v;
    return t;
  }, { in: 0, out: 0 }), [chosen]);

  async function save() {
    for (const r of chosen) {
      if (!(parseMoney(r.amount) ?? 0)) return toast.error(`Informe o valor de “${r.desc}”.`);
      if (r.tipo === "despesa" && !r.cat) return toast.error(`Escolha a categoria de “${r.desc}”.`);
    }
    setSaving(true);
    let ok = 0;
    try {
      for (const r of chosen) {
        const v = parseMoney(r.amount)!;
        if (r.tipo === "entrada" && r.asPayment && r.reserva) {
          await registerPayment({
            reservation_id: r.reserva.id, amount: v, paid_at: r.date, kind: v >= r.reserva.remaining - 0.009 ? "restante" : "parcial",
            method: r.method ?? "pix", notes: `Lido pela IA: ${r.desc}`,
          });
        } else {
          await saveEntry({
            kind: r.tipo, description: r.desc, amount: v, date: r.date, method: r.method, category_id: r.cat,
            attachment_path: path, source: "ia", ai_data: r.raw,
          });
        }
        ok++;
      }
      await Promise.all(["finance", "reservations", "calendar", "reservation", "reservation-extras", "client-res"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast.success(ok === 1 ? "1 lançamento salvo." : `${ok} lançamentos salvos.`);
      onOpenChange(false);
    } catch (e) {
      toast.error(`${ok ? `${ok} salvos; ` : ""}${dbError(e, "não foi possível salvar o resto.")}`);
      if (ok) setRows((rs) => rs.filter((r) => !r.on || chosen.indexOf(r) >= ok));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl">
        <div>
          <DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-gold-soft" /> Importar com IA</DialogTitle>
          <DialogDescription className="mt-1">
            Nota fiscal, cupom, recibo, comprovante ou extrato do banco. A IA separa o que é entrada e o que é despesa; você confere antes de salvar.
          </DialogDescription>
        </div>

        <AnimatePresence mode="popLayout" initial={false}>
          {phase === "escolher" && (
            <motion.button
              key="pick"
              type="button"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              onClick={() => input.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
              className={cn("flex w-full flex-col items-center gap-3 rounded-[22px] border-2 border-dashed px-6 py-10 text-center transition-colors",
                drag ? "border-gold bg-gold/[0.08]" : "border-border hover:border-gold/50 hover:bg-gold/[0.04]")}
            >
              <span className="glass grid h-14 w-14 place-items-center rounded-2xl text-gold-soft"><FileUp className="h-6 w-6" strokeWidth={1.6} /></span>
              <span className="text-[16px] font-bold">Enviar foto ou PDF</span>
              <span className="max-w-sm text-[13.5px] text-muted-foreground">No celular, dá para tirar a foto na hora. Extrato em PDF é lido linha por linha.</span>
            </motion.button>
          )}
          {phase === "lendo" && (
            <motion.div key="read" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-3 py-12 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-gold-soft" />
              <p className="font-bold">Lendo {fileName}…</p>
              <p className="text-[13.5px] text-muted-foreground">Leva de 5 a 30 segundos (extratos longos demoram mais).</p>
            </motion.div>
          )}
          {phase === "revisar" && (
            <motion.div key="rev" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
              {doc && (
                <div className="rounded-2xl border border-gold/30 bg-gold/[0.07] px-4 py-3 text-[13.5px]">
                  <p className="font-semibold">{DOC_LABEL[doc.tipo_documento] ?? "Documento"} · {rows.length} {rows.length === 1 ? "lançamento" : "lançamentos"}</p>
                  <p className="text-muted-foreground">{doc.resumo}</p>
                </div>
              )}

              {rows.map((r) => (
                <div key={r.key} className={cn("rounded-2xl border p-3.5 transition-opacity", r.on ? "border-border bg-card" : "border-dashed border-border opacity-55")}>
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      aria-label={r.on ? "Não importar" : "Importar"}
                      onClick={() => set(r.key, { on: !r.on })}
                      className={cn("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg border", r.on ? "border-gold bg-gold text-ink" : "border-border")}
                    >
                      {r.on && <Check className="h-4 w-4" />}
                    </button>
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" onClick={() => set(r.key, { tipo: r.tipo === "entrada" ? "despesa" : "entrada" })}
                          className={cn("inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-bold",
                            r.tipo === "entrada" ? "bg-success/12 text-success" : "bg-destructive/10 text-destructive")}>
                          {r.tipo === "entrada" ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                          {r.tipo === "entrada" ? "Entrada" : "Despesa"}
                        </button>
                        {r.repetido && <span className="inline-flex items-center gap-1 rounded-full bg-warning/12 px-2.5 py-1 text-[12px] font-semibold text-warning"><AlertTriangle className="h-3 w-3" /> Parece já lançado</span>}
                        {r.futura && <span className="rounded-full bg-tint/[0.06] px-2.5 py-1 text-[12px] font-semibold text-muted-foreground">Data futura</span>}
                      </div>
                      <input className="field h-10" value={r.desc} onChange={(e) => set(r.key, { desc: e.target.value })} />
                      <div className="grid grid-cols-2 gap-2">
                        <MoneyInput className="h-10" value={r.amount} onChange={(v) => set(r.key, { amount: v })} />
                        <input type="date" className="field h-10" value={r.date} onChange={(e) => set(r.key, { date: e.target.value })} />
                      </div>
                      {r.tipo === "despesa" ? (
                        <CategoryPicker small categories={categories} value={r.cat} onChange={(id) => set(r.key, { cat: id })} />
                      ) : r.reserva ? (
                        <button type="button" onClick={() => set(r.key, { asPayment: !r.asPayment })}
                          className={cn("flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-[13px]", r.asPayment ? "border-gold/50 bg-gold/[0.08]" : "border-border")}>
                          <Link2 className="h-4 w-4 shrink-0 text-gold-soft" />
                          <span className="min-w-0 flex-1">
                            {r.asPayment ? "Vai como pagamento da reserva de " : "Lançar como pagamento da reserva de "}
                            <b>{r.reserva.client_name}</b> ({dateBR(r.reserva.event_date)}, falta {brl(r.reserva.remaining)})
                          </span>
                          {r.asPayment ? <X className="h-4 w-4 shrink-0 text-muted-foreground" /> : null}
                        </button>
                      ) : null}
                      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
                        {METHODS.map((m) => <button key={m.id} type="button" className={chip(r.method === m.id, true)} onClick={() => set(r.key, { method: m.id })}>{m.label}</button>)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 rounded-2xl bg-background/85 px-1 py-2 backdrop-blur">
                <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">
                  {chosen.length} {chosen.length === 1 ? "selecionado" : "selecionados"}
                  {totals.in > 0 && <> · <span className="font-semibold text-success">+{brl(totals.in)}</span></>}
                  {totals.out > 0 && <> · <span className="font-semibold text-destructive">−{brl(totals.out)}</span></>}
                </p>
                <Button variant="ghost" onClick={() => setPhase("escolher")} disabled={saving}>Outro arquivo</Button>
                <Button onClick={save} disabled={saving || chosen.length === 0}>
                  {saving ? <Loader2 className="animate-spin" /> : <Check />} Salvar {chosen.length || ""}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </DialogContent>
    </Dialog>
  );
}
