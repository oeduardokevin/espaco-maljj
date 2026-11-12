import { ArrowLeftRight } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { isDemo } from "@/demo/mode";
import { loadSystem, switchSystem, SYSTEMS, type SystemId } from "@/lib/systems";
import { cn } from "@/lib/utils";

/** Quem pode ver os dois sistemas. */
export function useCanSwitch(): boolean {
  const { profile } = useAuth();
  if (isDemo()) return false;
  const s = profile?.systems ?? [];
  return s.includes("espaco") && s.includes("arena");
}

const preload = (to: SystemId) => () => { void loadSystem[to](); };

function TargetMark({ to, className }: { to: SystemId; className?: string }) {
  return to === "arena" ? (
    <img src="/brand/arena/selo.webp" alt="" className={cn("rounded-full", className)} draggable={false} />
  ) : (
    <span className={cn("grid place-items-center rounded-full bg-[#1d1610] ring-1 ring-[#c69c38]/50", className)}>
      <img src="/brand/marca-maljj.svg" alt="" className="w-[62%]" draggable={false} />
    </span>
  );
}

/**
 * Cartão "trocar de sistema" para a barra lateral (computador).
 * `tone` segue o fundo onde ele está: as duas barras laterais são escuras.
 */
export function SystemSwitchCard({ to, collapsed = false, className }: { to: SystemId; collapsed?: boolean; className?: string }) {
  if (!useCanSwitch()) return null;
  const info = SYSTEMS[to];
  return (
    <button
      type="button"
      onClick={() => switchSystem(to)}
      onPointerEnter={preload(to)}
      onFocus={preload(to)}
      title={collapsed ? `Ir para ${info.name}` : undefined}
      aria-label={`Ir para ${info.name}`}
      className={cn(
        "group relative flex w-full items-center rounded-xl text-left transition-colors duration-200",
        collapsed ? "justify-center p-1.5" : "gap-3 bg-white/[0.05] p-2 pr-3 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.09]",
        className,
      )}
    >
      <TargetMark to={to} className="h-9 w-9 shrink-0 shadow-[0_6px_16px_-8px_rgb(0_0_0/0.8)]" />
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-white/50">Trocar para</span>
            <span className="block truncate text-[14px] font-semibold text-white/90">{info.name}</span>
          </span>
          <ArrowLeftRight className="h-4 w-4 text-white/45 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:text-white/80" />
        </>
      )}
    </button>
  );
}

/** Botão redondo para a barra de cima do celular. */
export function SystemSwitchButton({ to, className }: { to: SystemId; className?: string }) {
  if (!useCanSwitch()) return null;
  const info = SYSTEMS[to];
  return (
    <button
      type="button"
      onClick={() => switchSystem(to)}
      onPointerDown={preload(to)}
      aria-label={`Trocar para ${info.name}`}
      title={`Trocar para ${info.name}`}
      className={cn("relative grid h-9 w-9 place-items-center rounded-full transition-transform active:scale-95", className)}
    >
      <TargetMark to={to} className="h-9 w-9 ring-2 ring-background" />
      <span className="absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full bg-foreground text-background ring-2 ring-background">
        <ArrowLeftRight className="h-2.5 w-2.5" strokeWidth={2.6} />
      </span>
    </button>
  );
}
