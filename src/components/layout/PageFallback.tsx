export function PageFallback() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Carregando">
      <div className="skeleton h-9 w-48" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24" />)}
      </div>
      <div className="skeleton h-56" />
    </div>
  );
}

/** Tela cheia enquanto a sessão é lida do aparelho. */
export function BootScreen() {
  return (
    <div className="fixed inset-0 grid place-items-center bg-background">
      <img src="/brand/marca-maljj.svg" alt="" className="w-11 animate-pulse opacity-90" />
    </div>
  );
}
