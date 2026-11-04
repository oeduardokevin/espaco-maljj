import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sharedRequest } from "@/lib/sharedRequest";
import type { Block, Client, Holiday, ReservationRow, Settings } from "@/lib/types";

const RES_COLS =
  "id, client_id, client_name, client_phone, client_email, client_cpf, event_date, event_date_end, kind, time_slot, " +
  "addon_gas, addon_fliperama, base_value, addons_value, total_value, deposit_percent, status, payment_status, " +
  "source, notes, paid_total, remaining, conflicts, created_at";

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
