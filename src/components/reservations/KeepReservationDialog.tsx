import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { dbError, resolveConflict } from "@/data/actions";
import { brl, periodShort } from "@/lib/format";
import { STAGE, stageClass, baseStage } from "@/lib/stage";
import { cn } from "@/lib/utils";
import type { ReservationRow } from "@/lib/types";

type Res = { id: string; client_name: string; event_date: string; event_date_end: string | null };
type Other = Res & { status: ReservationRow["status"]; payment_status: ReservationRow["payment_status"]; stage: string | null; contract_status: string | null; total_value: number | null; paid_total: number; source: string };

/** Conflito de data: confirma qual reserva fica e cancela as outras do mesmo dia. */
export function KeepReservationDialog({ reservation, open, onOpenChange, onDone }: {
  reservation: Res | null; open: boolean; onOpenChange: (o: boolean) => void; onDone?: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const r = reservation;
  const end = r ? r.event_date_end ?? r.event_date : "";

  const { data: others, isLoading } = useQuery({
    queryKey: ["conflict-others", r?.id],
    enabled: open && !!r,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reservation_overview")
        .select("id, client_name, event_date, event_date_end, status, payment_status, stage, contract_status, total_value, paid_total, source")
        .neq("status", "cancelada").neq("id", r!.id).lte("event_date", end).order("event_date");
      if (error) throw error;
      // fim da outra reserva >= início desta (o filtro em coalesce é feito aqui)
      return ((data ?? []) as Other[]).filter((o) => (o.event_date_end ?? o.event_date) >= r!.event_date);
    },
  });

  async function confirm() {
    if (!r) return;
    setBusy(true);
    try {
      const n = await resolveConflict(r.id);
      await Promise.all(["calendar", "reservations", "reservation", "reservation-extras", "contracts", "client-res", "finance", "conflict-others"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast.success(n ? `Pronto: ficou a reserva de ${r.client_name}. ${n === 1 ? "A outra foi cancelada" : `As outras ${n} foram canceladas`}.` : "Não havia outra reserva nesse dia.");
      onOpenChange(false);
      onDone?.();
    } catch (e) {
      toast.error(dbError(e));
    } finally {
      setBusy(false);
    }
  }

  const paidOthers = (others ?? []).filter((o) => Number(o.paid_total) > 0);

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>Manter esta reserva?</DialogTitle>
        <DialogDescription className="-mt-3">
          {r && <>Fica a reserva de <b className="text-foreground">{r.client_name}</b> em {periodShort(r.event_date, r.event_date_end)}. As outras do mesmo dia serão canceladas e a data deixa de aparecer em vermelho.</>}
        </DialogDescription>

        <div className="space-y-2">
          {r && (
            <div className="flex items-center gap-3 rounded-2xl border border-success/35 bg-success/[0.07] px-4 py-3">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14.5px] font-bold">{r.client_name}</p>
                <p className="text-[12.5px] text-muted-foreground">Fica</p>
              </div>
            </div>
          )}
          {isLoading && <div className="skeleton h-14" />}
          {(others ?? []).map((o) => {
            const k = baseStage(o);
            return (
              <div key={o.id} className="flex items-center gap-3 rounded-2xl border border-destructive/25 bg-destructive/[0.05] px-4 py-3">
                <XCircle className="h-5 w-5 shrink-0 text-destructive" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14.5px] font-semibold line-through decoration-destructive/50">{o.client_name}</p>
                  <p className="text-[12.5px] text-muted-foreground">
                    {periodShort(o.event_date, o.event_date_end)} · {o.total_value == null ? "sem valor" : brl(o.total_value)}
                    {Number(o.paid_total) > 0 && <> · <b className="text-warning">já pagou {brl(o.paid_total)}</b></>}
                  </p>
                </div>
                <span className={cn("st-chip shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold", stageClass(k))}>{STAGE[k].short}</span>
              </div>
            );
          })}
          {!isLoading && others?.length === 0 && <p className="text-[13.5px] text-muted-foreground">Não há outra reserva ativa nesse período.</p>}
          {paidOthers.length > 0 && (
            <div className="flex items-start gap-2 rounded-2xl border border-warning/35 bg-warning/[0.08] px-3 py-2.5 text-[13px]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span>{paidOthers.length === 1 ? "Uma das reservas canceladas já tem pagamento." : "Algumas reservas canceladas já têm pagamento."} Combine a devolução ou a troca de data com a cliente.</span>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Voltar</Button>
          <Button variant="destructive" onClick={confirm} disabled={busy || isLoading || !others?.length}>
            {busy && <Loader2 className="animate-spin" />} Manter e cancelar {others && others.length > 1 ? `as outras ${others.length}` : "a outra"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
