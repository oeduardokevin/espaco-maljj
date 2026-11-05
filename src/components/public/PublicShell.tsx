import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { MessageCircle } from "lucide-react";
import { Ambient } from "@/components/brand/Ambient";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { whatsappLink } from "@/lib/venue";
import { springSoft, tap } from "@/lib/motionPresets";
import { cn } from "@/lib/utils";

/**
 * Moldura das páginas públicas (reserva e contrato): fundo vivo e um header
 * fixo em vidro, de ponta a ponta, com logo, subtítulo, WhatsApp e tema.
 */
export function PublicShell({
  children, subtitle, whatsText = "Olá! Tenho uma dúvida sobre a reserva no Espaço Maljj.",
}: { children: React.ReactNode; subtitle?: string; whatsText?: string }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <div className="relative min-h-[100dvh] overflow-x-clip">
      <Ambient intensity={0.75} />
      {/* Header fixo de ponta a ponta, em vidro, com um fio dourado no topo. */}
      <motion.header
        initial={{ y: -16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={springSoft}
        className={cn(
          "glass-strong fixed inset-x-0 top-0 z-40 !rounded-none border-b border-gold/30 pt-safe before:hidden",
          scrolled && "shadow-[0_12px_32px_-20px_rgb(60_40_10/0.5)]",
        )}
      >
        <div aria-hidden className="h-[3px] bg-gradient-to-r from-gold-deep via-gold to-gold-deep" />
        <div className="mx-auto flex h-16 max-w-[560px] items-center gap-3 px-4">
          <Link to="/" aria-label="Início" className="flex min-w-0 flex-1 items-center gap-3">
            <Logo className="w-[108px] shrink-0" />
            {subtitle && (
              <span className="truncate border-l border-gold/30 pl-3 text-[12.5px] font-semibold text-muted-foreground">{subtitle}</span>
            )}
          </Link>
          <motion.a
            whileTap={tap}
            href={whatsappLink(whatsText)}
            target="_blank"
            rel="noreferrer"
            aria-label="Falar no WhatsApp"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-success/10 text-success hover:bg-success/15"
          >
            <MessageCircle className="h-[19px] w-[19px]" />
          </motion.a>
          <ThemeToggle />
        </div>
      </motion.header>
      <main className="mx-auto max-w-[480px] px-4 pb-[calc(var(--safe-bottom)+128px)] pt-[calc(var(--safe-top)+88px)]">{children}</main>
    </div>
  );
}
