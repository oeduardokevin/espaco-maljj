/**
 * Dois endereços, um só sistema:
 *  - site  (VITE_SITE_URL, ex.: https://espacomaljj.com.br)      → página inicial, reserva, contrato, privacidade, termos
 *  - app   (VITE_APP_URL,  ex.: https://app.espacomaljj.com.br)  → login, painel e o app instalado (PWA)
 * Em qualquer outro endereço (vercel.app, localhost) tudo funciona junto, sem redirecionar.
 */
import { demoOrigin, isDemo } from "@/demo/mode";

const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().replace(/\/+$/, "") : null);
const SITE = clean(import.meta.env.VITE_SITE_URL);
const APP = clean(import.meta.env.VITE_APP_URL);

const hostOf = (u: string | null) => { try { return u ? new URL(u).hostname : null; } catch { return null; } };
const SITE_HOST = hostOf(SITE);
const APP_HOST = hostOf(APP);

export type HostKind = "site" | "app" | "any";

export function hostKind(hostname = typeof window !== "undefined" ? window.location.hostname : ""): HostKind {
  if (isDemo()) return "any";
  if (APP_HOST && hostname === APP_HOST) return "app";
  if (SITE_HOST && (hostname === SITE_HOST || hostname === `www.${SITE_HOST}`)) return "site";
  return "any";
}

/** Endereço público do site (links de contrato, links para divulgar). */
export const siteOrigin = () => (isDemo() ? demoOrigin() : SITE ?? window.location.origin);
/** Endereço do painel/app. */
export const appOrigin = () => (isDemo() ? demoOrigin() : APP ?? window.location.origin);

const PANEL = /^\/(admin|arena|entrar|primeiro-acesso|app)(\/|$)/;
const PUBLIC = /^\/(reservar|arenamaljj|contrato|privacidade|termos|bio)(\/|$)/;

/** Para onde mandar a pessoa quando abriu a página no endereço errado (ou null para ficar). */
export function wrongHostTarget(pathname: string, search = "", hash = ""): string | null {
  const kind = hostKind();
  if (kind === "site" && APP && PANEL.test(pathname)) return `${APP}${pathname}${search}${hash}`;
  if (kind === "app" && SITE && PUBLIC.test(pathname)) return `${SITE}${pathname}${search}${hash}`;
  return null;
}

/** Domínio comum aos dois endereços (para o aviso "equipe" valer no site também). */
export function sharedCookieDomain(): string | null {
  if (!SITE_HOST) return null;
  const h = window.location.hostname;
  return h === SITE_HOST || h.endsWith(`.${SITE_HOST}`) ? SITE_HOST : null;
}

/** Marca o navegador como "da equipe": o site não conta as visitas dele nas métricas. */
export function markStaffBrowser() {
  const d = sharedCookieDomain();
  try {
    document.cookie = `maljj_staff=1; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}${d ? `; domain=.${d}` : ""}`;
  } catch { /* sem cookie: segue */ }
}
export const isStaffBrowser = () => {
  try { return /(?:^|;\s*)maljj_staff=1/.test(document.cookie); } catch { return false; }
};
