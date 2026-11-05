// deno-lint-ignore-file no-explicit-any
/* eslint-disable @typescript-eslint/no-explicit-any */
// Backup do Espaço Maljj: exporta todas as tabelas (JSON), planilhas (CSV) e o PDF de todas as datas
// reservadas; guarda no Storage privado ("backups") e, se o Google estiver conectado com o Drive liberado,
// numa pasta "Espaço Maljj — Backups" no Google Drive.
// - Equipe logada: gera na hora (botão "Gerar backup agora").
// - Sem login (pg_cron, toda semana): só roda se o último backup automático tiver mais de 6 dias.
import { createClient } from "npm:@supabase/supabase-js@2";
import { tablePdf } from "./pdf.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const FOLDER = "Espaço Maljj — Backups";
const TABLES = [
  "clients", "reservations", "payments", "receipts", "contracts", "contract_templates", "blocks", "holidays",
  "settings", "expenses", "expense_categories", "incomes", "backups",
] as const;

const brl = (v: unknown) => v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const d2 = (iso: unknown) => iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "";
const phone = (p: unknown) => {
  const d = String(p ?? "").replace(/\D/g, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(p ?? "");
};
const SIT: Record<string, string> = { pago: "Pago", sinal_pago: "Sinal pago", pendente: "Pendente", nao_informado: "Não informado" };

function csv(header: string[], rows: unknown[][]): Uint8Array {
  const esc = (v: unknown) => {
    if (v == null) return "";
    const s = typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return new TextEncoder().encode("\ufeff" + [header, ...rows].map((r) => r.map(esc).join(";")).join("\r\n"));
}

type Admin = any;

async function fetchAll(admin: Admin, table: string) {
  const out: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from(table).select("*").range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/* ── Google Drive ─────────────────────────────────────────────────── */
async function googleToken(admin: Admin): Promise<{ token: string; folder: string | null } | null> {
  const { data: g } = await admin.from("google_connection").select("status, scopes, refresh_token, access_token, expires_at, drive_folder_id").eq("id", 1).single();
  if (!g || g.status !== "conectado" || !String(g.scopes ?? "").includes("drive.file") || !g.refresh_token) return null;
  if (g.access_token && g.expires_at && new Date(g.expires_at).getTime() > Date.now() + 60_000) return { token: g.access_token, folder: g.drive_folder_id };
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: Deno.env.get("GOOGLE_CLIENT_ID")!, client_secret: Deno.env.get("GOOGLE_CLIENT_SECRET")!,
      refresh_token: g.refresh_token, grant_type: "refresh_token",
    }),
  }).then((r) => r.json());
  if (!res.access_token) throw new Error(res.error === "invalid_grant" ? "O acesso ao Google expirou. Reconecte em Configurações → Google." : "Falha ao renovar o acesso ao Google.");
  await admin.from("google_connection").update({
    access_token: res.access_token, expires_at: new Date(Date.now() + (Number(res.expires_in ?? 3600) - 60) * 1000).toISOString(),
  }).eq("id", 1);
  return { token: res.access_token, folder: g.drive_folder_id };
}

async function driveFolder(token: string, name: string, parent?: string): Promise<{ id: string; url: string }> {
  const res = await fetch("https://www.googleapis.com/drive/v3/files?fields=id,webViewLink", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", ...(parent ? { parents: [parent] } : {}) }),
  });
  if (!res.ok) throw new Error(`Drive ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const f = await res.json();
  return { id: f.id, url: f.webViewLink };
}

async function folderAlive(token: string, id: string) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,trashed`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return false;
  return !(await res.json()).trashed;
}

async function driveUpload(token: string, parent: string, name: string, mime: string, bytes: Uint8Array) {
  const boundary = "maljj" + crypto.randomUUID().replace(/-/g, "");
  const meta = JSON.stringify({ name, parents: [parent] });
  const enc = new TextEncoder();
  const head = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`);
  const tail = enc.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) throw new Error(`Drive ${res.status}: ${(await res.text()).slice(0, 160)}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let staffId: string | null = null;
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (jwt.split(".").length === 3) {
    const { data } = await admin.auth.getUser(jwt);
    if (data.user) {
      const { data: prof } = await admin.from("profiles").select("id").eq("id", data.user.id).maybeSingle();
      if (prof) staffId = data.user.id;
    }
  }

  // Sem login: só o automático semanal, e só se já passou o tempo.
  if (!staffId) {
    const { data: last } = await admin.from("backups").select("created_at").eq("trigger", "auto").in("status", ["ok", "parcial"])
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (last && Date.now() - new Date(last.created_at).getTime() < 6 * 86_400_000) return json({ ok: true, skipped: "recente" });
  } else {
    const { data: running } = await admin.from("backups").select("id").eq("status", "rodando")
      .gt("created_at", new Date(Date.now() - 5 * 60_000).toISOString()).limit(1).maybeSingle();
    if (running) return json({ error: "Já tem um backup sendo gerado. Espere um minuto." }, 409);
  }

  const now = new Date();
  const local = new Date(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const stamp = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}_${String(local.getHours()).padStart(2, "0")}h${String(local.getMinutes()).padStart(2, "0")}`;
  const { data: run, error: runErr } = await admin.from("backups")
    .insert({ trigger: staffId ? "manual" : "auto", storage_prefix: stamp, created_by: staffId }).select("id").single();
  if (runErr) return json({ error: "Não foi possível iniciar o backup." }, 500);

  const files: { name: string; size: number; drive: boolean }[] = [];
  try {
    // 1) Dados completos
    const data: Record<string, unknown[]> = {};
    for (const t of TABLES) data[t] = await fetchAll(admin, t);
    const { data: profs } = await admin.from("profiles").select("id, email, full_name, role");
    data.profiles = profs ?? [];
    const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));

    const clients = new Map((data.clients as any[]).map((c) => [c.id, c]));
    const res = (data.reservations as any[]).filter((r) => r.status !== "cancelada").sort((a, b) => a.event_date.localeCompare(b.event_date));
    const pays = data.payments as any[];
    const paid = new Map<string, number>();
    for (const p of pays) paid.set(p.reservation_id, (paid.get(p.reservation_id) ?? 0) + Number(p.amount));

    const resRows = res.map((r) => {
      const c = clients.get(r.client_id) ?? {};
      const pt = paid.get(r.id) ?? 0;
      const falta = r.total_value == null ? null : Math.max(0, Number(r.total_value) - pt);
      return { r, c, pt, falta };
    });

    const out: { name: string; mime: string; bytes: Uint8Array }[] = [
      { name: "dados-completos.json", mime: "application/json", bytes: new TextEncoder().encode(JSON.stringify({ gerado_em: now.toISOString(), versao: 1, tabelas: data }, null, 1)) },
      {
        name: "todas-as-reservas.csv", mime: "text/csv",
        bytes: csv(["Data", "Até", "Horário", "Situação", "Cliente", "CPF", "Telefone", "E-mail", "Total", "Pago", "Falta", "Origem"],
          resRows.map(({ r, c, pt, falta }) => [d2(r.event_date), d2(r.event_date_end), r.kind === "diaria" ? (r.time_slot ?? "") : r.kind, r.status === "pre_reserva" ? "Pré-reserva" : SIT[r.payment_status] ?? r.payment_status,
            c.name, c.cpf, phone(c.phone), c.email, r.total_value == null ? null : Number(r.total_value), pt, falta, r.source])),
      },
      {
        name: "clientes.csv", mime: "text/csv",
        bytes: csv(["Nome", "CPF", "Telefone", "E-mail", "CEP", "Rua", "Número", "Complemento", "Bairro", "Cidade", "UF", "Endereço (importado)"], (data.clients as any[])
          .sort((a, b) => String(a.name).localeCompare(String(b.name)))
          .map((c) => [c.name, c.cpf, phone(c.phone), c.email, c.cep, c.street, c.number, c.complement, c.district, c.city, c.state, c.address_raw])),
      },
      {
        name: "pagamentos.csv", mime: "text/csv",
        bytes: csv(["Pago em", "Cliente", "Data da festa", "Tipo", "Forma", "Valor"], pays
          .sort((a, b) => String(a.paid_at).localeCompare(String(b.paid_at)))
          .map((p) => {
            const r = (data.reservations as any[]).find((x) => x.id === p.reservation_id);
            return [d2(p.paid_at), clients.get(r?.client_id)?.name ?? "", d2(r?.event_date), p.kind, p.method, Number(p.amount)];
          })),
      },
      {
        name: "despesas-e-entradas.csv", mime: "text/csv",
        bytes: csv(["Data", "Tipo", "Descrição", "Categoria", "Forma", "Situação", "Valor"], [
          ...(data.expenses as any[]).map((e) => [d2(e.date), "Despesa", e.description, (data.expense_categories as any[]).find((c) => c.id === e.category_id)?.name ?? "", e.method ?? "", e.paid ? "Paga" : "A pagar", -Number(e.amount)]),
          ...(data.incomes as any[]).map((i) => [d2(i.date), "Entrada", i.description, "", i.method ?? "", "", Number(i.amount)]),
        ].sort((a, b) => String(a[0]).split("/").reverse().join("").localeCompare(String(b[0]).split("/").reverse().join("")))),
      },
    ];

    const tot = resRows.reduce((t, x) => ({ v: t.v + Number(x.r.total_value ?? 0), p: t.p + x.pt, f: t.f + Number(x.falta ?? 0) }), { v: 0, p: 0, f: 0 });
    out.push({
      name: "todas-as-reservas.pdf", mime: "application/pdf",
      bytes: tablePdf("Todas as datas reservadas", `${resRows.length} reservas · backup de ${d2(stamp.slice(0, 10))}`,
        [{ h: "Data", w: 18 }, { h: "Horário", w: 20 }, { h: "Cliente", w: 50, bold: true }, { h: "Telefone", w: 26 }, { h: "Situação", w: 24 },
          { h: "Total", w: 22, align: "right" }, { h: "Pago", w: 22, align: "right" }, { h: "Falta", w: 22, align: "right" }],
        resRows.map(({ r, c, pt, falta }) => [
          d2(r.event_date) + (r.event_date_end ? `\na ${d2(r.event_date_end)}` : ""),
          r.kind === "natal" ? "Natal" : r.kind === "ano_novo" ? "Ano Novo" : String(r.time_slot ?? "—").replace(/:00/g, "h").replace("-", " às "),
          c.name ?? "—", phone(c.phone), r.status === "pre_reserva" ? "Pré-reserva" : SIT[r.payment_status] ?? r.payment_status,
          brl(r.total_value), brl(pt), brl(falta),
        ]),
        ["Total", "", "", "", "", brl(tot.v), brl(tot.p), brl(tot.f)]),
    });

    // 2) Storage privado
    for (const f of out) {
      const up = await admin.storage.from("backups").upload(`${stamp}/${f.name}`, f.bytes, { contentType: f.mime, upsert: true });
      if (up.error) throw new Error(`Storage: ${up.error.message}`);
      files.push({ name: f.name, size: f.bytes.length, drive: false });
    }

    // 3) Google Drive (se liberado)
    let driveUrl: string | null = null;
    let driveErr: string | null = null;
    try {
      const g = await googleToken(admin);
      if (g) {
        let root = g.folder;
        if (!root || !(await folderAlive(g.token, root))) {
          root = (await driveFolder(g.token, FOLDER)).id;
          await admin.from("google_connection").update({ drive_folder_id: root }).eq("id", 1);
        }
        const sub = await driveFolder(g.token, `Backup ${stamp.replace("_", " ")}`, root);
        for (const f of out) {
          await driveUpload(g.token, sub.id, f.name, f.mime, f.bytes);
          files.find((x) => x.name === f.name)!.drive = true;
        }
        driveUrl = sub.url;
      } else {
        driveErr = "Google Drive não liberado (conecte o Google com a permissão do Drive).";
      }
    } catch (e) {
      driveErr = e instanceof Error ? e.message : String(e);
    }

    // 4) Limpa backups com mais de 1 ano no Storage
    const { data: old } = await admin.from("backups").select("id, storage_prefix").lt("created_at", new Date(Date.now() - 365 * 86_400_000).toISOString()).limit(20);
    for (const o of old ?? []) {
      const { data: objs } = await admin.storage.from("backups").list(o.storage_prefix);
      if (objs?.length) await admin.storage.from("backups").remove(objs.map((x: { name: string }) => `${o.storage_prefix}/${x.name}`));
      await admin.from("backups").delete().eq("id", o.id);
    }

    const status = driveUrl ? "ok" : "parcial";
    await admin.from("backups").update({ status, files, counts, drive_folder_url: driveUrl, error: driveErr }).eq("id", run.id);
    return json({ ok: true, status, drive: !!driveUrl, drive_error: driveErr, files: files.length, counts });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(e);
    await admin.from("backups").update({ status: "erro", files, error: msg.slice(0, 500) }).eq("id", run.id);
    return json({ error: `O backup falhou: ${msg}` }, 500);
  }
});
