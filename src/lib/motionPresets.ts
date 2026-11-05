import type { Transition, Variants } from "framer-motion";

/** Molas usadas no site público: rápidas no toque, macias na troca de tela. */
export const springSnappy: Transition = { type: "spring", stiffness: 520, damping: 36, mass: 0.8 };
export const springSoft: Transition = { type: "spring", stiffness: 230, damping: 28, mass: 0.9 };
export const springBouncy: Transition = { type: "spring", stiffness: 340, damping: 20, mass: 0.8 };

/**
 * Troca de etapa com direção: a tela nova entra pelo lado do avanço e os
 * blocos de dentro aparecem em cascata. Sem animação de saída de propósito:
 * a tela anterior sai na hora, então nunca fica uma tela "presa" em branco
 * esperando a outra terminar de sair.
 */
export const stepVariants: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir >= 0 ? 36 : -36 }),
  center: {
    opacity: 1,
    x: 0,
    transition: { ...springSoft, staggerChildren: 0.05, delayChildren: 0.03 },
  },
};

/** Bloco que sobe suavemente dentro de uma etapa (herda o "center" do pai). */
export const rise: Variants = {
  enter: { opacity: 0, y: 18, scale: 0.985 },
  center: { opacity: 1, y: 0, scale: 1, transition: springSoft },
  exit: { opacity: 0 },
};

/** Lista em cascata independente (quando não está dentro de uma etapa). */
export const listParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.045, delayChildren: 0.04 } },
};
export const listItem: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: springSoft },
};

export const tap = { scale: 0.97 };
export const hoverLift = { y: -2 };
