import type { LucideIcon } from "lucide-react";
import { ToneIcon, type Tone } from "@/components/kit";
import { cn } from "@/lib/utils";

/** Título da página com ícone. No celular o título já está na barra de cima: aqui fica só o subtítulo. */
export function PageHeader({
  title, subtitle, actions, className, icon, tone = "gold",
}: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; className?: string; icon?: LucideIcon; tone?: Tone }) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="flex min-w-0 items-center gap-4">
        {icon && <ToneIcon icon={icon} tone={tone} size="lg" className="hidden lg:grid" />}
        <div className="min-w-0">
          <h1 className="hidden font-display text-[34px] leading-none text-foreground lg:block">{title}</h1>
          {subtitle && <p className="text-[14.5px] text-muted-foreground lg:mt-1.5">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
