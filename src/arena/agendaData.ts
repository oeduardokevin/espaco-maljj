import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type BookingKind = "avulso" | "mensalista" | "evento" | "aula";
export type PayStatus = "pendente" | "pago" | "parcial" | "isento";
export type PayMethod = "pix" | "dinheiro" | "cartao";

export interface ArenaClient {
  id: string;
  name: string;
  phone: string | null;
  cpf: string | null;
  email: string | null;
  notes: string | null;
  created_at: string;
}

export interface Booking {
  id: string;
  court_id: string;
  client_id: string | null;
  series_id: string | null;
  date: string;          // AAAA-MM-DD
  start_time: string;    // HH:MM:SS
  end_time: string;
  kind: BookingKind;
  title: string | null;
  price: number;
  payment_status: PayStatus;
  paid_amount: number;
  payment_method: PayMethod | null;
  status: "ativa" | "cancelada";
  notes: string | null;
  client?: { id: string; name: string; phone: string | null } | null;
  /** Reservas feitas pelo site público. */
  source?: "equipe" | "site";
  hold_until?: string | null;
  receipt_path?: string | null;
  receipt_at?: string | null;
}

/** Abre o comprovante enviado pelo site (link temporário de 10 minutos). */
export async function openReceipt(path: string) {
  const w = window.open("", "_blank");
  const { data, error } = await supabase.storage.from("comprovantes").createSignedUrl(path, 600);
  if (error || !data?.signedUrl) { w?.close(); throw error ?? new Error("Comprovante não encontrado."); }
  if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl;
}

export interface Series {
  id: string;
  client_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  price_hour: number;
  starts_on: string;
  ends_on: string;
  active: boolean;
}

export const KIND_LABEL: Record<BookingKind, string> = { avulso: "Avulso", mensalista: "Mensalista", evento: "Evento", aula: "Aula" };
export const PAY_LABEL: Record<PayStatus, string> = { pendente: "Não pago", pago: "Pago", parcial: "Pago parcial", isento: "Isento" };
export const METHOD_LABEL: Record<PayMethod, string> = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão" };

/** Cores de cada tipo de reserva (mesma lógica da agenda que a equipe já usa: uma cor por tipo). */
export const KIND_STYLE: Record<BookingKind, { block: string; fill: string; dot: string; chip: string }> = {
  avulso: { block: "ring-gold/50 before:bg-gold", fill: "bg-gold/[0.18]", dot: "bg-gold", chip: "bg-gold/15 text-gold-soft" },
  mensalista: { block: "ring-[hsl(var(--court-orange)/0.5)] before:bg-[hsl(var(--court-orange))]", fill: "bg-[hsl(var(--court-orange)/0.17)]", dot: "bg-[hsl(var(--court-orange))]", chip: "bg-[hsl(var(--court-orange)/0.14)] text-[hsl(var(--court-orange))]" },
  evento: { block: "ring-plum/45 before:bg-plum", fill: "bg-plum/[0.16]", dot: "bg-plum", chip: "bg-plum/15 text-plum" },
  aula: { block: "ring-success/45 before:bg-success", fill: "bg-success/[0.15]", dot: "bg-success", chip: "bg-success/15 text-success" },
};
export const PAY_STYLE: Record<PayStatus, { corner: string; chip: string }> = {
  pago: { corner: "border-t-success", chip: "bg-success/15 text-success" },
  pendente: { corner: "border-t-destructive", chip: "bg-destructive/10 text-destructive" },
  parcial: { corner: "border-t-warning", chip: "bg-warning/15 text-warning" },
  isento: { corner: "border-t-muted-foreground/50", chip: "bg-muted text-muted-foreground" },
};

export const hhmm = (t: string) => t.slice(0, 5);
export const bookingName = (b: Booking) => b.title || b.client?.name || KIND_LABEL[b.kind];
export const bookingHours = (b: Pick<Booking, "start_time" | "end_time">) => {
  const [h1, m1] = b.start_time.split(":").map(Number), [h2, m2] = b.end_time.split(":").map(Number);
  return (h2 * 60 + m2 - h1 * 60 - m1) / 60;
};
export const dueOf = (b: Booking) => (b.payment_status === "isento" || b.payment_status === "pago" ? 0 : Math.max(0, b.price - b.paid_amount));

const SELECT = "*, client:arena_clients(id, name, phone)";
const num = (b: Record<string, unknown>) => ({ ...b, price: Number(b.price), paid_amount: Number(b.paid_amount) }) as unknown as Booking;

export const agendaKeys = {
  range: (from: string, to: string) => ["arena", "bookings", from, to] as const,
  all: ["arena", "bookings"] as const,
  clients: ["arena", "clients"] as const,
  client: (id: string) => ["arena", "client", id] as const,
};

export function useBookings(from: string, to: string) {
  return useQuery({
    queryKey: agendaKeys.range(from, to),
    queryFn: async (): Promise<Booking[]> => {
      const { data, error } = await db.from("arena_bookings").select(SELECT)
        .gte("date", from).lte("date", to).eq("status", "ativa")
        .order("date").order("start_time");
      if (error) throw error;
      return (data ?? []).map(num);
    },
    staleTime: 30_000,
  });
}

export function useBooking(id: string | null) {
  return useQuery({
    queryKey: ["arena", "booking", id],
    enabled: !!id,
    queryFn: async (): Promise<Booking> => {
      const { data, error } = await db.from("arena_bookings").select(SELECT).eq("id", id).single();
      if (error) throw error;
      return num(data);
    },
  });
}

export function useArenaClients() {
  return useQuery({
    queryKey: agendaKeys.clients,
    queryFn: async (): Promise<ArenaClient[]> => {
      const { data, error } = await db.from("arena_clients").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });
}

/** Tudo que está em aberto (jogos já passados ou de hoje sem pagamento) — para clientes e avisos. */
export function useOpenBalances() {
  return useQuery({
    queryKey: ["arena", "balances"],
    queryFn: async (): Promise<Booking[]> => {
      const today = new Date().toLocaleDateString("en-CA");
      const { data, error } = await db.from("arena_bookings").select(SELECT)
        .eq("status", "ativa").in("payment_status", ["pendente", "parcial"]).lte("date", today);
      if (error) throw error;
      return (data ?? []).map(num);
    },
    staleTime: 30_000,
  });
}

export function useClientHistory(clientId: string | null) {
  return useQuery({
    queryKey: agendaKeys.client(clientId ?? ""),
    enabled: !!clientId,
    queryFn: async (): Promise<{ bookings: Booking[]; series: Series[] }> => {
      const [b, s] = await Promise.all([
        db.from("arena_bookings").select(SELECT).eq("client_id", clientId).eq("status", "ativa").order("date", { ascending: false }).limit(200),
        db.from("arena_series").select("*").eq("client_id", clientId).order("starts_on", { ascending: false }),
      ]);
      if (b.error) throw b.error;
      if (s.error) throw s.error;
      return { bookings: (b.data ?? []).map(num), series: (s.data ?? []).map((x: Series) => ({ ...x, price_hour: Number(x.price_hour) })) };
    },
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["arena", "bookings"] });
    void qc.invalidateQueries({ queryKey: ["arena", "booking"] });
    void qc.invalidateQueries({ queryKey: ["arena", "balances"] });
    void qc.invalidateQueries({ queryKey: ["arena", "client"] });
    void qc.invalidateQueries({ queryKey: agendaKeys.clients });
  };
}

export function useSaveClient() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (c: Partial<ArenaClient> & { name: string }): Promise<ArenaClient> => {
      const payload = { name: c.name.trim(), phone: c.phone || null, cpf: c.cpf || null, email: c.email || null, notes: c.notes || null };
      const q = c.id ? db.from("arena_clients").update(payload).eq("id", c.id) : db.from("arena_clients").insert(payload);
      const { data, error } = await q.select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: inv,
  });
}

export interface NewBooking {
  court_id: string;
  client_id: string | null;
  date: string;
  start_time: string;
  end_time: string;
  kind: Exclude<BookingKind, "mensalista">;
  title?: string | null;
  price: number;
  payment_status: PayStatus;
  payment_method?: PayMethod | null;
  notes?: string | null;
}

export function useCreateBooking() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (b: NewBooking): Promise<string> => {
      const paid = b.payment_status === "pago" ? b.price : 0;
      const { data, error } = await db.from("arena_bookings").insert({ ...b, paid_amount: paid }).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: inv,
  });
}

export function useCreateSeries() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async (p: { client: string; court: string; first: string; start: string; end: string; months: number; priceHour: number; notes?: string | null }) => {
      const { data, error } = await db.rpc("arena_create_series", {
        p_client: p.client, p_court: p.court, p_first: p.first, p_start: p.start, p_end: p.end,
        p_months: p.months, p_price_hour: p.priceHour, p_notes: p.notes ?? null,
      });
      if (error) throw error;
      return data as { series_id: string; created: number; skipped: string[] };
    },
    onSuccess: inv,
  });
}

/** Reservas do site ainda sem pagamento confirmado (de hoje em diante). */
export function useSiteRequests() {
  return useQuery({
    queryKey: ["arena", "bookings", "site"],
    queryFn: async (): Promise<Booking[]> => {
      const today = new Date().toLocaleDateString("en-CA");
      const { data, error } = await db.from("arena_bookings").select("*, client:arena_clients(id, name, phone)")
        .eq("source", "site").eq("status", "ativa").in("payment_status", ["pendente", "parcial"]).gte("date", today)
        .order("receipt_at", { ascending: false, nullsFirst: false }).order("date").order("start_time");
      if (error) throw error;
      const now = Date.now();
      return (data ?? [])
        .map((b: Booking) => ({ ...b, price: Number(b.price), paid_amount: Number(b.paid_amount) }))
        // horário segurado que já passou do prazo some na hora (a limpeza automática roda a cada 5 min)
        .filter((b: Booking) => b.receipt_path || !b.hold_until || new Date(b.hold_until).getTime() > now);
    },
    refetchInterval: 30_000,
  });
}

export function useUpdateBooking() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, ...patch }: Partial<Booking> & { id: string }) => {
      const clean = { ...patch } as Record<string, unknown>;
      delete clean.client;
      const { error } = await db.from("arena_bookings").update(clean).eq("id", id);
      if (error) throw error;
    },
    onSuccess: inv,
  });
}

/** Cancela este jogo do mensalista e os próximos (e encerra o mensalista). */
export function useCancelSeriesFrom() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: async ({ seriesId, from }: { seriesId: string; from: string }) => {
      const { error } = await db.from("arena_bookings").update({ status: "cancelada" }).eq("series_id", seriesId).gte("date", from).eq("status", "ativa");
      if (error) throw error;
      const prev = new Date(from + "T12:00:00"); prev.setDate(prev.getDate() - 1);
      const { error: e2 } = await db.from("arena_series").update({ active: false, ends_on: prev.toLocaleDateString("en-CA") }).eq("id", seriesId);
      if (e2) throw e2;
    },
    onSuccess: inv,
  });
}

/** Mensagem de erro do banco em português simples. */
export function friendlyError(e: unknown): string {
  const m = (e as { message?: string })?.message ?? "";
  if (/já está ocupado/.test(m)) return m;
  if (/fim precisa/.test(m)) return m;
  return "Não foi possível salvar agora. Tente de novo.";
}

/* ── Datas ─────────────────────────────────────────────────────────────── */
export const isoDay = (d: Date) => d.toLocaleDateString("en-CA");
export const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoDay(d); };
export const weekStart = (iso: string) => { const d = new Date(iso + "T12:00:00"); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return isoDay(d); };
export const dowOf = (iso: string) => new Date(iso + "T12:00:00").getDay();
