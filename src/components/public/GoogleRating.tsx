import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Star } from "lucide-react";
import { motion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { googleReviewsUrl, ratingText, reviewsText, type GoogleInfo } from "@/lib/google";
import { track } from "@/lib/track";
import { cn } from "@/lib/utils";

/** Nota do Google vinda das configurações (mesma consulta da página de reserva). */
export function useGoogleInfo(): GoogleInfo | null {
  const { data } = useQuery({
    queryKey: ["public-info"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("public_booking_info");
      if (error) throw error;
      return data as Record<string, unknown>;
    },
    staleTime: 5 * 60_000,
  });
  const g = (data?.google ?? null) as GoogleInfo | null;
  return g && g.place_id && g.count ? g : null;
}

function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex gap-0.5 text-[#E8A317]", className)} aria-hidden>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className={cn("h-[15px] w-[15px]", i < Math.round(value) ? "fill-current" : "opacity-30")} />
      ))}
    </span>
  );
}

/** Selo compacto (página inicial). */
export function GoogleRatingPill({ g, where }: { g: GoogleInfo; where: string }) {
  return (
    <a
      href={googleReviewsUrl(g.place_id)}
      target="_blank"
      rel="noreferrer"
      onClick={() => track("incluso", `google-${where}`)}
      className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/80 px-3.5 py-2 text-[13px] font-semibold shadow-card backdrop-blur hover:border-gold/45"
    >
      <Stars value={Number(g.rating ?? 5)} />
      <span>{ratingText(g.rating)}</span>
      <span className="text-muted-foreground">· {reviewsText(g.count)} no Google</span>
    </a>
  );
}

/** Cartão completo (etapa “O espaço” da reserva). */
export function GoogleRatingCard({ g, where }: { g: GoogleInfo; where: string }) {
  return (
    <motion.a
      href={googleReviewsUrl(g.place_id)}
      target="_blank"
      rel="noreferrer"
      onClick={() => track("incluso", `google-${where}`)}
      whileTap={{ scale: 0.98 }}
      className="surface flex items-center gap-4 rounded-[22px] p-4 hover:border-gold/40"
    >
      <div className="text-center">
        <p className="font-display text-[30px] font-semibold leading-none tabular">{ratingText(g.rating)}</p>
        <Stars value={Number(g.rating ?? 5)} className="mt-1" />
      </div>
      <div className="min-w-0 flex-1 border-l border-border/70 pl-4">
        <p className="text-[15px] font-bold leading-tight">{reviewsText(g.count)} no Google</p>
        <p className="mt-0.5 text-[13px] text-muted-foreground">Veja o que as famílias que já fizeram festa aqui disseram.</p>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
    </motion.a>
  );
}
