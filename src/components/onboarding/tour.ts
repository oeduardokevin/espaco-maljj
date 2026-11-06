/** Abre a apresentação do sistema de qualquer tela (ex.: Configurações). */
export const TOUR_EVENT = "maljj:tour";
export type TourStart = "instalar" | "permitir" | "google" | "drive" | undefined;

/** Passo da apresentação para onde voltar depois do login do Google. */
export const TOUR_RETURN_KEY = "maljj-tour-volta";
export function rememberTourReturn(step: "google" | "drive") {
  try { sessionStorage.setItem(TOUR_RETURN_KEY, step); } catch { /* sem armazenamento: volta para o início */ }
}
export function takeTourReturn(): "google" | "drive" | null {
  try {
    const v = sessionStorage.getItem(TOUR_RETURN_KEY);
    sessionStorage.removeItem(TOUR_RETURN_KEY);
    return v === "google" || v === "drive" ? v : null;
  } catch { return null; }
}

export function openTour(start?: TourStart) {
  window.dispatchEvent(new CustomEvent<TourStart>(TOUR_EVENT, { detail: start }));
}

/** Aparelho onde a pessoa já disse "agora não" para as notificações (o app instalado no iPhone guarda à parte). */
export const PUSH_PROMPT_KEY = "maljj-push-prompt";
export function pushPromptDismissed(): boolean {
  try { return localStorage.getItem(PUSH_PROMPT_KEY) === "dismissed"; } catch { return false; }
}
export function dismissPushPrompt() {
  try { localStorage.setItem(PUSH_PROMPT_KEY, "dismissed"); } catch { /* sem armazenamento: aparece de novo, sem problema */ }
}
