/** Ações globais do painel, chamadas de qualquer tela (o layout escuta e abre a janela certa). */
import type { Client } from "@/lib/types";

export type NewReservationOptions = { date?: string; client?: Client | null };

const NEW_RES = "maljj:nova-reserva";
const SEARCH = "maljj:busca";

export function openNewReservation(opts: NewReservationOptions = {}) {
  window.dispatchEvent(new CustomEvent<NewReservationOptions>(NEW_RES, { detail: opts }));
}
export function onNewReservation(fn: (o: NewReservationOptions) => void) {
  const h = (e: Event) => fn((e as CustomEvent<NewReservationOptions>).detail ?? {});
  window.addEventListener(NEW_RES, h);
  return () => window.removeEventListener(NEW_RES, h);
}

export function openSearch() {
  window.dispatchEvent(new Event(SEARCH));
}
export function onOpenSearch(fn: () => void) {
  window.addEventListener(SEARCH, fn);
  return () => window.removeEventListener(SEARCH, fn);
}
