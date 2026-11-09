/**
 * Modo demonstração (espacomaljj.com.br/demonstracao).
 *
 * O painel e o site rodam do mesmo jeito, mas com um banco de mentira que vive só no
 * navegador de quem abriu: não existe login, nada é enviado ao servidor e nenhum dado
 * real aparece. Cada visitante mexe nos próprios dados e pode reiniciar quando quiser.
 */
export const DEMO_BASE = "/demonstracao";

export const isDemo = (): boolean =>
  typeof window !== "undefined" && (window.location.pathname === DEMO_BASE || window.location.pathname.startsWith(DEMO_BASE + "/"));

/** Endereço do site da demonstração (links de contrato, reserva…). */
export const demoOrigin = () => `${window.location.origin}${DEMO_BASE}`;
