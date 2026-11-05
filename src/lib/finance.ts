import { addDays } from "@/data/actions";
import type { ReservationRow, Settings } from "@/lib/types";

/** Primeiro e último dia do mês "AAAA-MM". */
export function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 15);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** Prazo do restante: data própria da reserva ou "evento − dias" de Configurações (padrão 7). */
export function dueDate(r: Pick<ReservationRow, "remaining_due_date" | "event_date">, s?: Pick<Settings, "remaining_due_days"> | null) {
  return r.remaining_due_date ?? addDays(r.event_date, -(s?.remaining_due_days ?? 7));
}

export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + "T12:00:00").getTime() - new Date(a + "T12:00:00").getTime()) / 86_400_000);

export type ReceivableGroup = "atrasado" | "semana" | "depois";

export interface Receivable {
  r: ReservationRow;
  due: string;
  /** dias até o prazo (negativo = atrasado) */
  days: number;
  group: ReceivableGroup;
}

/** Reservas confirmadas que ainda têm valor a receber, com o prazo calculado. */
export function receivables(rows: ReservationRow[] | undefined, s: Settings | undefined, today: string) {
  const known: Receivable[] = [];
  let unknownCount = 0;
  let unknownTotal = 0;
  for (const r of rows ?? []) {
    if (r.status !== "reservada" || !r.remaining || r.remaining <= 0) continue;
    if (r.payment_status === "nao_informado") {
      if (r.event_date >= today) { unknownCount++; unknownTotal += r.remaining; }
      continue;
    }
    const due = dueDate(r, s);
    const days = daysBetween(today, due);
    known.push({ r, due, days, group: days < 0 ? "atrasado" : days <= 7 ? "semana" : "depois" });
  }
  known.sort((a, b) => a.due.localeCompare(b.due));
  return { list: known, unknownCount, unknownTotal };
}
