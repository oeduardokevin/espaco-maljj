import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Número de destaque (KPI). `glass` só nos cartões principais do topo. */
export function StatCard({
  label, value, hint, icon: Icon, glass = false, className,
}: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: LucideIcon; glass?: boolean; className?: string }) {
  return (
    <div className={cn(glass ? "glass" : "surface", "rounded-[22px] p-4 lg:p-5", className)}>
      <div className="flex items-center justify-between">
        <span className="label">{label}</span>
        {Icon && <Icon className="h-4 w-4 text-gold-soft" strokeWidth={1.6} />}
      </div>
      <div className="tabular mt-3 text-[26px] font-bold leading-none tracking-tight text-foreground lg:text-[30px]">{value}</div>
      {hint && <div className="mt-2 text-[13px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
