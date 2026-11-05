import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { addExpenseCategory } from "@/data/financeActions";
import { dbError } from "@/data/actions";
import type { ExpenseCategory, FinanceMethod } from "@/lib/types";
import { cn } from "@/lib/utils";

export const METHODS: { id: FinanceMethod; label: string }[] = [
  { id: "pix", label: "Pix" },
  { id: "dinheiro", label: "Dinheiro" },
  { id: "cartao", label: "Cartão" },
  { id: "boleto", label: "Boleto" },
  { id: "transferencia", label: "Transferência" },
];

export const chip = (active: boolean, small = false) =>
  cn(
    "shrink-0 rounded-full border font-semibold transition-colors",
    small ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-[14px]",
    active ? "pill-active text-gold-soft" : "border-border text-foreground/75 hover:bg-tint/[0.05]",
  );

/** Escolha da categoria (com "+ Nova"). */
export function CategoryPicker({
  categories, value, onChange, small,
}: { categories: ExpenseCategory[] | undefined; value: string | null; onChange: (id: string) => void; small?: boolean }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    try {
      const id = await addExpenseCategory(name);
      await qc.invalidateQueries({ queryKey: ["expense-categories"] });
      onChange(id);
      setAdding(false); setName("");
    } catch (e) {
      toast.error(dbError(e, "Não foi possível criar a categoria."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {(categories ?? []).map((c) => (
        <button key={c.id} type="button" className={chip(value === c.id, small)} onClick={() => onChange(c.id)}>{c.name}</button>
      ))}
      {adding ? (
        <div className="flex items-center gap-1.5">
          <input
            autoFocus
            className={cn("field rounded-full", small ? "h-8 w-40 px-3 text-[13px]" : "h-10 w-44")}
            placeholder="Nova categoria"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } if (e.key === "Escape") setAdding(false); }}
          />
          <button type="button" onClick={add} disabled={busy || name.trim().length < 2} className={chip(true, small)}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Criar"}
          </button>
        </div>
      ) : (
        <button type="button" className={cn(chip(false, small), "border-dashed")} onClick={() => setAdding(true)}>
          <Plus className="-ml-1 mr-0.5 inline h-3.5 w-3.5" /> Nova
        </button>
      )}
    </div>
  );
}
