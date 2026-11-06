import { siteOrigin } from "@/lib/hosts";
import { supabase } from "@/integrations/supabase/client";
import { getAuthUserId } from "@/lib/authUser";
import type { Contract } from "@/lib/types";

/** Mensagem amigável a partir do erro do banco (as regras do banco já falam português). */
export function dbError(e: unknown, fallback = "Não foi possível concluir."): string {
  const m = (e as { message?: string })?.message || "";
  if (!m) return fallback;
  if (/already|duplicate|unique/i.test(m)) return "Já existe um registro igual.";
  if (/permission|rls|policy/i.test(m)) return "Sem permissão para esta ação.";
  if (/failed to fetch|network/i.test(m)) return "Sem conexão com o servidor.";
  return m.length < 160 ? m : fallback;
}

/** Endereço público do site (Vercel/domínio). No computador local os links para o cliente continuam apontando para o site no ar. */
/** Endereço público do site (links de contrato e de divulgação), mesmo quando o painel está no app.espacomaljj.com.br. */
export const siteUrl = () => siteOrigin();
export const contractLink = (token: string) => `${siteUrl()}/contrato/${token}`;

export async function generateContract(reservationId: string): Promise<Contract> {
  const { data, error } = await supabase.rpc("create_contract", { p_reservation: reservationId });
  if (error) throw error;
  return data as Contract;
}

/** Conflito de data: mantém esta reserva e cancela as outras do(s) mesmo(s) dia(s). Devolve quantas foram canceladas. */
export async function resolveConflict(keepId: string): Promise<number> {
  const { data, error } = await supabase.rpc("resolve_conflict" as never, { p_keep: keepId } as never);
  if (error) throw error;
  return Number(data ?? 0);
}

/** Contrato assinado e a reserva mudou: cancela o anterior e gera um novo com os dados atuais. */
export async function reissueContract(reservationId: string): Promise<string> {
  const { data, error } = await supabase.rpc("reissue_contract" as never, { p_reservation: reservationId } as never);
  if (error) throw error;
  return String(data);
}

/** Marca que o pedido de avaliação no Google já foi enviado para esta reserva. */
export async function markReviewRequested(id: string) {
  const { error } = await supabase.from("reservations").update({ review_requested_at: new Date().toISOString() } as never).eq("id", id);
  if (error) throw error;
}

export async function cancelReservation(id: string, reason: string) {
  const { error } = await supabase
    .from("reservations")
    .update({ status: "cancelada", cancelled_at: new Date().toISOString(), cancel_reason: reason.trim() })
    .eq("id", id);
  if (error) throw error;
}

export interface ReservationInput {
  id?: string;
  client_id: string;
  event_date: string;
  kind: "diaria" | "natal" | "ano_novo";
  time_slot: string | null;
  addon_gas: boolean;
  addon_fliperama: boolean;
  base_value: number | null;
  addons_value: number;
  total_value: number | null;
  deposit_percent: number;
  remaining_due_date: string | null;
  notes: string | null;
  /** Diárias seguidas (1 = só o dia escolhido). Pacotes de Natal/Ano Novo sempre ocupam 2 dias. */
  days?: number;
}

export async function saveReservation(input: ReservationInput): Promise<string> {
  const { days = 1, ...r } = input;
  const event_date_end = r.kind === "diaria" ? (days > 1 ? addDays(r.event_date, days - 1) : null) : addDays(r.event_date, 1);
  const row = { ...r, event_date_end };
  if (r.id) {
    const { id, ...rest } = row;
    const { error } = await supabase.from("reservations").update(rest).eq("id", id!);
    if (error) throw error;
    return id!;
  }
  const { id: _omit, ...rest } = row;
  const { data, error } = await supabase
    .from("reservations")
    .insert({ ...rest, status: "reservada", payment_status: "pendente", source: "painel", created_by: await getAuthUserId() })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function registerPayment(p: {
  reservation_id: string; amount: number; paid_at: string; kind: string; method: string; notes?: string | null;
  receiptFile?: File | null; receiptId?: string | null; receiptPath?: string | null;
}) {
  let receipt_path = p.receiptPath ?? null;
  if (p.receiptFile) {
    const ext = (p.receiptFile.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `painel/${p.reservation_id}/${Date.now()}.${ext}`;
    const up = await supabase.storage.from("comprovantes").upload(path, p.receiptFile, { contentType: p.receiptFile.type });
    if (up.error) throw up.error;
    receipt_path = path;
  }
  const uid = await getAuthUserId();
  const { data, error } = await supabase
    .from("payments")
    .insert({ reservation_id: p.reservation_id, amount: p.amount, paid_at: p.paid_at, kind: p.kind, method: p.method, notes: p.notes || null, receipt_path, created_by: uid })
    .select("id")
    .single();
  if (error) throw error;
  if (p.receiptId) {
    await supabase.from("receipts").update({ status: "aprovado", payment_id: data.id, reviewed_by: uid, reviewed_at: new Date().toISOString() }).eq("id", p.receiptId);
  }
  return data.id as string;
}

export async function rejectReceipt(id: string, note: string) {
  const uid = await getAuthUserId();
  const { error } = await supabase.from("receipts").update({ status: "recusado", note, reviewed_by: uid, reviewed_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

export async function deletePayment(id: string) {
  const { error } = await supabase.from("payments").delete().eq("id", id);
  if (error) throw error;
}

export async function receiptUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from("comprovantes").createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
}

export async function priceFor(date: string, kind: string, gas: boolean, flip: boolean, days = 1) {
  const end = kind === "diaria" && days > 1 ? addDays(date, days - 1) : null;
  const { data, error } = await supabase.rpc("calc_price_range", { p_start: date, p_end: end, p_kind: kind, p_gas: gas, p_fliperama: flip });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { base_value: number | null; addons_value: number; total_value: number | null; days: number };
  return row;
}

export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Pede a leitura do comprovante pela IA (Edge Function ler-comprovante). */
export async function readReceipt(receiptId: string, token?: string) {
  const { data, error } = await supabase.functions.invoke("ler-comprovante", { body: { receipt_id: receiptId, token } });
  if (error) throw error;
  return data as { status: string; notes?: string[]; valor?: number; auto_confirmed?: boolean; error?: string };
}

/**
 * Bloqueia um ou vários dias (manutenção, uso da família…). Dias que já têm
 * reserva ativa ou já estão bloqueados são pulados e devolvidos em `skipped`.
 */
export async function blockDates(from: string, to: string, reason: string) {
  const days: string[] = [];
  for (let d = new Date(from + "T12:00:00"); d <= new Date(to + "T12:00:00"); d.setDate(d.getDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  if (days.length > 62) throw new Error("Bloqueie no máximo 2 meses de uma vez.");
  const [{ data: res }, { data: blk }] = await Promise.all([
    supabase.from("reservations").select("event_date, event_date_end").neq("status", "cancelada").lte("event_date", to).gte("event_date", addDays(from, -2)),
    supabase.from("blocks").select("date").gte("date", from).lte("date", to),
  ]);
  const busy = new Set<string>((blk ?? []).map((b) => b.date as string));
  for (const r of res ?? []) {
    for (const d of days) if (d >= (r.event_date as string) && d <= ((r.event_date_end as string | null) ?? (r.event_date as string))) busy.add(d);
  }
  const free = days.filter((d) => !busy.has(d));
  if (free.length) {
    const uid = await getAuthUserId();
    const { error } = await supabase.from("blocks").insert(free.map((date) => ({ date, reason: reason.trim(), source: "painel", created_by: uid })));
    if (error) throw error;
  }
  return { blocked: free, skipped: days.filter((d) => busy.has(d)) };
}

export async function updateBlockReason(id: string, reason: string) {
  const { error } = await supabase.from("blocks").update({ reason: reason.trim() }).eq("id", id);
  if (error) throw error;
}

export async function unblockDate(id: string) {
  const { error } = await supabase.from("blocks").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Exclui para sempre a reserva com o contrato, pagamentos, comprovantes e avisos.
 * A data fica livre e o evento sai do Google Agenda. O cliente continua cadastrado.
 */
export async function deleteReservation(id: string) {
  const { data, error } = await supabase.rpc("delete_reservation", { p_reservation: id });
  if (error) throw error;
  const paths = ((data as { paths?: string[] } | null)?.paths ?? []).filter(Boolean);
  if (paths.length) await supabase.storage.from("comprovantes").remove(paths).catch(() => undefined);
  return data as { contracts: number; payments: number; receipts: number };
}
