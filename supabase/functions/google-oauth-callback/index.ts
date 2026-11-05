// Volta do login do Google: troca o código por tokens, cria a agenda "Espaço Maljj — Reservas"
// (se ainda não existir nessa conta) e manda sincronizar tudo. Depois volta para o painel.
import { createClient } from "npm:@supabase/supabase-js@2";

const REDIRECT = `${Deno.env.get("SUPABASE_URL")}/functions/v1/google-oauth-callback`;
const CAL_NAME = "Espaço Maljj — Reservas";

const back = (to: string, params: Record<string, string>) =>
  new Response(null, { status: 302, headers: { Location: `${to}?${new URLSearchParams(params)}` } });

function emailFromIdToken(idToken?: string): string | null {
  try {
    const payload = idToken!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload + "===".slice((payload.length + 3) % 4))).email ?? null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const gErr = url.searchParams.get("error");

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (!state) return new Response("Link inválido.", { status: 400 });
  const { data: st } = await admin.from("google_oauth_states").select("*").eq("state", state).maybeSingle();
  if (!st) return new Response("Este link de conexão expirou. Volte ao painel e tente de novo.", { status: 400 });
  await admin.from("google_oauth_states").delete().eq("state", state);
  if (Date.now() - new Date(st.created_at).getTime() > 30 * 60_000) return back(st.return_to, { google: "erro", motivo: "expirou" });
  if (gErr || !code) return back(st.return_to, { google: "erro", motivo: gErr === "access_denied" ? "negado" : "falha" });

  try {
    // Código → tokens
    const tok = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: Deno.env.get("GOOGLE_CLIENT_ID")!,
        client_secret: Deno.env.get("GOOGLE_CLIENT_SECRET")!,
        redirect_uri: REDIRECT,
        grant_type: "authorization_code",
      }),
    }).then((r) => r.json());
    if (!tok.access_token) {
      console.error("token", JSON.stringify(tok).slice(0, 300));
      return back(st.return_to, { google: "erro", motivo: "token" });
    }
    if (!String(tok.scope ?? "").includes("calendar")) return back(st.return_to, { google: "erro", motivo: "permissao" });

    const email = emailFromIdToken(tok.id_token);
    const { data: prev } = await admin.from("google_connection").select("email, calendar_id, refresh_token, drive_folder_id").eq("id", 1).single();
    const auth = { Authorization: `Bearer ${tok.access_token}` };

    // Reaproveita a agenda se for a mesma conta e ela ainda existir; senão cria.
    let calendarId: string | null = prev?.email === email ? prev?.calendar_id ?? null : null;
    if (calendarId) {
      const chk = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}`, { headers: auth });
      if (!chk.ok) calendarId = null;
    }
    if (!calendarId) {
      const cal = await fetch("https://www.googleapis.com/calendar/v3/calendars", {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ summary: CAL_NAME, description: "Reservas e bloqueios do Espaço Maljj, atualizados sozinhos pelo painel.", timeZone: "America/Sao_Paulo" }),
      }).then((r) => r.json());
      if (!cal.id) {
        console.error("calendar", JSON.stringify(cal).slice(0, 300));
        return back(st.return_to, { google: "erro", motivo: "agenda" });
      }
      calendarId = cal.id;
    }

    const { error } = await admin.from("google_connection").update({
      email,
      calendar_id: calendarId,
      access_token: tok.access_token,
      refresh_token: tok.refresh_token ?? (prev?.email === email ? prev?.refresh_token : null),
      expires_at: new Date(Date.now() + (Number(tok.expires_in ?? 3600) - 60) * 1000).toISOString(),
      status: "conectado",
      scopes: String(tok.scope ?? ""),
      drive_folder_id: prev?.email === email ? prev?.drive_folder_id ?? null : null,
      last_error: null,
      connected_at: new Date().toISOString(),
      connected_by: st.user_id,
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    if (error) throw error;

    await admin.rpc("google_enqueue_all");
    return back(st.return_to, { google: "ok" });
  } catch (e) {
    console.error(e);
    return back(st.return_to, { google: "erro", motivo: "falha" });
  }
});
