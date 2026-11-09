/**
 * Push no navegador: liga/desliga as notificações neste aparelho.
 * iPhone: só funciona com o painel instalado na Tela de Início (iOS 16.4+), aberto pelo ícone.
 */
import { supabase } from "@/integrations/supabase/client";
import { isDemo } from "@/demo/mode";
import { toast } from "sonner";

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

function urlB64ToUint8Array(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function swRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  await navigator.serviceWorker.register(import.meta.env.PROD ? "/sw.js" : "/sw.js?dev=1");
  return navigator.serviceWorker.ready;
}

const DEMO_PUSH = "demo-push-on";
const demoOn = () => { try { return localStorage.getItem(DEMO_PUSH) === "1"; } catch { return false; } };

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (isDemo()) return demoOn() ? ({ endpoint: "https://demonstracao.invalid/aparelho", unsubscribe: async () => true } as unknown as PushSubscription) : null;
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /iphone/i.test(ua) ? "iPhone" : /ipad/i.test(ua) ? "iPad" : /android/i.test(ua) ? "Android" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "Mac" : "Computador";
  const br = /edg\//i.test(ua) ? "Edge" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "Navegador";
  return `${os} · ${br}${isStandalone() ? " (app)" : ""}`;
}

/** Pede permissão e cadastra este aparelho. Devolve uma mensagem de erro amigável ou null. */
export async function enablePush(): Promise<string | null> {
  if (isDemo()) {
    try { localStorage.setItem(DEMO_PUSH, "1"); } catch { /* segue */ }
    await supabase.from("push_subscriptions").delete().eq("endpoint", "https://demonstracao.invalid/aparelho");
    await supabase.from("push_subscriptions").insert({ endpoint: "https://demonstracao.invalid/aparelho", label: deviceLabel() });
    return null;
  }
  if (!pushSupported()) {
    return isIOS() && !isStandalone()
      ? "No iPhone, primeiro instale o painel na Tela de Início (Compartilhar → Adicionar à Tela de Início) e abra por lá."
      : "Este navegador não aceita notificações.";
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return "As notificações foram bloqueadas. Libere nas configurações do navegador para este site.";

  const { data: key, error } = await supabase.rpc("push_public_key");
  if (error || !key) return "Não foi possível preparar as notificações. Tente de novo.";

  const reg = await swRegistration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(key as string) });

  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Entre no painel de novo.";
  await supabase.from("push_subscriptions").delete().eq("endpoint", j.endpoint);
  const { error: e2 } = await supabase.from("push_subscriptions").insert({
    user_id: auth.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
    label: deviceLabel(), user_agent: navigator.userAgent.slice(0, 300),
  });
  return e2 ? "Não foi possível salvar este aparelho. Tente de novo." : null;
}

export async function disablePush() {
  if (isDemo()) {
    try { localStorage.removeItem(DEMO_PUSH); } catch { /* segue */ }
    await supabase.from("push_subscriptions").delete().eq("endpoint", "https://demonstracao.invalid/aparelho");
    return;
  }
  const sub = await currentSubscription();
  if (!sub) return;
  await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe().catch(() => undefined);
}

export async function sendTestPush(): Promise<{ sent: number; devices: number }> {
  const { data, error } = await supabase.functions.invoke("notificar", { body: { test: true } });
  if (error) throw error;
  return data as { sent: number; devices: number };
}

/** Mostra um aviso só neste aparelho, sem passar pelo servidor (confere permissão e service worker). */
export async function testHere(): Promise<string | null> {
  if (isDemo()) {
    toast("Nova pré-reserva pelo site", { description: "Camila Souza · sáb · 10h às 22h · R$ 900,00. Aguardando assinatura e sinal.", duration: 6000 });
    return null;
  }
  if (!pushSupported()) return "Este aparelho não aceita notificações por aqui.";
  if (Notification.permission !== "granted") return "Este aparelho ainda não deu permissão para notificações.";
  const reg = await swRegistration();
  await reg.showNotification("Teste deste aparelho", {
    body: "Se você está vendo isto, as notificações aparecem aqui.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: "teste-local",
    data: { url: "/admin/configuracoes?aba=avisos" },
  });
  return null;
}
