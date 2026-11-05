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
 * em vidro que flutua solto do topo (não encosta na borda da tela).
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
    <div className="relative min-h-[100dvh]">
      <Ambient intensity={0.75} />
      <header className="sticky top-0 z-30 px-3 pt-[calc(var(--safe-top)+12px)] sm:pt-[calc(var(--safe-top)+18px)]">
        <motion.div
          initial={{ y: -24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={springSoft}
          className={cn(
            "glass-strong mx-auto flex h-[60px] max-w-[480px] items-center gap-3 rounded-full pl-4 pr-2 duration-300",
            scrolled ? "shadow-[0_14px_40px_-18px_rgb(60_40_10/0.45)]" : "",
          )}
        >
          <Link to="/" aria-label="Início" className="flex min-w-0 flex-1 items-center gap-3">
            <Logo className="w-[104px] shrink-0" />
            {subtitle && <span className="hidden truncate border-l border-border pl-3 text-[12px] font-semibold text-muted-foreground min-[400px]:block">{subtitle}</span>}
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
        </motion.div>
      </header>
      <main className="mx-auto max-w-[480px] px-4 pb-[calc(var(--safe-bottom)+128px)] pt-5">{children}</main>
    </div>
  );
}
