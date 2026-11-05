import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle, Bell, CalendarClock, CalendarHeart, CheckCheck, FileSignature, PartyPopper, Receipt, Settings2, Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useNotifications, type AppNotification } from "@/data/queries";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

const ICON: Record<string, { icon: typeof Bell; tone: string }> = {
  reserva_site: { icon: PartyPopper, tone: "bg-gold/15 text-gold-soft" },
  contrato_criado: { icon: FileSignature, tone: "bg-tint/[0.07] text-foreground/75" },
  contrato_assinado: { icon: FileSignature, tone: "bg-success/12 text-success" },
  comprovante: { icon: Receipt, tone: "bg-warning/12 text-warning" },
  pagamento: { icon: Wallet, tone: "bg-success/12 text-success" },
  sinal_dinheiro: { icon: Wallet, tone: "bg-gold/15 text-gold-soft" },
  pre_expirada: { icon: CalendarClock, tone: "bg-tint/[0.07] text-foreground/75" },
  vespera: { icon: CalendarHeart, tone: "bg-gold/15 text-gold-soft" },
  restante_vence: { icon: CalendarClock, tone: "bg-warning/12 text-warning" },
  restante_atrasado: { icon: AlertTriangle, tone: "bg-destructive/10 text-destructive" },
  google_off: { icon: AlertTriangle, tone: "bg-destructive/10 text-destructive" },
  google_on: { icon: CalendarHeart, tone: "bg-success/12 text-success" },
};

function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "agora";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

/**
 * Tempo real: aviso novo chega na hora (com o painel aberto). Usar UMA vez (no layout):
 * dois canais com o mesmo nome derrubam a tela.
 */
export function useNotificationsRealtime() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  useEffect(() => {
    let ch: ReturnType<typeof supabase.channel> | null = null;
    try {
      ch = supabase
        .channel(`avisos-${Math.random().toString(36).slice(2, 8)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (p) => {
          const n = p.new as AppNotification;
          qc.invalidateQueries({ queryKey: ["notifications"] });
          toast(n.title, {
            description: n.body ?? undefined,
            action: n.url ? { label: "Abrir", onClick: () => navigate(n.url!) } : undefined,
            duration: 8000,
          });
        })
        .subscribe();
    } catch (e) {
      console.error("[avisos] tempo real indisponível", e);
    }
    return () => { if (ch) supabase.removeChannel(ch); };
  }, [qc, navigate]);
}

/** Sino com o número de avisos não lidos + lista. */
export function NotificationBell({ className }: { className?: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data } = useNotifications();
  const [open, setOpen] = useState(false);

  const isRead = (n: AppNotification) => !!user && n.read_by.includes(user.id);
  const unread = useMemo(() => (data ?? []).filter((n) => !isRead(n)).length, [data, user]); // eslint-disable-line react-hooks/exhaustive-deps

  async function markAll() {
    await supabase.rpc("notifications_mark_read", { p_ids: null });
    qc.invalidateQueries({ queryKey: ["notifications"] });
  }

  async function go(n: AppNotification) {
    if (!isRead(n)) {
      supabase.rpc("notifications_mark_read", { p_ids: [n.id] }).then(() => qc.invalidateQueries({ queryKey: ["notifications"] }));
    }
    setOpen(false);
    if (n.url) navigate(n.url);
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={cn("relative grid h-9 w-9 place-items-center rounded-full text-foreground/80 transition-colors hover:bg-tint/[0.06] hover:text-foreground", className)}
        aria-label={unread ? `Avisos (${unread} novos)` : "Avisos"}
        title="Avisos"
      >
        <Bell className="h-[18px] w-[18px]" />
        <AnimatePresence>
          {unread > 0 && (
            <motion.span
              key="badge"
              initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 26 }}
              className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-destructive px-1 text-[10.5px] font-bold leading-none text-white"
            >
              {unread > 9 ? "9+" : unread}
            </motion.span>
          )}
        </AnimatePresence>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle>Avisos</DialogTitle>
              <DialogDescription className="mt-1">{unread ? `${unread} ${unread === 1 ? "novo" : "novos"}` : "Tudo em dia."}</DialogDescription>
            </div>
            {unread > 0 && (
              <button onClick={markAll} className="mt-1 inline-flex items-center gap-1.5 text-[13px] font-semibold text-gold-soft"><CheckCheck className="h-4 w-4" /> Marcar como lidos</button>
            )}
          </div>

          {!data?.length ? (
            <div className="py-10 text-center text-[14px] text-muted-foreground">
              <Bell className="mx-auto mb-3 h-8 w-8 opacity-40" />
              Nenhum aviso ainda. Contratos, comprovantes, pagamentos e lembretes aparecem aqui.
            </div>
          ) : (
            <div className="-mx-2 space-y-1">
              {data.map((n) => {
                const ic = ICON[n.kind] ?? { icon: Bell, tone: "bg-tint/[0.07] text-foreground/75" };
                const read = isRead(n);
                return (
                  <button key={n.id} onClick={() => go(n)} className={cn("flex w-full items-start gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors hover:bg-tint/[0.05]", !read && "bg-gold/[0.06]")}>
                    <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", ic.tone)}><ic.icon className="h-[17px] w-[17px]" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={cn("truncate text-[14.5px]", read ? "font-medium" : "font-bold")}>{n.title}</span>
                        <span className="shrink-0 text-[11.5px] text-muted-foreground">{ago(n.created_at)}</span>
                      </span>
                      {n.body && <span className="line-clamp-2 block text-[13px] text-muted-foreground">{n.body}</span>}
                    </span>
                    {!read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-gold" />}
                  </button>
                );
              })}
            </div>
          )}
          <button onClick={() => { setOpen(false); navigate("/admin/configuracoes?aba=avisos"); }} className="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-muted-foreground hover:text-foreground">
            <Settings2 className="h-4 w-4" /> Notificações no celular
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}
