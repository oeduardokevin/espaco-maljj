import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Booking, BookingKind, PayMethod } from "./agendaData";
import type { Fee } from "./escolinhaData";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type ExpenseMethod = PayMethod | "boleto";
export interface Expense {
  id: string; date: string; description: string; category: string; amount: number; payment_method: ExpenseMethod | null; notes: string | null;
}
export const EXPENSE_CATEGORIES = ["Manutenção", "Energia", "Água", "Funcionários", "Material", "Aluguel", "Outros"];

/** Uma entrada de dinheiro, venha de reserva ou de mensalidade. */
export interface Income {
  id: string;
  date: string;          // dia em que entrou
  amount: number;
  source: BookingKind | "mensalidade";
  method: PayMethod | null;
  who: string;
}

/** Algo que já devia ter sido pago. */
export interface Receivable {
  id: string;
  kind: "reserva" | "mensalidade";
  date: string;          // data do jogo ou vencimento
  amount: number;
  who: string;
  phone: string | null;
  label: string;         // "Avulso · 20h" / "Vôlei Quarta 18h"
  booking?: Booking;
  fee?: Fee;
}

const monthEnd = (first: string) => { const d = new Date(first + "T12:00:00"); d.setMonth(d.getMonth() + 1); d.setDate(0); return d.toLocaleDateString("en-CA"); };
const N = (v: unknown) => Number(v ?? 0);

export const financeKeys = {
  all: ["arena", "finance"] as const,
  month: (m: string) => ["arena", "finance", "month", m] as const,
  receivables: ["arena", "finance", "receivables"] as const,
};

export function useFinanceMonth(first: string) {
  return useQuery({
    queryKey: financeKeys.month(first),
    queryFn: async () => {
      const last = monthEnd(first);
      await db.rpc("arena_generate_fees", { p_month: first });
      const [paidB, paidF, exp, monthB, monthF] = await Promise.all([
        db.from("arena_bookings").select("id, price, paid_amount, payment_status, payment_method, kind, title, paid_at, client:arena_clients(name)")
          .in("payment_status", ["pago", "parcial"]).gte("paid_at", first).lte("paid_at", last),
        db.from("arena_fees").select("id, amount, paid_at, payment_method, student:arena_students(name)")
          .eq("status", "pago").gte("paid_at", first).lte("paid_at", last),
        db.from("arena_expenses").select("*").gte("date", first).lte("date", last).order("date", { ascending: false }),
        db.from("arena_bookings").select("price, payment_status, kind").eq("status", "ativa").gte("date", first).lte("date", last),
        db.from("arena_fees").select("amount, status").eq("ref_month", first),
      ]);
      for (const r of [paidB, paidF, exp, monthB, monthF]) if (r.error) throw r.error;
      const incomes: Income[] = [
        ...(paidB.data ?? []).map((b: Record<string, unknown> & { client?: { name: string } | null }) => ({
          id: String(b.id), date: String(b.paid_at), source: b.kind as BookingKind, method: (b.payment_method as PayMethod) ?? null,
          amount: b.payment_status === "pago" ? N(b.price) : N(b.paid_amount),
          who: (b.title as string) || b.client?.name || "Reserva",
        })),
        ...(paidF.data ?? []).map((f: Record<string, unknown> & { student?: { name: string } | null }) => ({
          id: String(f.id), date: String(f.paid_at), source: "mensalidade" as const, method: (f.payment_method as PayMethod) ?? null,
          amount: N(f.amount), who: f.student?.name || "Aluno",
        })),
      ];
      const expenses: Expense[] = (exp.data ?? []).map((e: Expense) => ({ ...e, amount: N(e.amount) }));
      const expected =
        (monthB.data ?? []).filter((b: { payment_status: string }) => b.payment_status !== "isento").reduce((s: number, b: { price: unknown }) => s + N(b.price), 0) +
        (monthF.data ?? []).filter((f: { status: string }) => f.status !== "isento").reduce((s: number, f: { amount: unknown }) => s + N(f.amount), 0);
      return { incomes, expenses, expected, last };
    },
    staleTime: 30_000,
  });
}

export function useReceivables() {
  return useQuery({
    queryKey: financeKeys.receivables,
    queryFn: async (): Promise<Receivable[]> => {
      const today = new Date().toLocaleDateString("en-CA");
      const [b, f] = await Promise.all([
        db.from("arena_bookings").select("*, client:arena_clients(id, name, phone)").eq("status", "ativa")
          .in("payment_status", ["pendente", "parcial"]).lte("date", today).order("date"),
        db.from("arena_fees").select("*, student:arena_students(id, name, phone, guardian_name, guardian_phone), class:arena_classes(id, name)")
          .eq("status", "pendente").lte("due_date", today).order("due_date"),
      ]);
      if (b.error) throw b.error;
      if (f.error) throw f.error;
      const items: Receivable[] = [
        ...(b.data ?? []).map((x: Booking) => {
          const bk = { ...x, price: N(x.price), paid_amount: N(x.paid_amount) };
          return {
            id: `b:${bk.id}`, kind: "reserva" as const, date: bk.date, amount: Math.max(0, bk.price - bk.paid_amount),
            who: bk.title || bk.client?.name || "Reserva", phone: bk.client?.phone ?? null,
            label: `${bk.kind === "mensalista" ? "Mensalista" : bk.kind === "evento" ? "Evento" : "Avulso"} · ${bk.start_time.slice(0, 5).replace(":00", "h")}`,
            booking: bk,
          };
        }),
        ...(f.data ?? []).map((x: Fee) => ({
          id: `f:${x.id}`, kind: "mensalidade" as const, date: x.due_date, amount: N(x.amount),
          who: x.student?.name || "Aluno", phone: x.student?.guardian_phone || x.student?.phone || null,
          label: x.class?.name ?? "Mensalidade", fee: { ...x, amount: N(x.amount) },
        })),
      ];
      return items.sort((a, z) => a.date.localeCompare(z.date));
    },
    staleTime: 30_000,
  });
}

function useInv() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: financeKeys.all });
    void qc.invalidateQueries({ queryKey: ["arena", "bookings"] });
    void qc.invalidateQueries({ queryKey: ["arena", "booking"] });
    void qc.invalidateQueries({ queryKey: ["arena", "balances"] });
    void qc.invalidateQueries({ queryKey: ["arena", "school"] });
  };
}

/** "Recebi": quita a reserva ou a mensalidade na forma escolhida. */
export function useReceive() {
  const inv = useInv();
  return useMutation({
    mutationFn: async ({ item, method }: { item: Receivable; method: PayMethod }) => {
      if (item.booking) {
        const { error } = await db.from("arena_bookings").update({ payment_status: "pago", paid_amount: item.booking.price, payment_method: method }).eq("id", item.booking.id);
        if (error) throw error;
      } else if (item.fee) {
        const { error } = await db.from("arena_fees").update({ status: "pago", paid_at: new Date().toLocaleDateString("en-CA"), payment_method: method }).eq("id", item.fee.id);
        if (error) throw error;
      }
    },
    onSuccess: inv,
  });
}

export function useSaveExpense() {
  const inv = useInv();
  return useMutation({
    mutationFn: async (e: Omit<Expense, "id"> & { id?: string }) => {
      const { id, ...payload } = e;
      const { error } = id ? await db.from("arena_expenses").update(payload).eq("id", id) : await db.from("arena_expenses").insert(payload);
      if (error) throw error;
    },
    onSuccess: inv,
  });
}

export function useDeleteExpense() {
  const inv = useInv();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("arena_expenses").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: inv,
  });
}

export const daysAgo = (iso: string) => {
  const t = new Date(new Date().toLocaleDateString("en-CA") + "T12:00:00").getTime();
  return Math.round((t - new Date(iso + "T12:00:00").getTime()) / 86400000);
};
