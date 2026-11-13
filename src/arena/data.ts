import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Faixa de funcionamento: ["17:00", "23:00"] (fim "24:00" = meia-noite). */
export type Range = [string, string];
/** Dia da semana (0 = domingo … 6 = sábado) → faixas. Dia sem faixa = fechado. */
export type Hours = Record<string, Range[]>;

export interface ArenaSettings {
  id: 1;
  name: string;
  hours: Hours;
  slot_minutes: number;
  min_minutes: number;
  price_avulso: number;
  price_mensalista: number;
  price_evento: number;
  whatsapp: string | null;
  // site de reserva
  pix_key: string | null;
  pix_key_type: string | null;
  pix_holder: string | null;
  pix_bank: string | null;
  address: string | null;
  site_open: boolean;
  site_days_ahead: number;
  hold_minutes: number;
}

export interface ArenaCourt {
  id: string;
  name: string;
  surface: string;
  covered: boolean;
  sports: string[];
  position: number;
  active: boolean;
}

// As tabelas da Arena ainda não estão nos tipos gerados: acesso sem checagem de tipo só aqui.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export const arenaKeys = {
  settings: ["arena", "settings"] as const,
  courts: ["arena", "courts"] as const,
};

export function useArenaSettings() {
  return useQuery({
    queryKey: arenaKeys.settings,
    queryFn: async (): Promise<ArenaSettings> => {
      const { data, error } = await db.from("arena_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return {
        ...data,
        price_avulso: Number(data.price_avulso),
        price_mensalista: Number(data.price_mensalista),
        price_evento: Number(data.price_evento),
      } as ArenaSettings;
    },
    staleTime: 5 * 60_000,
  });
}

export function useArenaCourts() {
  return useQuery({
    queryKey: arenaKeys.courts,
    queryFn: async (): Promise<ArenaCourt[]> => {
      const { data, error } = await db.from("arena_courts").select("*").order("position");
      if (error) throw error;
      return data as ArenaCourt[];
    },
    staleTime: 5 * 60_000,
  });
}

export function useSaveArenaSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<ArenaSettings>) => {
      const { error } = await db.from("arena_settings").update(patch).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: arenaKeys.settings }),
  });
}

export function useSaveArenaCourt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (court: Partial<ArenaCourt> & { id: string }) => {
      const { id, ...patch } = court;
      const { error } = await db.from("arena_courts").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: arenaKeys.courts }),
  });
}

/* ── Horário: contas simples usadas no painel e, depois, na agenda e no site ── */
export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** Ordem de exibição: segunda primeiro. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
export const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** "17:00" → "17h", "08:30" → "8h30". */
export const hLabel = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h === 24 ? 0 : h}h${m ? String(m).padStart(2, "0") : ""}`; };

export function rangesOf(hours: Hours | undefined, weekday: number): Range[] {
  return [...(hours?.[String(weekday)] ?? [])].sort((a, b) => toMin(a[0]) - toMin(b[0]));
}

export function hoursText(ranges: Range[]): string {
  if (!ranges.length) return "Fechada";
  return ranges.map(([a, b]) => `${hLabel(a)} às ${hLabel(b)}`).join(" · ");
}

export interface OpenStatus {
  open: boolean;
  /** Frase curta: "Aberta · fecha às 23h" / "Fechada · abre hoje às 17h". */
  label: string;
}

export function openStatus(hours: Hours | undefined, now = new Date()): OpenStatus {
  const day = now.getDay();
  const min = now.getHours() * 60 + now.getMinutes();
  const today = rangesOf(hours, day);
  const cur = today.find(([a, b]) => min >= toMin(a) && min < toMin(b));
  if (cur) return { open: true, label: `Aberta · fecha às ${hLabel(cur[1])}` };
  const later = today.find(([a]) => toMin(a) > min);
  if (later) return { open: false, label: `Fechada · abre hoje às ${hLabel(later[0])}` };
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7;
    const r = rangesOf(hours, d)[0];
    if (r) return { open: false, label: `Fechada · abre ${i === 1 ? "amanhã" : WEEKDAYS[d].toLowerCase()} às ${hLabel(r[0])}` };
  }
  return { open: false, label: "Fechada" };
}

/** Horas de funcionamento na semana (para o resumo). */
export function weeklyHours(hours: Hours | undefined): number {
  let total = 0;
  for (let d = 0; d < 7; d++) for (const [a, b] of rangesOf(hours, d)) total += (toMin(b) - toMin(a)) / 60;
  return total;
}
