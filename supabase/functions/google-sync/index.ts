// Processa a fila de sincronização com o Google Agenda (chamada pelo banco via pg_net e pelo cron).
// Não recebe dados nem devolve dados pessoais: só trabalha o que está na fila.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://www.googleapis.com/calendar/v3";
const TZ = "America/Sao_Paulo";
const BUDGET_MS = 45_000;

type Job = { id: number; kind: "reserva" | "bloqueio"; ref_id: string; attempts: number };
type Conn = { calendar_id: string; refresh_token: string | null; access_token: string | null; expires_at: string | null };

class Disconnected extends Error {}
class CalendarGone extends Error {}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const brl = (n: number | null | undefined) => n == null ? "a definir" : Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const addDay = (iso: string) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const eventId = (kind: Job["kind"], id: string) => (kind === "reserva" ? "mjr" : "mjb") + id.replace(/-/g, "");
const PAY: Record<string, string> = { pago: "Pago", sinal_pago: "Sinal pago", pendente: "Pagamento pendente", nao_informado: "Pagamento não informado" };
const COLOR: Record<string, string> = { pago: "10", sinal_pago: "2", pendente: "5", nao_informado: "8" };
const KIND: Record<string, string> = { natal: "Pacote de Natal", ano_novo: "Pacote de Ano Novo" };

function slotText(slot: string | null) {
  if (!slot) return "Horário não informado";
  const [a, b] = slot.split("-");
  return `${a.replace(":00", "h")} às ${b.replace(":00", "h")}`;
}

function phoneText(p: string | null) {
  const d = (p ?? "").replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return p ?? "";
}

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function reservationEvent(r: any) {
  const pre = r.status === "pre_reserva";
  const pkg = r.kind !== "diaria";
  const icon = pre ? "⏳" : r.payment_status === "pago" ? "✅" : r.payment_status === "sinal_pago" ? "🎉" : r.payment_status === "pendente" ? "💰" : "📅";
  const summary = `${icon} ${pre ? "Pré-reserva · " : ""}${r.client_name}${pkg ? ` · ${KIND[r.kind] ?? "Pacote"}` : ""}`;
  const timed = !pkg && r.time_slot && /^\d{2}:\d{2}-\d{2}:\d{2}$/.test(r.time_slot);
  const [a, b] = timed ? r.time_slot.split("-") : ["", ""];
  const lines = [
    `Cliente: ${r.client_name}`,
    r.client_phone ? `WhatsApp: ${phoneText(r.client_phone)} · https://wa.me/55${String(r.client_phone).replace(/\D/g, "")}` : null,
    `Horário: ${pkg ? KIND[r.kind] ?? "Pacote" : slotText(r.time_slot)}`,
    (r.addon_gas || r.addon_fliperama) ? `Adicionais: ${[r.addon_gas && "gás", r.addon_fliperama && "fliperama"].filter(Boolean).join(" e ")}` : null,
    "",
    `Valor: ${brl(r.total_value)} · Pago: ${brl(r.paid_total)} · Falta: ${brl(r.remaining)}`,
    `Situação: ${pre ? "pré-reserva (aguardando sinal)" : PAY[r.payment_status] ?? r.payment_status}`,
    r.conflicts > 0 ? "⚠️ Atenção: há outra reserva nesta data." : null,
    r.notes ? `\nObservações: ${r.notes}` : null,
    "\nAtualizado sozinho pelo painel do Espaço Maljj.",
  ].filter((x) => x !== null).join("\n");
  return {
    summary,
    description: lines,
    colorId: pre ? "6" : COLOR[r.payment_status] ?? "8",
    start: timed ? { dateTime: `${r.event_date}T${a}:00`, timeZone: TZ } : { date: r.event_date },
    end: timed
      ? { dateTime: `${b <= a ? addDay(r.event_date) : r.event_date}T${b}:00`, timeZone: TZ }
      : { date: addDay(r.event_date_end ?? r.event_date) },
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 24 * 60 }] },
    extendedProperties: { private: { maljj: "reserva", ref: r.id } },
    status: "confirmed",
  };
}

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function blockEvent(b: any) {
  return {
    summary: `🔒 Bloqueado · ${b.reason}`,
    description: `Data bloqueada no painel do Espaço Maljj (não aceita reserva).\nMotivo: ${b.reason}`,
    colorId: "8",
    start: { date: b.date },
    end: { date: addDay(b.date) },
    transparency: "opaque",
    reminders: { useDefault: false, overrides: [] },
    extendedProperties: { private: { maljj: "bloqueio", ref: b.id } },
    status: "confirmed",
  };
}

Deno.serve(async () => {
  const started = Date.now();
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: conn } = await admin.from("google_connection").select("status, calendar_id, refresh_token, access_token, expires_at").eq("id", 1).single();
  if (!conn || conn.status !== "conectado" || !conn.calendar_id) return json({ ok: true, skipped: "desconectado" });
  const c = conn as Conn & { status: string };

  const setError = (msg: string) =>
    admin.from("google_connection").update({ status: "erro", last_error: msg, updated_at: new Date().toISOString() }).eq("id", 1);

  async function token(): Promise<string> {
    if (c.access_token && c.expires_at && new Date(c.expires_at).getTime() > Date.now() + 30_000) return c.access_token;
    if (!c.refresh_token) throw new Disconnected("A conexão com o Google não tem permissão permanente. Reconecte.");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: Deno.env.get("GOOGLE_CLIENT_ID")!,
        client_secret: Deno.env.get("GOOGLE_CLIENT_SECRET")!,
        refresh_token: c.refresh_token,
        grant_type: "refresh_token",
      }),
    }).then((r) => r.json());
    if (!res.access_token) {
      throw new Disconnected(res.error === "invalid_grant"
        ? "O acesso ao Google expirou ou foi removido. Reconecte o Google Agenda."
        : `Falha ao renovar o acesso ao Google (${res.error ?? "erro"}).`);
    }
    c.access_token = res.access_token;
    c.expires_at = new Date(Date.now() + (Number(res.expires_in ?? 3600) - 60) * 1000).toISOString();
    await admin.from("google_connection").update({ access_token: c.access_token, expires_at: c.expires_at }).eq("id", 1);
    return c.access_token!;
  }

  async function g(method: string, path: string, body?: unknown) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) throw new Disconnected("O Google recusou o acesso. Reconecte o Google Agenda.");
    return res;
  }

  const cal = () => `/calendars/${encodeURIComponent(c.calendar_id)}/events`;

  async function upsert(id: string, body: unknown) {
    let res = await g("PUT", `${cal()}/${id}`, body);
    if (res.status === 404) {
      res = await g("POST", cal(), { ...(body as object), id });
      if (res.status === 409) res = await g("PUT", `${cal()}/${id}`, body);
      if (res.status === 404) throw new CalendarGone();
    }
    if (!res.ok) throw new Error(`Google ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }

  async function remove(id: string) {
    const res = await g("DELETE", `${cal()}/${id}`);
    if (res.ok || res.status === 404 || res.status === 410) return;
    throw new Error(`Google ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }

  async function run(job: Job) {
    const id = eventId(job.kind, job.ref_id);
    if (job.kind === "reserva") {
      const { data: r } = await admin.from("reservation_overview").select("*").eq("id", job.ref_id).maybeSingle();
      if (!r || r.status === "cancelada") return remove(id);
      return upsert(id, reservationEvent(r));
    }
    const { data: b } = await admin.from("blocks").select("*").eq("id", job.ref_id).maybeSingle();
    if (!b) return remove(id);
    return upsert(id, blockEvent(b));
  }

  let done = 0, failed = 0;
  try {
    while (Date.now() - started < BUDGET_MS) {
      const { data: jobs, error } = await admin.rpc("google_claim", { p_limit: 25 });
      if (error) throw new Error(error.message);
      if (!jobs || jobs.length === 0) break;
      for (const job of jobs as Job[]) {
        if (Date.now() - started > BUDGET_MS) {
          await admin.from("google_sync_queue").update({ status: "pendente" }).eq("id", job.id);
          continue;
        }
        try {
          await run(job);
          await admin.from("google_sync_queue").update({ status: "feito", last_error: null, updated_at: new Date().toISOString() }).eq("id", job.id);
          done++;
        } catch (e) {
          if (e instanceof Disconnected || e instanceof CalendarGone) {
            await admin.from("google_sync_queue").update({ status: "pendente" }).in("id", (jobs as Job[]).map((j) => j.id)).eq("status", "processando");
            throw e;
          }
          failed++;
          const msg = e instanceof Error ? e.message : String(e);
          await admin.from("google_sync_queue")
            .update({ status: job.attempts >= 5 ? "erro" : "pendente", last_error: msg.slice(0, 500), updated_at: new Date().toISOString() })
            .eq("id", job.id);
        }
      }
    }
    await admin.from("google_connection").update({ last_sync_at: new Date().toISOString(), last_error: null }).eq("id", 1).eq("status", "conectado");
    return json({ ok: true, done, failed });
  } catch (e) {
    if (e instanceof CalendarGone) {
      await setError("A agenda \"Espaço Maljj — Reservas\" foi apagada no Google. Reconecte para criar de novo.");
      return json({ ok: false, error: "agenda_apagada" });
    }
    if (e instanceof Disconnected) {
      await setError(e.message);
      return json({ ok: false, error: "desconectado" });
    }
    console.error(e);
    return json({ ok: false, error: "falha" }, 500);
  }
});
