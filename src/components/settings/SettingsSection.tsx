import type { LucideIcon } from "lucide-react";

export function SettingsSection({
  icon: Icon, title, description, children,
}: { icon: LucideIcon; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="glass rounded-[26px] p-5 sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/10 text-gold-soft">
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.7} />
        </div>
        <div>
          <h2 className="text-lg font-bold tracking-tight">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}
