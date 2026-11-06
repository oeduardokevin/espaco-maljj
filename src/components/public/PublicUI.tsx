import { motion } from "framer-motion";
import { ChevronRight, ExternalLink, MapPin, Navigation, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { rise, springSnappy, springSoft, tap } from "@/lib/motionPresets";
import { FULL_ADDRESS, googleMapsUrl, mapsEmbedUrl, wazeUrl } from "@/lib/venueContent";
import { cn } from "@/lib/utils";

/** Barrinhas de progresso no topo do fluxo (cada uma enche com mola). */
export function StepDashes({ total, current, labels }: { total: number; current: number; labels?: string[] }) {
  return (
    <div className="mb-6">
      <div className="mx-auto flex max-w-[260px] items-center gap-1.5">
        {Array.from({ length: total }).map((_, i) => (
          <div key={i} className="h-[5px] flex-1 overflow-hidden rounded-full bg-tint/[0.09]">
            <motion.div
              className="h-full origin-left rounded-full bg-gradient-to-r from-gold to-gold-deep"
              initial={false}
              animate={{ scaleX: i <= current ? 1 : 0, opacity: i <= current ? 1 : 0.4 }}
              transition={{ ...springSoft, delay: i === current ? 0.08 : 0 }}
            />
          </div>
        ))}
      </div>
      {labels && (
        <motion.p key={current} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={springSoft} className="mt-2 text-center text-[12px] font-semibold text-muted-foreground">
          Etapa {current + 1} de {total} · {labels[current]}
        </motion.p>
      )}
    </div>
  );
}

/** Título de etapa (Fraunces, legível) com subtítulo. */
export function StepHeading({ title, subtitle, className }: { title: string; subtitle?: React.ReactNode; className?: string }) {
  return (
    <motion.div variants={rise} className={cn("mb-5 text-center", className)}>
      <h1 className="font-display text-[28px] leading-[1.15] text-foreground sm:text-[31px]">{title}</h1>
      {subtitle && <p className="mx-auto mt-1.5 max-w-[34ch] text-[14.5px] leading-relaxed text-muted-foreground">{subtitle}</p>}
    </motion.div>
  );
}

/** Barra fixa inferior em vidro (entra com mola). */
export function BottomBar({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ y: 120, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 120, opacity: 0 }}
      transition={springSoft}
      className="fixed inset-x-0 z-40 px-3"
      style={{ bottom: "calc(var(--safe-bottom) + 12px)" }}
    >
      <div className="glass-strong mx-auto flex max-w-[480px] items-center gap-2 rounded-full p-2">{children}</div>
    </motion.div>
  );
}

/** Cartão de ação ("Como podemos te ajudar?"). */
export function ActionCard({
  icon: Icon, title, text, highlight, onClick, href,
}: { icon: React.ElementType; title: string; text: string; highlight?: boolean; onClick?: () => void; href?: string }) {
  const body = (
    <>
      <div className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", highlight ? "bg-ink/12 text-ink" : "bg-gold/12 text-gold-soft")}>
        <Icon className="h-[22px] w-[22px]" />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[15.5px] font-bold", highlight ? "text-ink" : "text-foreground")}>{title}</p>
        <p className={cn("mt-0.5 text-[13px] leading-snug", highlight ? "text-ink/75" : "text-muted-foreground")}>{text}</p>
      </div>
      {href ? <ExternalLink className={cn("h-4 w-4 shrink-0", highlight ? "text-ink/70" : "text-muted-foreground")} /> : <ChevronRight className={cn("h-5 w-5 shrink-0", highlight ? "text-ink/70" : "text-muted-foreground")} />}
    </>
  );
  const cls = cn("flex w-full items-center gap-3.5 rounded-[22px] p-4 text-left", highlight ? "glass-gold" : "surface hover:border-gold/40");
  return href ? (
    <motion.a variants={rise} whileTap={tap} whileHover={{ y: -2 }} transition={springSnappy} href={href} target="_blank" rel="noreferrer" className={cls}>{body}</motion.a>
  ) : (
    <motion.button variants={rise} whileTap={tap} whileHover={{ y: -2 }} transition={springSnappy} onClick={onClick} className={cls}>{body}</motion.button>
  );
}

/** Folha "Onde ficamos": mapa + atalhos para Google Maps e Waze. */
export function MapSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-lg sm:p-0" hideClose>
        <div className="flex items-center justify-between px-5 pb-3 pt-6 sm:pt-5">
          <div>
            <DialogTitle className="font-display text-[22px] font-semibold">Onde ficamos</DialogTitle>
            <DialogDescription className="mt-0.5 flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-gold-soft" /> Justinópolis · Ribeirão das Neves</DialogDescription>
          </div>
          <button onClick={() => onOpenChange(false)} className="grid h-10 w-10 place-items-center rounded-full bg-tint/[0.06] hover:bg-tint/[0.1]" aria-label="Fechar"><X className="h-[18px] w-[18px]" /></button>
        </div>
        <div className="relative h-[300px] bg-tint/[0.05]">
          {open && <iframe title="Mapa do Espaço Maljj" src={mapsEmbedUrl()} className="absolute inset-0 h-full w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
        </div>
        <div className="space-y-3 px-5 pb-[calc(var(--safe-bottom)+20px)] pt-4">
          <p className="text-[14px] font-medium">{FULL_ADDRESS}</p>
          <div className="grid grid-cols-2 gap-2">
            <motion.a whileTap={tap} href={googleMapsUrl()} target="_blank" rel="noreferrer" className="glass-gold inline-flex h-12 items-center justify-center gap-2 rounded-full text-[14px] font-semibold">
              <MapPin className="h-4 w-4" /> Google Maps
            </motion.a>
            <motion.a whileTap={tap} href={wazeUrl()} target="_blank" rel="noreferrer" className="glass inline-flex h-12 items-center justify-center gap-2 rounded-full text-[14px] font-semibold">
              <Navigation className="h-4 w-4 text-gold-soft" /> Waze
            </motion.a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Linha "rótulo …… valor" usada nos resumos. */
export function DataRow({ label, value, strong, accent }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean; accent?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 text-[14px]", strong && "text-[16px]")}>
      <span className={cn(accent ? "font-semibold text-gold-soft" : "text-muted-foreground", strong && "font-semibold text-foreground")}>{label}</span>
      <span className={cn("tabular text-right font-semibold", strong && "font-bold", accent && "text-gold-soft")}>{value}</span>
    </div>
  );
}
