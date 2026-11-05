import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sharedRequest } from "@/lib/sharedRequest";
import type { Block, Client, Contract, ContractTemplate, Expense, ExpenseCategory, Holiday, Income, Payment, PaymentWithClient, Receipt, ReservationRow, Settings } from "@/lib/types";
import { monthRange } from "@/lib/finance";

const RES_COLS =
  "id, client_id, client_name, client_phone, client_email, client_cpf, event_date, event_date_end, kind, time_slot, " +
  "addon_gas, addon_fliperama, base_value, addons_value, total_value, deposit_percent, status, payment_status, " +
  "source, notes, remaining_due_date, hold_until, paid_total, remaining, conflicts, created_at, contract_status, stage";

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []) as T;
}

/** Reservas (não canceladas) que tocam o intervalo [from, to]. */
export async function fetchReservations(from: string, to: string): Promise<ReservationRow[]> {
  return sharedRequest(`res:${from}:${to}`, async () =>
    must(
      await supabase
        .from("reservation_overview")
        .select(RES_COLS)
        .neq("status", "cancelada")
        .lte("event_date", to)
        .or(`event_date.gte.${from},event_date_end.gte.${from}`)
        .order("event_date"),
    ) as unknown as ReservationRow[],
  );
}

export async function fetchBlocks(from: string, to: string): Promise<Block[]> {
  return sharedRequest(`blk:${from}:${to}`, async () =>
    must(await supabase.from("blocks").select("id, date, reason, source").gte("date", from).lte("date", to).order("date")) as Block[],
  );
}

export async function fetchHolidays(from: string, to: string): Promise<Holiday[]> {
  return sharedRequest(`hol:${from}:${to}`, async () =>
    must(
      await supabase.from("holidays").select("id, date, name, scope, active, auto").gte("date", from).lte("date", to).order("date"),
    ) as Holiday[],
  );
}

export async function fetchSettings(): Promise<Settings> {
  return sharedRequest("settings", async () => {
    const { data, error } = await supabase.from("settings").select("*").eq("id", 1).single();
    if (error) throw new Error(error.message);
    return data as Settings;
  });
}

export async function fetchClients(): Promise<Client[]> {
  return sharedRequest("clients", async () =>
    must(await supabase.from("clients").select("*").order("name")) as Client[],
  );
}

export async function fetchClientReservations(clientId: string): Promise<ReservationRow[]> {
  return sharedRequest(`client-res:${clientId}`, async () =>
    must(
      await supabase.from("reservation_overview").select(RES_COLS).eq("client_id", clientId).order("event_date", { ascending: false }),
    ) as unknown as ReservationRow[],
  );
}

export async function fetchAllActiveReservations(): Promise<ReservationRow[]> {
  return sharedRequest("res:all", async () =>
    must(await supabase.from("reservation_overview").select(RES_COLS).neq("status", "cancelada").order("event_date")) as unknown as ReservationRow[],
  );
}

/* ── Hooks (React Query) ─────────────────────────────────────────────── */
export const useSettings = () => useQuery({ queryKey: ["settings"], queryFn: fetchSettings });
export const useClients = () => useQuery({ queryKey: ["clients"], queryFn: fetchClients });
export const useAllReservations = () => useQuery({ queryKey: ["reservations", "all"], queryFn: fetchAllActiveReservations });

export function useCalendarData(from: string, to: string) {
  return useQuery({
    queryKey: ["calendar", from, to],
    queryFn: async () => {
      const [reservations, blocks, holidays] = await Promise.all([
        fetchReservations(from, to),
        fetchBlocks(from, to),
        fetchHolidays(from, to),
      ]);
      return { reservations, blocks, holidays };
    },
    placeholderData: (prev) => prev,
  });
}

/* ── Etapa 4: contratos, pagamentos e comprovantes ───────────────────── */

export interface ContractListRow extends Contract {
  reservation: {
    id: string; event_date: string; event_date_end: string | null; kind: string; status: string; time_slot: string | null;
    total_value: number | null; payment_status: string; source: string;
    payments: { amount: number }[];
    client: { name: string; phone: string | null } | null;
  } | null;
}

export async function fetchReservationExtras(reservationId: string) {
  const [contract, payments, receipts, res] = await Promise.all([
    supabase.from("contracts").select("*").eq("reservation_id", reservationId).neq("status", "cancelado").maybeSingle(),
    supabase.from("payments").select("*").eq("reservation_id", reservationId).order("paid_at"),
    supabase.from("receipts").select("*").eq("reservation_id", reservationId).order("created_at", { ascending: false }),
    supabase.from("reservations").select("deposit_method").eq("id", reservationId).maybeSingle(),
  ]);
  if (contract.error) throw new Error(contract.error.message);
  return {
    depositMethod: ((res.data as { deposit_method: "pix" | "dinheiro" | null } | null)?.deposit_method) ?? null,
    contract: (contract.data as Contract | null) ?? null,
    payments: (payments.data as Payment[]) ?? [],
    receipts: (receipts.data as Receipt[]) ?? [],
  };
}

export async function fetchReservationById(id: string): Promise<ReservationRow | null> {
  const { data, error } = await supabase.from("reservation_overview").select(RES_COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as unknown as ReservationRow) ?? null;
}

export async function fetchContracts(): Promise<ContractListRow[]> {
  return sharedRequest("contracts", async () =>
    must(
      await supabase
        .from("contracts")
        .select("*, reservation:reservations(id, event_date, event_date_end, kind, status, time_slot, total_value, payment_status, source, payments(amount), client:clients(name, phone))")
        .order("created_at", { ascending: false }),
    ) as unknown as ContractListRow[],
  );
}

export async function fetchPendingReceipts() {
  return sharedRequest("receipts:pending", async () =>
    must(
      await supabase
        .from("receipts")
        .select("*, reservation:reservations(id, event_date, client:clients(name))")
        .eq("status", "pendente")
        .order("created_at"),
    ) as unknown as (Receipt & { reservation: { id: string; event_date: string; client: { name: string } | null } | null })[],
  );
}

export async function fetchActiveTemplate(): Promise<ContractTemplate | null> {
  const { data, error } = await supabase.from("contract_templates").select("id, name, body, active, updated_at").eq("active", true).maybeSingle();
  if (error) throw new Error(error.message);
  return data as ContractTemplate | null;
}

export const useReservationExtras = (id?: string | null) =>
  useQuery({ queryKey: ["reservation-extras", id], queryFn: () => fetchReservationExtras(id!), enabled: !!id });
export const useContracts = () => useQuery({ queryKey: ["contracts"], queryFn: fetchContracts });
export const usePendingReceipts = () => useQuery({ queryKey: ["receipts", "pending"], queryFn: fetchPendingReceipts });
export const useActiveTemplate = () => useQuery({ queryKey: ["template", "active"], queryFn: fetchActiveTemplate });

export interface GoogleStatus {
  status: "conectado" | "desconectado" | "erro";
  email: string | null;
  connected_at: string | null;
  last_sync_at: string | null;
  last_error: string | null;
  has_calendar: boolean;
  /** Drive liberado (backup no Google Drive). */
  drive: boolean;
  pending: number;
  failed: number;
}

/** Situação da conexão com o Google Agenda (sem tokens). Atualiza sozinha enquanto há fila. */
export const useGoogleStatus = (fast = false) =>
  useQuery({
    queryKey: ["google-status"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("google_status");
      if (error) throw new Error(error.message);
      return data as GoogleStatus;
    },
    refetchInterval: (q) => ((q.state.data as GoogleStatus | undefined)?.pending ? 4000 : fast ? 15000 : 60000),
    staleTime: 3000,
  });

/* ── Financeiro ───────────────────────────────────────────────────────── */
export interface FinanceMonth {
  payments: PaymentWithClient[];
  expenses: Expense[];
  incomes: Income[];
}

export async function fetchFinance(from: string, to: string): Promise<FinanceMonth> {
  const [p, e, i] = await Promise.all([
    supabase
      .from("payments")
      .select("id, reservation_id, amount, paid_at, kind, method, receipt_path, notes, created_at, reservation:reservations(id, event_date, client:clients(name))")
      .gte("paid_at", from).lte("paid_at", to).order("paid_at", { ascending: false }),
    supabase.from("expenses").select("*").gte("date", from).lte("date", to).order("date", { ascending: false }),
    supabase.from("incomes").select("*").gte("date", from).lte("date", to).order("date", { ascending: false }),
  ]);
  return {
    payments: must(p) as unknown as PaymentWithClient[],
    expenses: must(e) as Expense[],
    incomes: must(i) as Income[],
  };
}

export const useFinanceMonth = (ym: string) => {
  const { from, to } = monthRange(ym);
  return useQuery({ queryKey: ["finance", from, to], queryFn: () => fetchFinance(from, to) });
};

export const useExpenseCategories = () =>
  useQuery({
    queryKey: ["expense-categories"],
    queryFn: async () => must(await supabase.from("expense_categories").select("id, name, sort").order("sort").order("name")) as ExpenseCategory[],
    staleTime: 5 * 60_000,
  });

export interface BackupRun {
  id: string;
  created_at: string;
  trigger: "auto" | "manual";
  status: "rodando" | "ok" | "parcial" | "erro";
  storage_prefix: string | null;
  drive_folder_url: string | null;
  files: { name: string; size: number; drive: boolean }[];
  counts: Record<string, number> | null;
  error: string | null;
}

export const useBackups = () =>
  useQuery({
    queryKey: ["backups"],
    queryFn: async () => must(await supabase.from("backups").select("*").order("created_at", { ascending: false }).limit(12)) as BackupRun[],
    refetchInterval: (q) => ((q.state.data as BackupRun[] | undefined)?.some((b) => b.status === "rodando") ? 3000 : false),
  });

/* ── Avisos (sino) ───────────────────────────────────────────────────── */
export interface AppNotification {
  id: string;
  created_at: string;
  kind: string;
  title: string;
  body: string | null;
  url: string | null;
  reservation_id: string | null;
  read_by: string[];
}

export const useNotifications = () =>
  useQuery({
    queryKey: ["notifications"],
    queryFn: async () =>
      must(await supabase.from("notifications").select("id, created_at, kind, title, body, url, reservation_id, read_by")
        .order("created_at", { ascending: false }).limit(50)) as AppNotification[],
    refetchInterval: 60_000,
    staleTime: 15_000,
  });

export interface PushDevice { id: string; label: string | null; endpoint: string; created_at: string; last_ok_at: string | null }
export const usePushDevices = () =>
  useQuery({
    queryKey: ["push-devices"],
    queryFn: async () => must(await supabase.from("push_subscriptions").select("id, label, endpoint, created_at, last_ok_at").order("created_at", { ascending: false })) as PushDevice[],
  });
