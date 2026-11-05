import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion, LayoutGroup } from "framer-motion";
import { LogOut, MoreHorizontal } from "lucide-react";
import { Ambient } from "@/components/brand/Ambient";
import { Logo, Mark } from "@/components/brand/Logo";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth, firstName } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { MOBILE_PRIMARY, NAV, isActive } from "./nav";
import { PageFallback } from "./PageFallback";
import { GoogleAlert } from "./GoogleAlert";
import { NotificationBell, useNotificationsRealtime } from "./NotificationBell";
import { ReservationSheet } from "@/components/reservations/ReservationSheet";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OnboardingHost } from "@/components/onboarding/Onboarding";
import { markStaffBrowser } from "@/lib/hosts";

const SPRING = { type: "spring", stiffness: 520, damping: 40, mass: 0.9 } as const;

function initials(name: string, email: string) {
  const base = name.trim() || email;
  const parts = base.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "M";
}

/* ── Computador: trilho lateral flutuante em vidro ─────────────────────── */
function Sidebar() {
  const { pathname } = useLocation();
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <aside className="glass-strong fixed bottom-3 left-3 top-3 z-40 hidden w-[244px] flex-col rounded-[28px] p-3 lg:flex">
      <NotificationBell className="absolute right-3 top-3" />
      <div className="flex justify-center px-4 pb-6 pt-6">
        <Logo className="w-[172px]" />
      </div>
      <div className="hairline mx-3 mb-3 opacity-60" />

      <LayoutGroup id="sidebar">
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto no-scrollbar">
          {NAV.map((item) => {
            const active = isActive(pathname, item);
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={cn(
                  "relative flex h-11 items-center gap-3 rounded-2xl px-4 text-[15px] font-medium transition-colors duration-300",
                  active ? "font-semibold text-gold-soft" : "text-foreground/70 hover:text-foreground",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="side-pill"
                    transition={SPRING}
                    className="pill-active absolute inset-0 rounded-2xl"
                  />
                )}
                <Icon className="relative h-[18px] w-[18px]" strokeWidth={active ? 2 : 1.6} />
                <span className="relative">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </LayoutGroup>

      <div className="hairline mx-3 my-3 opacity-40" />
      <div className="flex items-center gap-2 rounded-2xl px-2 py-2">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-gold/40 bg-gold/10 text-xs font-semibold text-gold-soft">
          {initials(profile?.full_name || "", profile?.email || "")}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{profile?.full_name || "Equipe"}</p>
          <p className="truncate text-xs text-muted-foreground">{profile?.role === "owner" ? "Proprietária" : "Admin"}</p>
        </div>
        <ThemeToggle className="h-9 w-9" />
        <button
          onClick={async () => { await signOut(); navigate("/entrar", { replace: true }); }}
          className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-tint/[0.06] hover:text-foreground"
          aria-label="Sair"
          title="Sair"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}

/* ── Celular: barra superior que vira vidro ao rolar ──────────────────── */
function MobileTopBar() {
  const { pathname } = useLocation();
  const { profile } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const current = NAV.find((n) => isActive(pathname, n));

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-40 pt-safe transition-[background-color,box-shadow,backdrop-filter] duration-500 ease-liquid lg:hidden",
        scrolled ? "glass-strong !rounded-none" : "bg-transparent",
      )}
    >
      <div className="flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <Mark className="h-7 w-auto" />
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={current?.to || "x"}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="text-[18px] font-bold leading-none tracking-tight text-foreground"
            >
              {current?.label === "Dashboard" ? "Início" : current?.label}
            </motion.span>
          </AnimatePresence>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell />
          <ThemeToggle className="h-9 w-9" />
          <NavLink
            to="/admin/configuracoes"
            className="grid h-9 w-9 place-items-center rounded-full border border-gold/40 bg-gold/10 text-xs font-semibold text-gold-soft"
            aria-label="Minha conta"
          >
            {initials(profile?.full_name || "", profile?.email || "")}
          </NavLink>
        </div>
      </div>
    </header>
  );
}

/* ── Celular: dock flutuante com a "gota" dourada que desliza ─────────── */
function MobileDock() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { signOut, profile } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const primary = NAV.filter((n) => MOBILE_PRIMARY.includes(n.to));
  const secondary = NAV.filter((n) => !MOBILE_PRIMARY.includes(n.to));
  const moreActive = secondary.some((n) => isActive(pathname, n));

  useEffect(() => setMoreOpen(false), [pathname]);

  return (
    <>
      <nav
        className="fixed inset-x-0 z-40 flex justify-center px-4 lg:hidden"
        style={{ bottom: "calc(var(--safe-bottom) + 12px)" }}
      >
        <LayoutGroup id="dock">
          <div className="glass-strong flex w-full max-w-[420px] items-center justify-between rounded-full p-1.5">
            {primary.map((item) => {
              const active = isActive(pathname, item);
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className="relative flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full"
                >
                  {active && (
                    <motion.span layoutId="dock-pill" transition={SPRING} className="glass-gold absolute inset-0 rounded-full" />
                  )}
                  <Icon
                    className={cn("relative h-5 w-5 transition-colors duration-300", active ? "text-ink" : "text-foreground/70")}
                    strokeWidth={active ? 2.1 : 1.6}
                  />
                  <span className={cn("relative text-[11px] font-semibold transition-colors duration-300", active ? "text-ink" : "text-foreground/60")}>
                    {item.short || item.label}
                  </span>
                </NavLink>
              );
            })}
            <button
              onClick={() => setMoreOpen(true)}
              className="relative flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full"
              aria-label="Mais opções"
            >
              {moreActive && (
                <motion.span layoutId="dock-pill" transition={SPRING} className="glass-gold absolute inset-0 rounded-full" />
              )}
              <MoreHorizontal className={cn("relative h-5 w-5", moreActive ? "text-ink" : "text-foreground/70")} />
              <span className={cn("relative text-[11px] font-semibold", moreActive ? "text-ink" : "text-foreground/60")}>Mais</span>
            </button>
          </div>
        </LayoutGroup>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent className="pb-[calc(var(--safe-bottom)+20px)]">
          <DialogTitle className="sr-only">Mais opções</DialogTitle>
          <DialogDescription className="sr-only">Outras áreas do painel</DialogDescription>
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            {secondary.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex h-24 flex-col justify-between rounded-[22px] p-4 transition-colors",
                    active ? "pill-active text-gold-soft" : "surface text-foreground/85 hover:text-foreground",
                  )}
                >
                  <Icon className="h-5 w-5" strokeWidth={1.7} />
                  <span className="text-[15px] font-semibold">{item.label}</span>
                </NavLink>
              );
            })}
          </div>
          <div className="flex items-center justify-between rounded-[22px] px-1 pt-1">
            <span className="text-sm text-muted-foreground">
              {firstName(profile) ? `Conectado como ${firstName(profile)}` : profile?.email}
            </span>
            <button
              onClick={async () => { await signOut(); navigate("/entrar", { replace: true }); }}
              className="flex items-center gap-2 rounded-full px-4 py-2 text-sm text-foreground/80 hover:bg-tint/[0.06]"
            >
              <LogOut className="h-4 w-4" /> Sair
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Links dos avisos (?reserva=id) abrem a ficha da reserva em qualquer tela. */
function ReservationFromLink() {
  const [params, setParams] = useSearchParams();
  const id = params.get("reserva");
  return (
    <ReservationSheet
      reservationId={id}
      onClose={() => { const p = new URLSearchParams(params); p.delete("reserva"); setParams(p, { replace: true }); }}
    />
  );
}

export default function AdminLayout() {
  const location = useLocation();
  useNotificationsRealtime();
  // Navegador da equipe: o site (espacomaljj.com.br) não conta essas visitas nas métricas.
  useEffect(() => { markStaffBrowser(); }, []);

  return (
    <div className="relative min-h-[100dvh]">
      <Ambient intensity={0.9} />
      <Sidebar />
      <MobileTopBar />

      <main className="w-full px-4 pb-[calc(var(--safe-bottom)+112px)] pt-[calc(var(--safe-top)+68px)] lg:pb-12 lg:pl-[292px] lg:pr-10 lg:pt-10">
        <GoogleAlert />
        {/* Só animação de entrada: a página anterior sai na hora (nunca fica tela em branco). */}
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 30 }}
          className="mx-auto w-full max-w-[1120px] lg:mx-0"
        >
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </motion.div>
      </main>

      <MobileDock />
      <ReservationFromLink />
      <OnboardingHost />
    </div>
  );
}
