import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { useGoogleStatus } from "@/data/queries";

/** Aviso no topo do painel quando a conexão com o Google Agenda cai. */
export function GoogleAlert() {
  const { data: g } = useGoogleStatus(false);
  const { pathname, search } = useLocation();
  const onPage = pathname === "/admin/configuracoes" && search.includes("aba=google");
  const show = g?.status === "erro" && !onPage;
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="mx-auto mb-4 w-full max-w-[1120px] lg:mx-0">
          <Link
            to="/admin/configuracoes?aba=google"
            className="flex items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/[0.07] px-4 py-3 text-[13.5px] backdrop-blur transition hover:bg-destructive/[0.11]"
          >
            <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" />
            <span className="min-w-0 flex-1">
              <b className="font-semibold">Google Agenda desconectado.</b>{" "}
              <span className="hidden text-muted-foreground sm:inline">As reservas novas não estão indo para o Google.</span>
            </span>
            <span className="flex shrink-0 items-center gap-0.5 font-semibold text-destructive">Reconectar <ChevronRight className="h-4 w-4" /></span>
          </Link>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
