import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon, title, text, action, className,
}: { icon: LucideIcon; title: string; text?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("surface flex flex-col items-center rounded-[26px] px-6 py-12 text-center", className)}>
      <div className="glass mb-5 grid h-14 w-14 place-items-center rounded-2xl text-gold-soft">
        <Icon className="h-6 w-6" strokeWidth={1.5} />
      </div>
      <p className="font-display text-2xl tracking-wide text-foreground">{title}</p>
      {text && <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-muted-foreground">{text}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
