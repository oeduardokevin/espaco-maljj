import { cn } from "@/lib/utils";

/** Título da página: serifa fina, sem enfeite. No celular o título já está na barra de cima. */
export function PageHeader({
  title, subtitle, actions, className,
}: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <h1 className="hidden font-display text-[40px] leading-none tracking-wide text-foreground lg:block">{title}</h1>
        {subtitle && <p className="text-[15px] text-muted-foreground lg:mt-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
