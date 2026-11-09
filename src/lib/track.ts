/**
 * Métricas do site (medição própria, anônima).
 *
 * - Visitante: código aleatório guardado no navegador (não é nome, telefone nem e-mail).
 * - Visita (sessão): termina depois de 30 min parada; uma visita nova pode ter outra origem.
 * - Origem: utm_* do link (ex.: link da bio do Instagram) ou o site de onde a pessoa veio.
 * - Não conta: quem está logado no painel, robôs e o navegador de testes.
 * - Os eventos vão em lote para a função track_site do Supabase (fetch com keepalive,
 *   para não perder o último clique quando a pessoa sai da página).
 */

import { hostKind, isStaffBrowser } from "@/lib/hosts";
import { isDemo } from "@/demo/mode";

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "");
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const VID_KEY = "maljj-vid";
const SES_KEY = "maljj-ses";
const IDLE_MS = 30 * 60_000;

export type TrackName =
  | "pagina" | "cta_reservar" | "whatsapp" | "etapa" | "data" | "incluso" | "mapa" | "campo" | "pacote"
  | "reserva" | "contrato_aberto" | "contrato_assinado" | "pagamento" | "comprovante";

type Ev = { n: TrackName; s?: string; p?: Record<string, string | number | boolean | null> };
type Meta = {
  channel: string; source: string | null; medium: string | null; campaign: string | null;
  referrer: string | null; landing: string; device: string; in_app: string | null;
};
type Session = { id: string; last: number; meta: Meta; sent: boolean };

let queue: Ev[] = [];
let timer: number | undefined;

const uuid = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));

function read<T>(key: string): T | null {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
function write(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* navegação privada: segue sem guardar */ }
}

/** Quem não deve ser contado: equipe logada, robôs, navegador automatizado, pré-visualizações. */
export function trackingDisabled(): boolean {
  if (typeof window === "undefined" || !URL_ || !KEY || isDemo()) return true; // demonstração nunca conta visita
  try { if (localStorage.getItem("maljj-track-dev") === "1") return false; } catch { /* segue */ } // só para testes
  if ((navigator as Navigator & { webdriver?: boolean }).webdriver) return true;
  if (/bot|crawl|spider|slurp|preview|headless|lighthouse|vercel/i.test(navigator.userAgent)) return true;
  if (/^(localhost|127\.|192\.168\.)/.test(location.hostname)) return true;
  if (hostKind() === "app" || isStaffBrowser()) return true; // painel, ou navegador de alguém da equipe
  try {
    if (localStorage.getItem("maljj-auth")) return true; // alguém da equipe logado neste aparelho
    if (localStorage.getItem("maljj-notrack") === "1") return true;
  } catch { /* sem armazenamento: conta normalmente */ }
  return false;
}

/** Instagram, Facebook, Google, WhatsApp, Direto — ou o site de onde veio. */
export function channelOf(source: string | null, refHost: string | null): string {
  const s = (source || refHost || "").toLowerCase();
  if (!s) return "Direto";
  if (/(^|\.)(ig|insta|instagram)($|\.)|instagram\.com/.test(s)) return "Instagram";
  if (/(^|\.)(fb|facebook|meta)($|\.)|facebook\.com|fb\.me|messenger/.test(s)) return "Facebook";
  if (/whats|wa\.me/.test(s)) return "WhatsApp";
  if (/google|gclid/.test(s)) return "Google";
  if (/tiktok/.test(s)) return "TikTok";
  if (/bing|yahoo|duckduckgo/.test(s)) return "Busca";
  return source ? source.slice(0, 40) : (refHost || "Outro").replace(/^www\./, "").slice(0, 40);
}

function device(): string {
  const ua = navigator.userAgent;
  if (/ipad|tablet/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "tablet";
  if (/mobi|iphone|android/i.test(ua)) return "celular";
  return "computador";
}

function inApp(): string | null {
  const ua = navigator.userAgent;
  if (/instagram/i.test(ua)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "Facebook";
  if (/tiktok|musical_ly|bytedance/i.test(ua)) return "TikTok";
  return null;
}

function newMeta(): Meta {
  const q = new URLSearchParams(location.search);
  let refHost: string | null = null;
  try {
    const r = document.referrer ? new URL(document.referrer) : null;
    if (r && r.host !== location.host) refHost = r.host;
  } catch { refHost = null; }
  const source = q.get("utm_source") || (q.get("gclid") ? "google" : q.get("fbclid") ? (inApp() === "Instagram" ? "instagram" : "facebook") : null);
  return {
    channel: channelOf(source, refHost ?? (inApp() ? inApp()!.toLowerCase() : null)),
    source: source?.slice(0, 60) ?? null,
    medium: q.get("utm_medium")?.slice(0, 60) ?? null,
    campaign: q.get("utm_campaign")?.slice(0, 80) ?? null,
    referrer: refHost,
    landing: location.pathname.replace(/\/contrato\/[^/]+/, "/contrato"),
    device: device(),
    in_app: inApp(),
  };
}

function session(): Session {
  const now = Date.now();
  const hasUtm = /[?&]utm_source=/.test(location.search);
  let s = read<Session>(SES_KEY);
  // Visita nova: passou 30 min parada ou chegou por um link novo com campanha.
  if (!s || now - s.last > IDLE_MS || (hasUtm && s.meta.source !== new URLSearchParams(location.search).get("utm_source")?.slice(0, 60))) {
    s = { id: uuid(), last: now, meta: newMeta(), sent: false };
  }
  s.last = now;
  write(SES_KEY, s);
  return s;
}

function visitor(): string {
  let v = read<string>(VID_KEY);
  if (!v) { v = uuid(); write(VID_KEY, v); }
  return v;
}

function flush(useBeacon = false) {
  window.clearTimeout(timer);
  timer = undefined;
  if (!queue.length || trackingDisabled()) { queue = []; return; }
  const events = queue.splice(0, 30);
  const s = session();
  const body = JSON.stringify({ p: { sid: s.id, vid: visitor(), meta: s.meta, events } });
  try {
    void fetch(`${URL_}/rest/v1/rpc/track_site`, {
      method: "POST",
      keepalive: useBeacon || body.length < 60_000,
      headers: { "Content-Type": "application/json", apikey: KEY!, Authorization: `Bearer ${KEY}` },
      body,
    }).catch(() => undefined);
  } catch { /* medição nunca pode atrapalhar o site */ }
  if (queue.length) flush(useBeacon);
}

let wired = false;
function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(true); });
  window.addEventListener("pagehide", () => flush(true));
  // Qualquer link de WhatsApp no site conta como clique no WhatsApp.
  document.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (a && /wa\.me|whatsapp\.com/i.test(a.href) && !location.pathname.startsWith("/admin")) {
      track("whatsapp", pageName(location.pathname));
    }
  }, true);
}

export function pageName(path: string): string {
  if (path === "/" || path === "/bio") return "inicio";
  if (path.startsWith("/reservar")) return "reservar";
  if (path.startsWith("/contrato")) return "contrato";
  if (path.startsWith("/privacidade")) return "privacidade";
  if (path.startsWith("/termos")) return "termos";
  return path.replace(/^\//, "").slice(0, 30) || "inicio";
}

/** Registra um acontecimento. Nunca joga erro e nunca atrasa a tela. */
export function track(n: TrackName, s?: string, p?: Ev["p"]) {
  try {
    if (trackingDisabled()) return;
    wire();
    session(); // fixa a origem da visita já no primeiro evento (antes de a pessoa trocar de página)
    queue.push({ n, s, p });
    if (n === "reserva" || n === "contrato_assinado" || n === "whatsapp" || queue.length >= 20) flush(true);
    else if (!timer) timer = window.setTimeout(() => flush(), 2500);
  } catch { /* ignora */ }
}

/** Campo do formulário de dados: conta só a primeira vez que a pessoa toca em cada campo. */
const fieldsSeen = new Set<string>();
export function trackField(label: string | null | undefined) {
  if (!label) return;
  const f = FIELD_KEYS[label.trim()] ?? null;
  if (!f || fieldsSeen.has(f)) return;
  fieldsSeen.add(f);
  track("campo", "dados", { f });
}
const FIELD_KEYS: Record<string, string> = {
  "Nome completo": "nome", "CPF": "cpf", "WhatsApp": "telefone", "E-mail": "email", "CEP": "cep",
  "Rua": "rua", "Número": "numero", "Complemento": "complemento", "Bairro": "bairro", "Cidade": "cidade", "UF": "uf",
};
