/** App aberto pelo ícone da tela inicial (iPhone/Android). */
export function isStandalonePWA(): boolean {
  try {
    return (
      ("standalone" in window.navigator && (window.navigator as { standalone?: boolean }).standalone === true) ||
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches
    );
  } catch {
    return false;
  }
}

/* ── Instalar o app (Android / Chrome / Edge no computador) ─────────────── */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPrompt;
    listeners.forEach((fn) => fn());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((fn) => fn());
  });
}

/** true quando o navegador deixa instalar o app com um botão (não existe no iPhone). */
export const canPromptInstall = () => !!deferred;
export function onInstallAvailability(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
/** Abre a janela de instalação do navegador. Devolve true se a pessoa instalou. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const d = deferred;
  deferred = null;
  await d.prompt();
  const { outcome } = await d.userChoice;
  listeners.forEach((fn) => fn());
  return outcome === "accepted";
}
