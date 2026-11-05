import { supabase } from "@/integrations/supabase/client";
import type { FinanceMethod } from "@/lib/types";

export interface EntryInput {
  id?: string;
  kind: "despesa" | "entrada";
  description: string;
  amount: number;
  date: string;
  method: FinanceMethod | null;
  category_id?: string | null;
  paid?: boolean;
  notes?: string | null;
  attachment_path?: string | null;
  source?: "manual" | "ia";
  ai_data?: unknown;
}

/** Envia nota, recibo ou extrato para a pasta privada do financeiro. */
export async function uploadFinanceFile(file: File): Promise<string> {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const d = new Date();
  const path = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("financeiro").upload(path, file, { contentType: file.type || undefined });
  if (error) throw error;
  return path;
}

export async function financeFileUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from("financeiro").createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
}

export async function saveEntry(e: EntryInput): Promise<string> {
  const common = {
    description: e.description.trim(),
    amount: e.amount,
    date: e.date,
    method: e.method,
    notes: e.notes?.trim() || null,
    attachment_path: e.attachment_path ?? null,
    updated_at: new Date().toISOString(),
    ...(e.id ? {} : { source: e.source ?? "manual", ai_data: e.ai_data ?? null }),
  };
  if (e.kind === "despesa") {
    if (!e.category_id) throw new Error("Escolha a categoria da despesa.");
    const row = { ...common, category_id: e.category_id, paid: e.paid ?? true };
    const res = e.id
      ? await supabase.from("expenses").update(row).eq("id", e.id).select("id").single()
      : await supabase.from("expenses").insert(row).select("id").single();
    if (res.error) throw res.error;
    return res.data.id as string;
  }
  const res = e.id
    ? await supabase.from("incomes").update(common).eq("id", e.id).select("id").single()
    : await supabase.from("incomes").insert(common).select("id").single();
  if (res.error) throw res.error;
  return res.data.id as string;
}

export async function deleteEntry(kind: "despesa" | "entrada", id: string) {
  const { error } = await supabase.from(kind === "despesa" ? "expenses" : "incomes").delete().eq("id", id);
  if (error) throw error;
}

export async function addExpenseCategory(name: string): Promise<string> {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length < 2) throw new Error("Nome da categoria muito curto.");
  const { data: existing } = await supabase.from("expense_categories").select("id").ilike("name", clean).maybeSingle();
  if (existing) return existing.id as string;
  const { data, error } = await supabase.from("expense_categories").insert({ name: clean, sort: 50 }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

/* ── Leitura por IA (nota, recibo, comprovante ou extrato) ───────────── */
export interface AiLine {
  tipo: "entrada" | "despesa";
  valor: number;
  data: string | null;
  descricao: string;
  categoria: string | null;
  forma: FinanceMethod | null;
  contraparte: string | null;
  id_transacao: string | null;
}

export interface AiReadResult {
  tipo_documento: "nota_fiscal" | "cupom" | "recibo" | "comprovante" | "extrato" | "boleto" | "outro";
  resumo: string;
  lancamentos: AiLine[];
}

export async function readFinanceDoc(path: string, mime: string): Promise<AiReadResult> {
  const { data, error } = await supabase.functions.invoke("ler-financeiro", { body: { path, mime } });
  if (error) {
    let msg: string | undefined;
    if ("context" in error) { try { msg = (await (error as { context: Response }).context.json()).error; } catch { /* sem detalhe */ } }
    throw new Error(msg || "Não foi possível ler o arquivo.");
  }
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as AiReadResult;
}
