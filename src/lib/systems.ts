/**
 * Dois sistemas no mesmo app da equipe (mesmo dono, mesmo CNPJ, um banco só):
 *  - espaco → Espaço Maljj (festas e eventos)  — /admin
 *  - arena  → Arena Maljj (quadra de areia)    — /arena
 * O aparelho lembra o último sistema e a última tela de cada um: o app instalado abre de onde parou.
 */
export type SystemId = "espaco" | "arena";

export interface SystemInfo {
  id: SystemId;
  name: string;
  tagline: string;
  home: string;
}

export const SYSTEMS: Record<SystemId, SystemInfo> = {
  espaco: { id: "espaco", name: "Espaço Maljj", tagline: "Festas e eventos", home: "/admin" },
  arena: { id: "arena", name: "Arena Maljj", tagline: "Quadra de areia", home: "/arena" },
};

export const ALL_SYSTEMS: SystemId[] = ["espaco", "arena"];

const LAST = "maljj:sistema";
const PATH = (id: SystemId) => `maljj:tela:${id}`;

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };

export function systemOfPath(pathname: string): SystemId | null {
  if (pathname === "/arena" || pathname.startsWith("/arena/")) return "arena";
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "espaco";
  return null;
}

/** Guarda a tela atual como "onde parei" do sistema dela. */
export function rememberPath(pathname: string, search = "") {
  const id = systemOfPath(pathname);
  if (!id) return;
  write(LAST, id);
  // A ficha aberta (?reserva=…) não volta sozinha: só a tela.
  const keep = new URLSearchParams(search);
  keep.delete("reserva");
  keep.delete("novo");
  const q = keep.toString();
  write(PATH(id), pathname + (q ? `?${q}` : ""));
}

export function lastSystem(): SystemId | null {
  const v = read(LAST);
  return v === "arena" || v === "espaco" ? v : null;
}

export function lastPathFor(id: SystemId): string {
  const p = read(PATH(id));
  return p && systemOfPath(p.split("?")[0]) === id ? p : SYSTEMS[id].home;
}

/** Para onde levar quem abre o app (ou acabou de entrar): último sistema usado que a pessoa pode ver. */
export function entryPath(allowed: SystemId[] | null | undefined): string {
  const list = allowed?.length ? allowed : ALL_SYSTEMS;
  const last = lastSystem();
  const id = last && list.includes(last) ? last : list[0];
  return lastPathFor(id);
}

/* ── Troca entre sistemas (o App mostra a tela de carregamento) ───────────── */
const SWITCH = "maljj:trocar-sistema";
const READY = "maljj:sistema-pronto";

export function switchSystem(to: SystemId) {
  window.dispatchEvent(new CustomEvent<SystemId>(SWITCH, { detail: to }));
}
export function onSwitchSystem(fn: (to: SystemId) => void) {
  const h = (e: Event) => fn((e as CustomEvent<SystemId>).detail);
  window.addEventListener(SWITCH, h);
  return () => window.removeEventListener(SWITCH, h);
}
/** O layout de cada sistema avisa quando já desenhou a primeira tela. */
export function signalSystemReady(id: SystemId) {
  window.dispatchEvent(new CustomEvent<SystemId>(READY, { detail: id }));
}
export function onSystemReady(fn: (id: SystemId) => void) {
  const h = (e: Event) => fn((e as CustomEvent<SystemId>).detail);
  window.addEventListener(READY, h);
  return () => window.removeEventListener(READY, h);
}

/** Código de cada sistema carregado só quando precisa (e antecipado na troca). */
export const loadSystem: Record<SystemId, () => Promise<{ default: React.ComponentType }>> = {
  espaco: () => import("@/components/layout/AdminLayout"),
  arena: () => import("@/arena/ArenaLayout"),
};
