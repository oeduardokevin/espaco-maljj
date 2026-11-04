/**
 * Fundo vivo: luzes douradas bem suaves que se movem devagar atrás do vidro.
 * É o que dá "matéria" para o vidro refratar. Só usa gradientes e transform
 * (barato para o celular); some quando o aparelho pede menos movimento.
 */
const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

export function Ambient({ intensity = 1 }: { intensity?: number }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-background">
      <div
        className="absolute -left-[20%] -top-[25%] h-[75vmax] w-[75vmax] animate-drift rounded-full"
        style={{
          opacity: 0.8 * intensity,
          background: "radial-gradient(closest-side, var(--amb-a), transparent 72%)",
        }}
      />
      <div
        className="absolute -bottom-[30%] -right-[25%] h-[80vmax] w-[80vmax] animate-drift-slow rounded-full"
        style={{
          opacity: 0.7 * intensity,
          background: "radial-gradient(closest-side, var(--amb-b), transparent 75%)",
        }}
      />
      <div
        className="absolute left-[35%] top-[40%] h-[40vmax] w-[40vmax] animate-drift rounded-full"
        style={{
          opacity: 0.45 * intensity,
          animationDelay: "-9s",
          background: "radial-gradient(closest-side, var(--amb-c), transparent)",
        }}
      />
      {/* vinheta (só no escuro) e granulado: tiram o aspecto "digital" do fundo chapado */}
      <div className="absolute inset-0" style={{ background: "radial-gradient(120% 90% at 50% 0%, transparent 40%, var(--amb-vignette))" }} />
      <div className="absolute inset-0 opacity-[0.05] mix-blend-overlay dark:opacity-[0.035]" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}
