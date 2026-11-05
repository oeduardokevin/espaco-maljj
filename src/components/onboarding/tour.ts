/** Abre a apresentação do sistema de qualquer tela (ex.: Configurações). */
export const TOUR_EVENT = "maljj:tour";
export type TourStart = "instalar" | "permitir" | undefined;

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
