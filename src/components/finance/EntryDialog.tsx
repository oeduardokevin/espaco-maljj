import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowDownLeft, ArrowUpRight, ExternalLink, Loader2, Paperclip, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { MoneyInput } from "@/components/form/MoneyInput";
import { useExpenseCategories } from "@/data/queries";
import { deleteEntry, financeFileUrl, saveEntry, uploadFinanceFile } from "@/data/financeActions";
import { dbError } from "@/data/actions";
import { moneyInput, parseMoney } from "@/lib/masks";
import { todayISO } from "@/lib/dates";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Expense, FinanceMethod, Income } from "@/lib/types";
import { CategoryPicker, METHODS, chip } from "./shared";

export type EntryEdit =
  | { mode: "novo"; kind: "despesa" | "entrada" }
  | { mode: "editar"; kind: "despesa"; item: Expense }
  | { mode: "editar"; kind: "entrada"; item: Income };

/** Lançar ou editar uma despesa ou outra entrada. */
export function EntryDialog({ edit, onClose }: { edit: EntryEdit | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: categories } = useExpenseCategories();
  const [kind, setKind] = useState<"despesa" | "entrada">("despesa");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [desc, setDesc] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [method, setMethod] = useState<FinanceMethod | null>("pix");
  const [paid, setPaid] = useState(true);
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (!edit) return;
    setFile(null); setConfirmDel(false);
    if (edit.mode === "novo") {
      setKind(edit.kind); setAmount(""); setDate(todayISO()); setDesc(""); setCat(null); setMethod("pix"); setPaid(true); setNotes("");
    } else {
      const it = edit.item;
      setKind(edit.kind); setAmount(moneyInput(it.amount)); setDate(it.date); setDesc(it.description);
      setMethod(it.method); setNotes(it.notes ?? "");
      setCat(edit.kind === "despesa" ? edit.item.category_id : null);
      setPaid(edit.kind === "despesa" ? edit.item.paid : true);
    }
  }, [edit]);

  const existing = edit?.mode === "editar" ? edit.item : null;

  async function refresh() {
    await Promise.all(["finance"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
  }

  async function save() {
    const v = parseMoney(amount);
    if (!v || v <= 0) return toast.error("Informe o valor.");
    if (desc.trim().length < 2) return toast.error("Escreva uma descrição curta.");
    if (kind === "despesa" && !cat) return toast.error("Escolha a categoria.");
    setSaving(true);
    try {
      const attachment_path = file ? await uploadFinanceFile(file) : existing?.attachment_path ?? null;
      await saveEntry({
        id: existing && edit?.kind === kind ? existing.id : undefined,
        kind, description: desc, amount: v, date, method, category_id: cat, paid, notes, attachment_path,
      });
      // Mudou de despesa para entrada (ou o contrário): apaga o antigo.
      if (existing && edit?.kind !== kind) await deleteEntry(edit!.kind, existing.id);
      await refresh();
      toast.success(kind === "despesa" ? `Despesa de ${brl(v)} lançada.` : `Entrada de ${brl(v)} lançada.`);
      onClose();
    } catch (e) {
      toast.error(dbError(e, "Não foi possível salvar."));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!existing || !edit) return;
    if (!confirmDel) { setConfirmDel(true); setTimeout(() => setConfirmDel(false), 4000); return; }
    setSaving(true);
    try {
      await deleteEntry(edit.kind, existing.id);
      await refresh();
      toast.success("Lançamento apagado.");
      onClose();
    } catch (e) {
      toast.error(dbError(e));
    } finally {
      setSaving(false);
    }
  }

  async function openAttachment() {
    if (!existing?.attachment_path) return;
    const url = await financeFileUrl(existing.attachment_path);
    if (url) window.open(url, "_blank", "noopener");
  }

  return (
    <Dialog open={!!edit} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <div>
          <DialogTitle>{existing ? "Editar lançamento" : kind === "despesa" ? "Nova despesa" : "Nova entrada"}</DialogTitle>
          <DialogDescription className="mt-1">
            {kind === "despesa" ? "Contas, compras, funcionários, manutenção…" : "Dinheiro que entrou e não é pagamento de reserva. Pagamentos de reserva se lançam na ficha da reserva."}
          </DialogDescription>
        </div>

        <div className="glass relative isolate grid grid-cols-2 rounded-full p-1">
          {(["despesa", "entrada"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={cn("relative flex h-10 items-center justify-center gap-1.5 rounded-full text-[14px] font-semibold", kind === k ? "text-ink" : "text-foreground/70")}>
              {kind === k && <motion.span layoutId="entry-kind" className="glass-gold absolute inset-0 z-0 rounded-full" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              <span className="relative z-10 flex items-center gap-1.5">
                {k === "despesa" ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownLeft className="h-4 w-4" />}
                {k === "despesa" ? "Despesa" : "Entrada"}
              </span>
            </button>
          ))}
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label mb-2 block">Valor</span>
              <MoneyInput value={amount} onChange={setAmount} autoFocus={!existing} />
            </label>
            <label className="block">
              <span className="label mb-2 block">Data</span>
              <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
          <label className="block">
            <span className="label mb-2 block">Descrição</span>
            <input className="field" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={kind === "despesa" ? "Ex.: Produtos de limpeza" : "Ex.: Venda de cadeiras usadas"} />
          </label>

          {kind === "despesa" && (
            <div>
              <span className="label mb-2 block">Categoria</span>
              <CategoryPicker categories={categories} value={cat} onChange={setCat} />
            </div>
          )}

          <div>
            <span className="label mb-2 block">Forma</span>
            <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
              {METHODS.map((m) => <button key={m.id} type="button" className={chip(method === m.id)} onClick={() => setMethod(m.id)}>{m.label}</button>)}
            </div>
          </div>

          {kind === "despesa" && (
            <label className="flex items-center justify-between gap-3 rounded-2xl border border-border px-4 py-3">
              <span>
                <span className="block text-[14.5px] font-semibold">Já foi paga</span>
                <span className="block text-[12.5px] text-muted-foreground">Desligue para uma conta a pagar (entra em “A pagar”).</span>
              </span>
              <Switch checked={paid} onCheckedChange={setPaid} />
            </label>
          )}

          <div className="flex gap-2">
            <label className="flex flex-1 cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-3 text-[14px] hover:border-gold/50">
              <Paperclip className="h-4 w-4 shrink-0 text-gold-soft" />
              <span className="flex-1 truncate">{file ? file.name : existing?.attachment_path ? "Trocar anexo" : "Anexar nota ou recibo (opcional)"}</span>
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            {existing?.attachment_path && !file && (
              <Button type="button" variant="outline" className="h-auto" onClick={openAttachment}><ExternalLink /> Ver</Button>
            )}
          </div>

          <label className="block">
            <span className="label mb-2 block">Observação</span>
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" />
          </label>
        </div>

        <div className="flex gap-2">
          {existing && (
            <Button variant="ghost" onClick={remove} disabled={saving} className="text-muted-foreground hover:text-destructive">
              <Trash2 /> {confirmDel ? "Toque de novo" : "Apagar"}
            </Button>
          )}
          <Button onClick={save} disabled={saving} size="lg" className="flex-1">
            {saving && <Loader2 className="animate-spin" />} Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
