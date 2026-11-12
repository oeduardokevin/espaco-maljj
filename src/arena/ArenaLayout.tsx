import "@fontsource-variable/archivo/wdth.css";
import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  CalendarClock, GraduationCap, Home, LogOut, Menu, Settings2, Users, Wallet, type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Avatar } from "@/components/kit";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PageFallback } from "@/components/layout/PageFallback";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { SystemSwitchButton, SystemSwitchCard, useCanSwitch } from "@/components/systems/SystemSwitch";
import { useSystemFrame } from "@/components/systems/useSystemFrame";
import { markStaffBrowser } from "@/lib/hosts";
import { switchSystem } from "@/lib/systems";
import { cn } from "@/lib/utils";
import { openStatus, useArenaSettings } from "./data";

interface Item { to: string; label: string; icon: LucideIcon; end?: boolean; etapa?: number }

const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: "Quadra",
    items: [
      { to: "/arena", label: "Início", icon: Home, end: true },
      { to: "/arena/agenda", label: "Agenda", icon: CalendarClock, etapa: 2 },
      { to: "/arena/clientes", label: "Clientes", icon: Users, etapa: 2 },
    ],
  },
  { label: "Escolinha", items: [{ to: "/arena/escolinha", label: "Turmas e alunos", icon: GraduationCap, etapa: 3 }] },
  { label: "Gestão", items: [{ to: "/arena/financeiro", label: "Financeiro", icon: Wallet, etapa: 4 }] },
];
const SETTINGS: Item = { to: "/arena/configuracoes", label: "Configurações", icon: Settings2 };
const ALL: Item[] = [...GROUPS.flatMap((g) => g.items), SETTINGS];
const DOCK: Item[] = [
  { to: "/arena", label: "Início", icon: Home, end: true },
  { to: "/arena/agenda", label: "Agenda", icon: CalendarClock },
  { to: "/arena/escolinha", label: "Escolinha", icon: GraduationCap },
  { to: "/arena/clientes", label: "Clientes", icon: Users },
];

const isOn = (pathname: string, it: Item) => (it.end ? pathname === it.to : pathname === it.to || pathname.startsWith(`${it.to}/`));

/** Marca escrita da Arena, no peso da logo. */
function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("block font-display uppercase leading-[0.86] text-espresso-fg", className)} style={{ fontStretch: "118%" }}>
      Arena<br />Maljj
    </span>
  );
}

/** Linhas de uma quadra de vôlei de praia, bem apagadas, no pé da barra lateral. */
function CourtLines() {
  return (
    <svg viewBox="0 0 160 300" className="pointer-events-none absolute -bottom-10 -right-14 h-[340px] w-auto text-white/[0.05]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="10" y="10" width="140" height="280" rx="2" />
      <line x1="10" y1="150" x2="150" y2="150" strokeWidth="3" />
      <line x1="10" y1="96" x2="150" y2="96" strokeDasharray="6 6" />
      <line x1="10" y1="204" x2="150" y2="204" strokeDasharray="6 6" />
    </svg>
  );
}

function StatusChip({ className }: { className?: string }) {
  const { data } = useArenaSettings();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  if (!data) return null;
  const s = openStatus(data.hours, now);
  return (
    <span className={cn("inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-[13px] font-semibold shadow-card", className)}>
      <span className="relative flex h-2 w-2">
        {s.open && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />}
        <span className={cn("relative inline-flex h-2 w-2 rounded-full", s.open ? "bg-success" : "bg-muted-foreground/60")} />
      </span>
      {s.label}
    </span>
  );
}

/* ── Computador ─────────────────────────────────────────────────────────── */
function SideLink({ item }: { item: Item }) {
  const { pathname } = useLocation();
  const on = isOn(pathname, item);
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={cn(
        "group relative flex h-11 items-center gap-3 rounded-xl px-3 text-[14.5px] font-medium transition-colors duration-200",
        on ? "bg-white/[0.07] text-espresso-fg" : "text-espresso-muted hover:bg-white/[0.04] hover:text-espresso-fg",
      )}
    >
      {on && <motion.span layoutId="arena-side-line" className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-gold" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
      <Icon className={cn("h-[19px] w-[19px] shrink-0", on && "text-gold")} strokeWidth={on ? 2.1 : 1.7} />
      <span className="flex-1 truncate">{item.label}</span>
      {item.etapa && <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-espresso-muted/80">Em breve</span>}
    </NavLink>
  );
}

function Sidebar() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-w)] flex-col overflow-hidden bg-espresso text-espresso-fg lg:flex">
      <div className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-[hsl(var(--court-blue)/0.22)] blur-3xl" />
      <CourtLines />
      <div className="relative flex items-center gap-3 px-5 pb-5 pt-6">
        <img src="/brand/arena/selo.webp" alt="" className="h-12 w-12 rounded-full shadow-[0_8px_22px_-10px_rgb(0_0_0/0.9)]" draggable={false} />
        <div>
          <Wordmark className="text-[21px]" />
        </div>
      </div>
      <nav className="no-scrollbar relative flex-1 overflow-y-auto px-3 pb-3">
        {GROUPS.map((g, i) => (
          <div key={g.label} className={cn(i > 0 && "mt-5")}>
            <p className="mb-1.5 px-3 text-[10.5px] font-bold uppercase tracking-[0.16em] text-espresso-muted/60">{g.label}</p>
            <div className="flex flex-col gap-0.5">{g.items.map((it) => <SideLink key={it.to} item={it} />)}</div>
          </div>
        ))}
      </nav>
      <div className="relative space-y-2 border-t border-white/[0.08] px-3 py-3">
        <SystemSwitchCard to="espaco" />
        <SideLink item={SETTINGS} />
        <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] p-2">
          <Avatar name={profile?.full_name || profile?.email || "A"} className="h-9 w-9 bg-gold/20 text-gold" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold">{profile?.full_name || "Equipe"}</p>
            <p className="truncate text-[11.5px] text-espresso-muted">{profile?.role === "owner" ? "Proprietária" : "Equipe"}</p>
          </div>
          <button
            onClick={async () => { await signOut(); navigate("/entrar", { replace: true }); }}
            className="grid h-9 w-9 place-items-center rounded-lg text-espresso-muted transition-colors hover:bg-white/[0.07] hover:text-espresso-fg"
            aria-label="Sair" title="Sair"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

function TopBar() {
  const { pathname } = useLocation();
  const current = ALL.find((n) => isOn(pathname, n));
  return (
    <header className="sticky top-0 z-30 hidden h-[68px] items-center gap-4 border-b border-transparent bg-background/80 px-8 backdrop-blur-xl lg:flex">
      <div className="flex min-w-0 items-center gap-2 text-[13.5px]">
        <span className="text-muted-foreground">Arena Maljj</span>
        <span className="text-muted-foreground/50">/</span>
        <span className="truncate font-semibold">{current?.label ?? "Início"}</span>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <StatusChip />
        <ThemeToggle className="h-10 w-10" />
      </div>
    </header>
  );
}

/* ── Celular ────────────────────────────────────────────────────────────── */
function MobileTop() {
  const { pathname } = useLocation();
  const current = ALL.find((n) => isOn(pathname, n));
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 8);
    f(); window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <header className={cn("fixed inset-x-0 top-0 z-40 pt-safe transition-[background-color] duration-300 lg:hidden", scrolled ? "glass-strong !rounded-none" : "bg-transparent")}>
      <div className="flex h-14 items-center gap-2.5 px-4">
        <img src="/brand/arena/selo.webp" alt="" className="h-8 w-8 rounded-full" draggable={false} />
        <span className="min-w-0 flex-1 truncate font-display text-[19px] leading-none">{current?.label === "Início" ? "Arena Maljj" : current?.label}</span>
        <SystemSwitchButton to="espaco" />
      </div>
    </header>
  );
}

function MobileDock() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { signOut, profile } = useAuth();
  const canSwitch = useCanSwitch();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [pathname]);
  const moreOn = !DOCK.some((d) => isOn(pathname, d));

  return (
    <>
      <nav className="fixed inset-x-3 z-40 lg:hidden" style={{ bottom: "calc(var(--safe-bottom) + 10px)" }} aria-label="Menu da Arena">
        <div className="glass-strong grid grid-cols-5 rounded-[26px] p-1.5">
          {DOCK.map((d) => {
            const on = isOn(pathname, d);
            const Icon = d.icon;
            return (
              <NavLink key={d.to} to={d.to} end={d.end} className="relative flex h-[54px] flex-col items-center justify-center gap-0.5 rounded-[20px] text-[11px] font-semibold">
                {on && <motion.span layoutId="arena-dock" className="absolute inset-0 rounded-[20px] bg-gold" transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
                <Icon className={cn("relative h-[20px] w-[20px]", on ? "text-ink" : "text-foreground/70")} strokeWidth={on ? 2.2 : 1.8} />
                <span className={cn("relative", on ? "text-ink" : "text-foreground/70")}>{d.label}</span>
              </NavLink>
            );
          })}
          <button onClick={() => setMore(true)} className="relative flex h-[54px] flex-col items-center justify-center gap-0.5 rounded-[20px] text-[11px] font-semibold" aria-label="Mais opções">
            {moreOn && <motion.span layoutId="arena-dock" className="absolute inset-0 rounded-[20px] bg-gold" transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
            <Menu className={cn("relative h-[20px] w-[20px]", moreOn ? "text-ink" : "text-foreground/70")} />
            <span className={cn("relative", moreOn ? "text-ink" : "text-foreground/70")}>Mais</span>
          </button>
        </div>
      </nav>

      <Drawer open={more} onOpenChange={setMore} shouldScaleBackground={false}>
        <DrawerContent className="arena-drawer">
          <DrawerTitle className="sr-only">Mais opções da Arena</DrawerTitle>
          <div className="px-4 pb-[calc(var(--safe-bottom)+20px)] pt-2">
            <div className="mb-4 flex items-center gap-3 rounded-2xl bg-tint/[0.04] p-3">
              <Avatar name={profile?.full_name || profile?.email || "A"} className="h-10 w-10" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{profile?.full_name || "Equipe"}</p>
                <p className="truncate text-[13px] text-muted-foreground">{profile?.email}</p>
              </div>
              <ThemeToggle />
            </div>
            <div className="grid gap-1">
              {[GROUPS[2].items[0], SETTINGS].map((it) => {
                const Icon = it.icon;
                return (
                  <button key={it.to} onClick={() => navigate(it.to)} className="flex h-12 items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium hover:bg-tint/[0.05]">
                    <Icon className="h-5 w-5 text-gold-soft" /> {it.label}
                  </button>
                );
              })}
              {canSwitch && (
                <button onClick={() => { setMore(false); switchSystem("espaco"); }} className="flex h-12 items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium hover:bg-tint/[0.05]">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-[#1d1610]"><img src="/brand/marca-maljj.svg" alt="" className="w-3.5" /></span>
                  Trocar para Espaço Maljj
                </button>
              )}
              <button onClick={async () => { await signOut(); navigate("/entrar", { replace: true }); }} className="flex h-12 items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium text-destructive hover:bg-destructive/10">
                <LogOut className="h-5 w-5" /> Sair
              </button>
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

export default function ArenaLayout() {
  const location = useLocation();
  useSystemFrame("arena");
  useEffect(() => { markStaffBrowser(); }, []);

  return (
    <div className="relative min-h-[100dvh]">
      <Sidebar />
      <MobileTop />
      <div className="min-h-[100dvh] lg:pl-[var(--sidebar-w)]">
        <TopBar />
        <main className="w-full px-4 pb-[calc(var(--safe-bottom)+112px)] pt-[calc(var(--safe-top)+64px)] lg:px-8 lg:pb-12 lg:pt-4">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 30 }}
            className="mx-auto w-full max-w-[1200px]"
          >
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </motion.div>
        </main>
      </div>
      <MobileDock />
    </div>
  );
}
