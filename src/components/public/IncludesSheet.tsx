import { motion } from "framer-motion";
import { Check, Clock, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AREA_TOTAL, HOURS, INCLUDED } from "@/lib/venueContent";
import { listItem, listParent } from "@/lib/motionPresets";
import { brl, timeSlotLabel } from "@/lib/format";

/** Folha com tudo o que está incluso, os horários e as taxas opcionais. */
export function IncludesSheet({
  open, onOpenChange, slots, capacity, gas, fliperama,
}: { open: boolean; onOpenChange: (o: boolean) => void; slots: string[]; capacity: number; gas?: number; fliperama?: number }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" hideClose>
        <div className="flex items-start justify-between gap-3">
          <div>
            <DialogTitle className="font-display text-[23px] font-semibold">O que está incluso</DialogTitle>
            <DialogDescription className="mt-0.5">{AREA_TOTAL} · até {capacity} convidados · {HOURS} horas de evento</DialogDescription>
          </div>
          <button onClick={() => onOpenChange(false)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-tint/[0.06] hover:bg-tint/[0.1]" aria-label="Fechar"><X className="h-[18px] w-[18px]" /></button>
        </div>

        <motion.ul variants={listParent} initial="hidden" animate={open ? "show" : "hidden"} className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
          {INCLUDED.map((it) => (
            <motion.li key={it} variants={listItem} className="flex items-start gap-2.5 text-[14px]">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success/12 text-success"><Check className="h-3 w-3" strokeWidth={3} /></span>
              {it}
            </motion.li>
          ))}
        </motion.ul>

        <div className="hairline" />

        <div>
          <p className="mb-2.5 flex items-center gap-2 text-[14px] font-bold"><Clock className="h-4 w-4 text-gold-soft" /> Horários ({HOURS}h de evento)</p>
          <div className="grid grid-cols-2 gap-2">
            {slots.map((s) => (
              <div key={s} className="surface rounded-2xl px-3.5 py-2.5 text-[14px] font-semibold">{timeSlotLabel(s)}</div>
            ))}
          </div>
          <p className="mt-2 text-[12.5px] text-muted-foreground">Você escolhe o horário na hora de reservar.</p>
        </div>

        {(gas != null || fliperama != null) && (
          <div className="rounded-2xl border border-gold/30 bg-gold/[0.07] px-4 py-3 text-[13.5px]">
            <p className="font-semibold">Opcionais</p>
            <p className="mt-0.5 text-muted-foreground">
              {gas != null && <>Taxa de gás do fogão industrial: <b className="tabular text-foreground">{brl(gas)}</b>. </>}
              {fliperama != null && <>Fliperama: <b className="tabular text-foreground">{brl(fliperama)}</b>.</>}
            </p>
          </div>
        )}

        <Button onClick={() => onOpenChange(false)} size="lg" className="w-full">Entendi, voltar</Button>
      </DialogContent>
    </Dialog>
  );
}
