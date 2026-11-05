/**
 * Peças visuais do painel (Espaço Maljj): todas as telas usam estas, para o sistema
 * ter uma cara só. Paleta: creme + café escuro + dourado, com cores de situação
 * (verde = pago/ok, âmbar = atenção, tijolo = atraso/excluir, azul-aço = informação).
 */
import { forwardRef } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowUpRight, ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tone = "gold" | "espresso" | "success" | "warning" | "danger" | "info" | "plum" | "muted";

export const TONE: Record<Tone, { tile: string; text: string; chip: string; dot: string; bar: string }> = {
  gold: { tile: "bg-gold/15 text-gold-soft", text: "text-gold-soft", chip: "border-gold/40 bg-gold/12 text-gold-soft", dot: "bg-gold", bar: "bg-gold" },
  espresso: { tile: "bg-espresso/[0.08] text-espresso dark:bg-white/[0.08] dark:text-foreground", text: "text-foreground", chip: "border-espresso/20 bg-espresso/[0.06] text-foreground dark:border-white/15 dark:bg-white/[0.06]", dot: "bg-espresso dark:bg-foreground", bar: "bg-espresso dark:bg-foreground/70" },
  success: { tile: "bg-success/12 text-success", text: "text-success", chip: "border-success/30 bg-success/12 text-success", dot: "bg-success", bar: "bg-success" },
  warning: { tile: "bg-warning/14 text-warning", text: "text-warning", chip: "border-warning/35 bg-warning/12 text-warning", dot: "bg-warning", bar: "bg-warning" },
  danger: { tile: "bg-destructive/12 text-destructive", text: "text-destructive", chip: "border-destructive/30 bg-destructive/10 text-destructive", dot: "bg-destructive", bar: "bg-destructive" },
  info: { tile: "bg-info/12 text-info", text: "text-info", chip: "border-info/30 bg-info/10 text-info", dot: "bg-info", bar: "bg-info" },
  plum: { tile: "bg-plum/12 text-plum", text: "text-plum", chip: "border-plum/30 bg-plum/10 text-plum", dot: "bg-plum", bar: "bg-plum" },
  muted: { tile: "bg-tint/[0.06] text-muted-foreground", text: "text-muted-foreground", chip: "border-border bg-tint/[0.05] text-foreground/70", dot: "bg-foreground/35", bar: "bg-foreground/30" },
};

/* ── Ícone em quadradinho colorido ───────────────────────────────────────── */
export function ToneIcon({ icon: Icon, tone = "gold", size = "md", className }: { icon: LucideIcon; tone?: Tone; size?: "sm" | "md" | "lg"; className?: string }) {
  const s = size === "sm" ? "h-8 w-8 rounded-[10px] [&_svg]:h-4 [&_svg]:w-4" : size === "lg" ? "h-12 w-12 rounded-2xl [&_svg]:h-[22px] [&_svg]:w-[22px]" : "h-10 w-10 rounded-xl [&_svg]:h-[18px] [&_svg]:w-[18px]";
  return <span className={cn("grid shrink-0 place-items-center", s, TONE[tone].tile, className)}><Icon strokeWidth={1.8} /></span>;
}

/* ── Etiqueta de situação ─────────────────────────────────────────────── */
export function Chip({ tone = "muted", icon: Icon, dot, children, className }: { tone?: Tone; icon?: LucideIcon; dot?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[12px] font-semibold leading-5", TONE[tone].chip, className)}>
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", TONE[tone].dot)} />}
      {Icon && <Icon className="h-3.5 w-3.5" strokeWidth={2} />}
      {children}
    </span>
  );
}

/* ── Cartão de número (KPI), clicável quando leva a algum lugar ───────────── */
type KpiProps = {
  icon: LucideIcon; label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: Tone;
  to?: string; onClick?: () => void; active?: boolean; badge?: React.ReactNode; loading?: boolean; className?: string;
};
export function KpiCard({ icon, label, value, hint, tone = "gold", to, onClick, active, badge, loading, className }: KpiProps) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <ToneIcon icon={icon} tone={tone} />
        {badge ?? ((to || onClick) && <ArrowUpRight className="h-4 w-4 text-muted-foreground/60 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-gold-soft" />)}
      </div>
      <div className="mt-4">
        {loading ? <div className="skeleton h-8 w-20" /> : <p className="tabular break-words text-[22px] font-bold leading-none tracking-tight sm:text-[28px] lg:text-[30px]">{value}</p>}
        <p className="mt-1.5 text-[13.5px] font-semibold text-foreground/80">{label}</p>
        {hint && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{hint}</p>}
      </div>
    </>
  );
  const cls = cn("card group block p-4 text-left lg:p-5", (to || onClick) && "card-hover", active && "border-gold/60 ring-2 ring-gold/25", className);
  if (to) return <Link to={to} className={cls}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cn(cls, "w-full")} aria-pressed={active}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

/* ── Painel com título ────────────────────────────────────────────────── */
export function Panel({
  icon, tone = "gold", title, subtitle, action, children, className, bodyClassName, id,
}: { icon?: LucideIcon; tone?: Tone; title?: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string; id?: string }) {
  return (
    <section id={id} className={cn("card p-5 sm:p-6", className)}>
      {(title || action) && (
        <header className="mb-4 flex items-start gap-3">
          {icon && <ToneIcon icon={icon} tone={tone} size="sm" className="mt-0.5" />}
          <div className="min-w-0 flex-1">
            {title && <h2 className="text-[17px] font-bold leading-tight tracking-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

/* ── Link "ver tudo" do canto dos painéis ──────────────────────────────── */
export function PanelLink({ to, children, onClick }: { to?: string; children: React.ReactNode; onClick?: () => void }) {
  const cls = "inline-flex items-center gap-0.5 rounded-full px-2.5 py-1 text-[13px] font-semibold text-gold-soft transition-colors hover:bg-gold/10";
  if (to) return <Link to={to} className={cls}>{children}<ChevronRight className="h-4 w-4" /></Link>;
  return <button type="button" onClick={onClick} className={cls}>{children}<ChevronRight className="h-4 w-4" /></button>;
}

/* ── Abas em pílula com a "gota" dourada que desliza ───────────────────── */
export function Segmented<T extends string>({
  value, onChange, options, layoutId, size = "md", className,
}: {
  value: T; onChange: (v: T) => void; layoutId: string; size?: "sm" | "md"; className?: string;
  options: { id: T; label: React.ReactNode; icon?: LucideIcon; count?: number }[];
}) {
  return (
    <div className={cn("no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}>
      <div role="tablist" className="inline-flex gap-0.5 rounded-full border border-border bg-surface p-1 shadow-card">
        {options.map(({ id, label, icon: Icon, count }) => {
          const on = value === id;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={on}
              onClick={() => onChange(id)}
              className={cn(
                "relative flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors",
                size === "sm" ? "h-8 px-3 text-[13px]" : "h-9 px-3.5 text-[14px] sm:px-4",
                on ? "text-espresso-fg" : "text-foreground/65 hover:text-foreground",
              )}
            >
              {on && <motion.span layoutId={layoutId} className="absolute inset-0 rounded-full bg-espresso shadow-[0_6px_16px_-8px_rgb(var(--shadow-rgb)/0.7)] dark:bg-gold/90" transition={{ type: "spring", stiffness: 520, damping: 40 }} />}
              {Icon && <Icon className={cn("relative h-4 w-4", on ? "text-gold-bright dark:text-ink" : "")} />}
              <span className={cn("relative", on && "dark:text-ink")}>{label}</span>
              {count != null && (
                <span className={cn("relative tabular rounded-full px-1.5 text-[11.5px] leading-[18px]", on ? "bg-white/15 dark:bg-black/15 dark:text-ink" : "bg-tint/[0.07]")}>{count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── Botão redondo só com ícone (ações da tabela) ───────────────────────── */
export const IconAction = forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; tone?: Tone }>(
  ({ icon: Icon, label, tone = "muted", className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      title={label}
      aria-label={label}
      className={cn(
        "grid h-9 w-9 place-items-center rounded-full transition-colors",
        tone === "muted" ? "text-foreground/70 hover:bg-tint/[0.07] hover:text-foreground" : cn(TONE[tone].text, "hover:bg-current/10 hover:bg-tint/[0.06]"),
        className,
      )}
      {...props}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
    </button>
  ),
);
IconAction.displayName = "IconAction";

/* ── Barra de progresso ───────────────────────────────────────────────── */
export function Progress({ value, tone = "gold", className }: { value: number; tone?: Tone; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-tint/[0.08]", className)}>
      <motion.div className={cn("h-full rounded-full", TONE[tone].bar)} initial={{ width: 0 }} animate={{ width: `${v}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
    </div>
  );
}

/* ── Atalho grande (ações rápidas) ────────────────────────────────────── */
export function QuickAction({ icon, tone, label, hint, onClick, to }: { icon: LucideIcon; tone: Tone; label: string; hint?: string; onClick?: () => void; to?: string }) {
  const body = (
    <>
      <ToneIcon icon={icon} tone={tone} size="lg" className="transition-transform duration-300 ease-liquid group-hover:scale-110" />
      <span className="mt-3 block text-[14px] font-bold">{label}</span>
      {hint && <span className="mt-0.5 block text-[12px] text-muted-foreground">{hint}</span>}
    </>
  );
  const cls = "card card-hover group flex flex-col items-center px-3 py-5 text-center";
  if (to) return <Link to={to} className={cls}>{body}</Link>;
  return <button type="button" onClick={onClick} className={cls}>{body}</button>;
}

/* ── Linha de lista clicável ──────────────────────────────────────────── */
export function RowButton({ children, onClick, className }: { children: React.ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={cn("group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-tint/[0.045] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50", className)}>
      {children}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-gold-soft" />
    </button>
  );
}

/* ── Avatar com iniciais e cor estável por nome ────────────────────────── */
const AV = ["bg-gold/20 text-gold-soft", "bg-success/15 text-success", "bg-info/15 text-info", "bg-plum/15 text-plum", "bg-warning/15 text-warning", "bg-espresso/10 text-espresso dark:bg-white/10 dark:text-foreground"];
export function Avatar({ name, className }: { name: string; className?: string }) {
  const p = (name || "?").trim().split(/\s+/);
  const ini = ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "?";
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full text-[13px] font-bold", AV[h % AV.length], className)}>{ini}</span>;
}

/* ── Etapas (contrato: criado → enviado → assinado → sinal → quitado) ───── */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div className="flex items-start">
      {steps.map((s, i) => {
        const done = i < current, on = i === current;
        return (
          <div key={s} className="flex flex-1 flex-col items-center last:flex-none">
            <div className="flex w-full items-center">
              <span className={cn(
                "relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-[11px] font-bold transition-colors",
                done ? "border-gold bg-gold text-ink" : on ? "border-gold bg-surface text-gold-soft" : "border-border bg-surface text-muted-foreground",
              )}>
                {done ? "✓" : i + 1}
              </span>
              {i < steps.length - 1 && <span className={cn("h-[2px] flex-1", i < current ? "bg-gold" : "bg-border")} />}
            </div>
            <span className={cn("mt-1.5 -ml-0 w-14 text-center text-[11px] font-semibold leading-tight", done || on ? "text-gold-soft" : "text-muted-foreground")} style={{ marginRight: i < steps.length - 1 ? "auto" : 0 }}>{s}</span>
          </div>
        );
      })}
    </div>
  );
}
