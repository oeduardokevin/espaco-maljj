import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { CalendarHeart, MessageCircle } from "lucide-react";
import { Ambient } from "@/components/brand/Ambient";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { VENUE, whatsappLink } from "@/lib/venue";
import { GoogleRatingPill, useGoogleInfo } from "@/components/public/GoogleRating";
import { track } from "@/lib/track";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Página pública provisória (etapa 1). O site completo — fotos, tour 360°,
 * valores, calendário e reserva online — entra na etapa 3.
 */
export default function PublicHome() {
  const google = useGoogleInfo();
  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center">
      <Ambient />
      <ThemeToggle className="absolute right-4 top-[calc(var(--safe-top)+16px)] z-10" />
      <motion.div
        initial={{ opacity: 0, y: 16, filter: "blur(10px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 1.1, ease: EASE }}
      >
        <Logo className="mx-auto w-[260px] sm:w-[340px]" />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.35, ease: EASE }}
        className="mt-10 max-w-md"
      >
        <div className="hairline mx-auto mb-8 w-40" />
        <p className="font-display text-[28px] leading-snug sm:text-[32px]">
          Seu evento, do seu jeito.
        </p>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
          Piscina aquecida, playground de 3 andares e 12 horas de evento em {VENUE.district}.
          Veja as datas livres e reserve online em poucos minutos.
        </p>
        {google && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="mt-5">
            <GoogleRatingPill g={google} where="inicio" />
          </motion.div>
        )}
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Button asChild size="lg">
            <Link to="/reservar" onClick={() => track("cta_reservar", "inicio")}><CalendarHeart /> Ver datas e reservar</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href={whatsappLink("Olá! Quero saber das datas disponíveis no Espaço Maljj.")} target="_blank" rel="noreferrer">
              <MessageCircle /> {VENUE.whatsappLabel}
            </a>
          </Button>
        </div>
      </motion.div>

      <nav className="absolute bottom-[calc(var(--safe-bottom)+20px)] flex items-center gap-3 text-sm font-medium text-muted-foreground/80">
        <Link to="/privacidade" className="transition-colors hover:text-muted-foreground">Privacidade</Link>
        <span aria-hidden>·</span>
        <Link to="/termos" className="transition-colors hover:text-muted-foreground">Termos</Link>
        <span aria-hidden>·</span>
        <Link to="/entrar" className="transition-colors hover:text-muted-foreground">Área da equipe</Link>
      </nav>
    </div>
  );
}
