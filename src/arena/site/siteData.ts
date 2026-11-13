import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Hours } from "../data";
import { toMin } from "../data";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface SiteInfo {
  name: string; hours: Hours; slot_minutes: number; min_minutes: number; price: number;
  whatsapp: string | null; address: string | null; open: boolean; days_ahead: number; hold_minutes: number;
  court: { name: string; surface: string; covered: boolean; sports: string[] } | null;
  today: string; now: string;
}
export interface Busy { date: string; start_time: string; end_time: string }
export type SiteState = "aguardando" | "conferindo" | "confirmada" | "expirada" | "cancelada";
export interface SiteBooking {
  date: string; start: string; end: string; price: number; name: string; state: SiteState; hold_until: string | null; number: number;
  pix: { key: string | null; type: string | null; holder: string | null; bank: string | null };
  whatsapp: string | null; address: string | null; arena: string;
}

/** Mensagens do banco já vêm em português; erros de rede viram um texto simples. */
export function siteError(e: unknown) {
  const m = (e as { message?: string })?.message ?? "";
  return /fetch|network|Failed/i.test(m) || !m ? "Sem conexão. Confira a internet e tente de novo." : m;
}

export function useSiteInfo() {
  return useQuery({
    queryKey: ["arena-site", "info"],
    queryFn: async (): Promise<SiteInfo> => {
      const { data, error } = await db.rpc("arena_public_info");
      if (error) throw error;
      return { ...data, price: Number(data.price) };
    },
    staleTime: 60_000,
  });
}

export function useBusy(from: string | null, to: string | null) {
  return useQuery({
    queryKey: ["arena-site", "busy", from, to],
    enabled: !!from && !!to,
    queryFn: async (): Promise<Busy[]> => {
      const { data, error } = await db.rpc("arena_public_busy", { p_from: from, p_to: to });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useBook() {
  return useMutation({
    mutationFn: async (p: { date: string; start: string; minutes: number; name: string; phone: string }): Promise<string> => {
      const { data, error } = await db.rpc("arena_public_book", { p_date: p.date, p_start: p.start, p_minutes: p.minutes, p_name: p.name, p_phone: p.phone });
      if (error) throw error;
      return data as string;
    },
  });
}

export function useSiteBooking(token: string | undefined) {
  return useQuery({
    queryKey: ["arena-site", "booking", token],
    enabled: !!token,
    queryFn: async (): Promise<SiteBooking | null> => {
      const { data, error } = await db.rpc("arena_public_booking", { p_token: token });
      if (error) throw error;
      return data ? { ...data, price: Number(data.price) } : null;
    },
    // Enquanto espera a Arena conferir, olha de novo de tempos em tempos.
    refetchInterval: (q) => (q.state.data?.state === "conferindo" || q.state.data?.state === "aguardando" ? 10_000 : false),
    refetchOnWindowFocus: true,
  });
}

export async function sendReceipt(token: string, file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error("Arquivo muito grande (máximo 10 MB).");
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `arena/${token}/${Date.now()}.${ext}`;
  const up = await supabase.storage.from("comprovantes").upload(path, file, { contentType: file.type || undefined });
  if (up.error) throw new Error("Não foi possível enviar. Tente uma foto ou PDF.");
  const { error } = await db.rpc("arena_public_receipt", { p_token: token, p_path: path });
  if (error) throw error;
}

// ─── Horários livres ─────────────────────────────────────────────────────────

export interface Slot { start: number; free: boolean; past: boolean; rangeEnd: number }

/** Inícios possíveis do dia, marcando ocupados e os que já passaram. */
export function slotsOf(info: SiteInfo, date: string, busy: Busy[], nowMin: number | null): Slot[] {
  const dow = new Date(date + "T12:00:00").getDay();
  const ranges = info.hours?.[String(dow)] ?? [];
  const step = info.slot_minutes;
  const dayBusy = busy.filter((b) => b.date === date).map((b) => [toMin(b.start_time.slice(0, 5)), toMin(b.end_time.slice(0, 5))] as const);
  const out: Slot[] = [];
  for (const [a, z] of ranges) {
    const s0 = toMin(a), e0 = Math.min(toMin(z), 24 * 60 - 1);
    for (let s = Math.ceil(s0 / step) * step; s + info.min_minutes <= e0; s += step) {
      const free = !dayBusy.some(([bs, be]) => bs < s + step && be > s);
      out.push({ start: s, free, past: nowMin !== null && s <= nowMin, rangeEnd: e0 });
    }
  }
  return out;
}

/** Durações possíveis a partir de um início: horas seguidas livres, dentro do horário. */
export function durationsFrom(info: SiteInfo, slots: Slot[], start: number): number[] {
  const step = info.slot_minutes;
  const first = slots.find((s) => s.start === start);
  if (!first || !first.free || first.past) return [];
  const out: number[] = [];
  let m = start;
  while (m - start < 360) {
    const sl = slots.find((s) => s.start === m);
    if (!sl || !sl.free) break;
    m += step;
    if (m > first.rangeEnd) break;
    if (m - start >= info.min_minutes) out.push(m - start);
  }
  return out;
}

export const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const hShort = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;
export const durLabel = (m: number) => (m % 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m / 60}h`);

// ─── Reservas deste aparelho (para voltar à página de pagamento) ──────────────
const MINE = "arena:minhas-reservas";
export function rememberBooking(token: string) {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(MINE) || "[]");
    localStorage.setItem(MINE, JSON.stringify([token, ...list.filter((t) => t !== token)].slice(0, 5)));
  } catch { /* sem armazenamento: segue */ }
}
export function myBookings(): string[] {
  try { return JSON.parse(localStorage.getItem(MINE) || "[]"); } catch { return []; }
}
