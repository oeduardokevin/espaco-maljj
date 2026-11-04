import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MessageCircle } from "lucide-react";
import { Ambient } from "@/components/brand/Ambient";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { VENUE, whatsappLink } from "@/lib/venue";

/** Moldura das páginas públicas (reserva, contrato): logo, tema, WhatsApp. */
export function PublicShell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <div className="relative min-h-[100dvh]">
      <Ambient intensity={0.8} />
      <header className="sticky top-0 z-30 px-2 pt-safe sm:px-4">
        <div
          className={`mx-auto flex items-center justify-between transition-all duration-300 ${wide ? "max-w-5xl" : "max-w-2xl"} ${
            scrolled ? "glass-strong mt-2 h-14 rounded-full pl-5 pr-2" : "h-16 px-2 sm:px-0"
          }`}
        >
          <Link to="/" aria-label="Início"><Logo className={`transition-all duration-300 ${scrolled ? "w-[104px]" : "w-[132px]"}`} /></Link>
          <div className="flex items-center gap-2">
            <a
              href={whatsappLink("Olá! Tenho uma dúvida sobre a reserva no Espaço Maljj.")}
              target="_blank"
              rel="noreferrer"
              className="glass inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold text-success"
            >
              <MessageCircle className="h-4 w-4" /> <span className="hidden sm:inline">Dúvidas?</span>
            </a>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className={`mx-auto px-4 pb-[calc(var(--safe-bottom)+120px)] pt-2 ${wide ? "max-w-5xl" : "max-w-2xl"}`}>{children}</main>
      <footer className="pb-[calc(var(--safe-bottom)+24px)] text-center text-[12px] text-muted-foreground">
        {VENUE.legalName} · CNPJ {VENUE.cnpj}<br />{VENUE.address}, {VENUE.district} – {VENUE.city}/{VENUE.state}
      </footer>
    </div>
  );
}
