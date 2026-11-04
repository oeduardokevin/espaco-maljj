import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { PageHeader } from "@/components/layout/PageHeader";
import { cn } from "@/lib/utils";
import { todayISO } from "@/lib/dates";

const WEEK = ["D", "S", "T", "Q", "Q", "S", "S"];

export default function Agenda() {
  const today = todayISO();
  const [cursor, setCursor] = useState(() => startOfMonth(new Date(today + "T12:00:00")));
  const [dir, setDir] = useState(0);

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end });
  }, [cursor]);

  const go = (n: number) => { setDir(n); setCursor((c) => addMonths(c, n)); };
  const raw = format(cursor, "MMMM 'de' yyyy", { locale: ptBR });
  const title = raw.charAt(0).toUpperCase() + raw.slice(1);

  return (
    <>
      <PageHeader title="Agenda" subtitle="Reservas, pacotes e dias de manutenção" />

      <div className="glass rounded-[28px] p-4 sm:p-6">
        <div className="mb-5 flex items-center justify-between">
          <button onClick={() => go(-1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/[0.06]" aria-label="Mês anterior">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={title}
              initial={{ opacity: 0, y: dir >= 0 ? 8 : -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: dir >= 0 ? -8 : 8 }}
              transition={{ duration: 0.25 }}
              className="font-display text-[26px] tracking-wide"
            >
              {title}
            </motion.p>
          </AnimatePresence>
          <button onClick={() => go(1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/[0.06]" aria-label="Próximo mês">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEK.map((w, i) => (
            <span key={i} className="label pb-2">{w}</span>
          ))}
          {days.map((d) => {
            const iso = format(d, "yyyy-MM-dd");
            const inMonth = isSameMonth(d, cursor);
            const isToday = iso === today;
            const weekend = d.getDay() === 0 || d.getDay() === 6;
            return (
              <div
                key={iso}
                className={cn(
                  "relative grid aspect-square place-items-center rounded-2xl text-[15px] tabular transition-colors",
                  !inMonth && "opacity-25",
                  isToday ? "glass-gold font-semibold" : "hover:bg-white/[0.05]",
                  !isToday && weekend && inMonth && "text-gold-soft/90",
                )}
              >
                {format(d, "d")}
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-gold" /> Reservado</span>
          <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-warning" /> Aguardando sinal</span>
          <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-white/40" /> Manutenção</span>
        </div>
      </div>
      <p className="mt-4 text-center text-sm text-muted-foreground">As reservas aparecem no calendário depois da importação (etapa 2).</p>
    </>
  );
}
