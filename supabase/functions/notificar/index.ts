// Envia os avisos por push (Web Push) para os aparelhos da equipe.
// - {id}: chamado pelo banco (pg_net) quando nasce um aviso; manda para todos os aparelhos cadastrados.
// - {test: true}: a pessoa logada recebe um aviso de teste só nos aparelhos dela.
// As chaves VAPID ficam na tabela push_config (só o service role lê).
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Sub = { id: string; endpoint: string; p256dh: string; auth: string; fails: number };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: { id?: string; test?: boolean };
  try { body = await req.json(); } catch { return json({ error: "Corpo inválido." }, 400); }

  const { data: cfg } = await admin.from("push_config").select("vapid_public, vapid_private, subject").eq("id", 1).single();
  if (!cfg) return json({ error: "Push não configurado." }, 500);
  webpush.setVapidDetails(cfg.subject, cfg.vapid_public, cfg.vapid_private);

  let payload: { title: string; body: string; url: string; tag: string };
  let subsQuery = admin.from("push_subscriptions").select("id, endpoint, p256dh, auth, fails");
  let notificationId: string | null = null;

  if (body.test) {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = jwt.split(".").length === 3 ? await admin.auth.getUser(jwt) : { data: { user: null } };
    if (!u.user) return json({ error: "Entre no painel para testar." }, 401);
    const { data: prof } = await admin.from("profiles").select("id").eq("id", u.user.id).maybeSingle();
    if (!prof) return json({ error: "Sem permissão." }, 403);
    subsQuery = subsQuery.eq("user_id", u.user.id);
    payload = { title: "Notificações ligadas", body: "Pronto! Os avisos do Espaço Maljj vão chegar aqui.", url: "/admin", tag: "teste" };
  } else {
    if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return json({ error: "Aviso inválido." }, 400);
    const { data: n } = await admin.from("notifications").select("id, kind, title, body, url, push_sent_at").eq("id", body.id).maybeSingle();
    if (!n) return json({ error: "Aviso não encontrado." }, 404);
    if (n.push_sent_at) return json({ ok: true, skipped: "já enviado" });
    notificationId = n.id;
    payload = { title: n.title, body: n.body ?? "", url: n.url ?? "/admin", tag: `${n.kind}-${n.id}` };
  }

  const { data: subs } = await subsQuery;
  let ok = 0, gone = 0, failed = 0;
  await Promise.all(((subs ?? []) as Sub[]).map(async (s) => {
    try {
      const d = webpush.generateRequestDetails(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60 * 24, urgency: "high" },
      );
      const res = await fetch(d.endpoint, { method: d.method, headers: d.headers as Record<string, string>, body: d.body });
      if (res.status === 404 || res.status === 410) {
        gone++;
        await admin.from("push_subscriptions").delete().eq("id", s.id);
      } else if (res.ok) {
        ok++;
        await admin.from("push_subscriptions").update({ last_ok_at: new Date().toISOString(), fails: 0 }).eq("id", s.id);
      } else {
        failed++;
        console.error("push", res.status, (await res.text()).slice(0, 200));
        if (s.fails >= 9) await admin.from("push_subscriptions").delete().eq("id", s.id);
        else await admin.from("push_subscriptions").update({ fails: s.fails + 1 }).eq("id", s.id);
      }
    } catch (e) {
      failed++;
      console.error("push erro", e);
    }
  }));

  if (notificationId) {
    await admin.from("notifications").update({ push_sent_at: new Date().toISOString(), push_result: { ok, gone, failed } }).eq("id", notificationId);
  }
  return json({ ok: true, sent: ok, removed: gone, failed, devices: subs?.length ?? 0 });
});
