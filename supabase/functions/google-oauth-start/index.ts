// Começa a conexão com o Google Agenda: só a equipe logada. Devolve o link de login do Google.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Agenda: só a agenda que o sistema cria. Drive: só os arquivos/pastas que o sistema cria (backups).
const SCOPES = [
  "openid", "email",
  "https://www.googleapis.com/auth/calendar.app.created",
  "https://www.googleapis.com/auth/drive.file",
].join(" ");
const REDIRECT = `${Deno.env.get("SUPABASE_URL")}/functions/v1/google-oauth-callback`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  if (!clientId || !Deno.env.get("GOOGLE_CLIENT_SECRET")) return json({ error: "As chaves do Google ainda não foram configuradas." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = jwt.split(".").length === 3 ? await admin.auth.getUser(jwt) : { data: { user: null } };
  if (!u.user) return json({ error: "Entre no painel para conectar." }, 401);
  const { data: prof } = await admin.from("profiles").select("id").eq("id", u.user.id).maybeSingle();
  if (!prof) return json({ error: "Sem permissão." }, 403);

  let body: { return_to?: string; to?: string };
  try { body = await req.json(); } catch { body = {}; }
  let returnTo = "";
  try {
    const url = new URL(body.return_to ?? "");
    // Só volta para endereços do próprio Espaço Maljj (evita redirecionar para sites de fora).
    const okHost = /^(app\.)?espacomaljj\.com\.br$/.test(url.hostname) || /^espaco-maljj[a-z0-9-]*\.vercel\.app$/.test(url.hostname)
      || url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (!/^https?:$/.test(url.protocol) || !okHost) throw new Error();
    // Pela apresentação (onboarding) volta para o painel, que reabre no passo do Google.
    returnTo = body.to === "tour" ? `${url.origin}/admin` : `${url.origin}/admin/configuracoes`;
  } catch {
    return json({ error: "Endereço de retorno inválido." }, 400);
  }

  const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const { error } = await admin.from("google_oauth_states").insert({ state, user_id: u.user.id, return_to: returnTo });
  if (error) return json({ error: "Não foi possível iniciar a conexão." }, 500);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT,
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "true",
    state,
  });
  return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
});
