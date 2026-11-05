import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Loader2, Lock, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { blockDates, dbError, unblockDate, updateBlockReason } from "@/data/actions";
import { dateBR, dateLong } from "@/lib/format";
import { todayISO } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { Block } from "@/lib/types";

const REASONS = ["Manutenção", "Limpeza pesada", "Dedetização", "Uso da família", "Evento particular", "Reforma"];

/**
 * Bloquear dias (com motivo obrigatório) ou editar/desbloquear um bloqueio.
 * Dia bloqueado some do site e não aceita reserva.
 */
export function BlockDialog({
  open, onOpenChange, date, block,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Dia sugerido para um bloqueio novo. */
  date?: string | null;
  /** Bloqueio existente (editar motivo / desbloquear). */
  block?: Block | null;
}) {
  const qc = useQueryClient();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"salvar" | "remover" | null>(null);

  useEffect(() => {
    if (!open) return;
    const d = block?.date ?? date ?? todayISO();
    setFrom(d); setTo(d);
    setReason(block?.reason ?? "");
  }, [open, date, block]);

  const refresh = () => Promise.all(["calendar", "reservations"].map((k) => qc.invalidateQueries({ queryKey: [k] })));

  async function save() {
    if (!reason.trim()) return toast.error("Escreva o motivo do bloqueio.");
    setBusy("salvar");
    try {
      if (block) {
        await updateBlockReason(block.id, reason);
        toast.success("Motivo atualizado.");
      } else {
        if (!from || !to || to < from) { setBusy(null); return toast.error("Confira as datas."); }
        const { blocked, skipped } = await blockDates(from, to, reason);
        if (blocked.length === 0) toast.error("Nenhum dia bloqueado: todos já têm reserva ou bloqueio.");
        else toast.success(
          `${blocked.length === 1 ? "Dia bloqueado" : `${blocked.length} dias bloqueados`}` +
          (skipped.length ? ` · ${skipped.length} pulado${skipped.length > 1 ? "s" : ""} (já tinha${skipped.length > 1 ? "m" : ""} reserva ou bloqueio)` : ""),
        );
      }
      await refresh();
      onOpenChange(false);
    } catch (e) {
      toast.error(dbError(e));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!block) return;
    setBusy("remover");
    try {
      await unblockDate(block.id);
      await refresh();
      toast.success("Data liberada para reservas.");
      onOpenChange(false);
    } catch (e) {
      toast.error(dbError(e));
    } finally {
      setBusy(null);
    }
  }

  const multi = !block && to > from;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-tint/[0.07]"><Lock className="h-5 w-5" /></div>
          <div className="min-w-0">
            <DialogTitle>{block ? "Data bloqueada" : "Bloquear data"}</DialogTitle>
            <DialogDescription className="mt-0.5">
              {block ? dateLong(block.date) : "O dia some do site e não aceita reserva até ser liberado."}
            </DialogDescription>
          </div>
        </div>

        {!block && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label mb-2 block">De</span>
              <input type="date" className="field" value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} />
            </label>
            <label className="block">
              <span className="label mb-2 block">Até</span>
              <input type="date" className="field" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </label>
            {multi && <p className="col-span-2 -mt-1 text-[12.5px] text-muted-foreground">Bloqueia de {dateBR(from)} a {dateBR(to)}. Dias com reserva são pulados.</p>}
          </div>
        )}

        <div>
          <span className="label mb-2 block">Motivo</span>
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {REASONS.map((r) => (
              <motion.button
                key={r}
                whileTap={{ scale: 0.95 }}
                onClick={() => setReason(r)}
                className={cn("rounded-full border px-3 py-1.5 text-[12.5px] font-semibold duration-150", reason === r ? "border-gold/60 bg-gold/15 text-gold-soft" : "border-border bg-tint/[0.03] hover:border-gold/40")}
              >
                {r}
              </motion.button>
            ))}
          </div>
          <input className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: troca do piso da área da piscina" maxLength={140} />
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {block && (
            <Button variant="ghost" onClick={remove} disabled={!!busy} className="h-11 text-destructive hover:bg-destructive/10 hover:text-destructive sm:mr-auto">
              {busy === "remover" ? <Loader2 className="animate-spin" /> : <Trash2 />} Desbloquear
            </Button>
          )}
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="h-11">Cancelar</Button>
          <Button onClick={save} disabled={!!busy} className="h-11 sm:min-w-[150px]">
            {busy === "salvar" && <Loader2 className="animate-spin" />} {block ? "Salvar motivo" : multi ? "Bloquear dias" : "Bloquear dia"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
