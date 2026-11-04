import { cn } from "@/lib/utils";

/** Logo oficial (vetor extraído do PDF da marca). */
export function Logo({ className, alt = "Espaço Maljj — festas e eventos" }: { className?: string; alt?: string }) {
  return (
    <img
      src="/brand/logo-maljj.svg"
      alt={alt}
      draggable={false}
      className={cn("pointer-events-none h-auto select-none", className)}
    />
  );
}

/** Só as taças — usado onde o espaço é pequeno (ícone, barra do celular). */
export function Mark({ className }: { className?: string }) {
  return (
    <img
      src="/brand/marca-maljj.svg"
      alt=""
      aria-hidden
      draggable={false}
      className={cn("pointer-events-none h-auto select-none", className)}
    />
  );
}
