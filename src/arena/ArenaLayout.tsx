import "@fontsource-variable/archivo/wdth.css";
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, animate, motion, useMotionTemplate, useMotionValue } from "framer-motion";
import {
  CalendarClock, GraduationCap, Home, LogOut, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Settings2, Users, Wallet, type LucideIcon,
  Building2, ChartColumn,
} from "lucide-react";
import { useAuth, firstName } from "@/hooks/useAuth";
import { Avatar } from "@/components/kit";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PageFallback } from "@/components/layout/PageFallback";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SystemSwitchButton, SystemSwitchCard, useCanSwitch } from "@/components/systems/SystemSwitch";
import { useSystemFrame } from "@/components/systems/useSystemFrame";
import { markStaffBrowser } from "@/lib/hosts";
import { switchSystem } from "@/lib/systems";
import { cn } from "@/lib/utils";
import { openStatus, useArenaSettings } from "./data";

interface Item { to: string; label: string; short?: string; icon: LucideIcon; end?: boolean; soon?: boolean; hint?: string }

const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: "Quadra",
    items: [
      { to: "/arena", label: "Início", icon: Home, end: true, hint: "Resumo do dia" },
      { to: "/arena/agenda", label: "Agenda", icon: CalendarClock, hint: "Horários e reservas" },
      { to: "/arena/clientes", label: "Clientes", icon: Users, hint: "Cadastro e histórico" },
    ],
  },
  { label: "Escolinha", items: [{ to: "/arena/escolinha", label: "Turmas e alunos", short: "Escolinha", icon: GraduationCap, hint: "Turmas, alunos e mensalidades" }] },
  { label: "Gestão", items: [{ to: "/arena/painel", label: "Painel", icon: ChartColumn, hint: "Ocupação e horários vagos" }, { to: "/arena/financeiro", label: "Financeiro", icon: Wallet, hint: "Entradas e a receber" }, { to: "/arena/grupo", label: "Grupo Maljj", short: "Grupo", icon: Building2, hint: "Espaço + Arena e extrato do contador" }] },
];
const SETTINGS: Item = { to: "/arena/configuracoes", label: "Configurações", icon: Settings2, hint: "Horário, preços e quadra" };
const ALL: Item[] = [...GROUPS.flatMap((g) => g.items), SETTINGS];
const DOCK = ["/arena", "/arena/agenda", "/arena/escolinha", "/arena/clientes"];
const COLLAPSE_KEY = "arena-menu-recolhido";
const SLIDE = { duration: 0.38, ease: [0.22, 1, 0.36, 1] } as const;

const isOn = (pathname: string, it: Item) => (it.end ? pathname === it.to : pathname === it.to || pathname.startsWith(`${it.to}/`));
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; } };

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

/* ── Computador: barra lateral recolhível ───────────────────────────────── */
function SideLink({ item, collapsed }: { item: Item; collapsed: boolean }) {
  const { pathname } = useLocation();
  const on = isOn(pathname, item);
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      title={collapsed ? item.label : undefined}
      className={cn(
        "group relative flex h-11 items-center rounded-xl text-[14.5px] font-medium transition-colors duration-200",
        collapsed ? "justify-center" : "gap-3 px-3",
        on ? "bg-white/[0.07] text-espresso-fg" : "text-espresso-muted hover:bg-white/[0.04] hover:text-espresso-fg",
      )}
    >
      {on && <motion.span layoutId="arena-side-line" className="absolute -left-3 bottom-2 top-2 w-[3px] rounded-r-full bg-gold" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
      <Icon className={cn("h-[19px] w-[19px] shrink-0", on && "text-gold")} strokeWidth={on ? 2.1 : 1.7} />
      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
      {!collapsed && item.soon && <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-espresso-muted/80">Em breve</span>}
    </NavLink>
  );
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? "var(--sidebar-w-collapsed)" : "var(--sidebar-w)" }}
      transition={SLIDE}
      className="fixed inset-y-0 left-0 z-40 hidden flex-col overflow-hidden bg-espresso text-espresso-fg dark:border-r dark:border-white/[0.06] lg:flex"
    >
      <div className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-gold/15 blur-3xl" />

      <div className={cn("relative flex h-[84px] shrink-0 items-center", collapsed ? "justify-center" : "justify-between pl-5 pr-3")}>
        <div className="flex min-w-0 items-center gap-3">
          <img src="/brand/arena/selo.webp" alt="" className={cn("rounded-full shadow-[0_8px_22px_-10px_rgb(0_0_0/0.9)] transition-[width,height] duration-300", collapsed ? "h-10 w-10" : "h-12 w-12")} draggable={false} />
          <AnimatePresence initial={false}>
            {!collapsed && (
              <motion.span
                initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0, transition: { delay: 0.1 } }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
                className="block whitespace-nowrap font-display text-[21px] uppercase leading-[0.86] text-espresso-fg" style={{ fontStretch: "118%" }}
              >
                Arena<br />Maljj
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        {!collapsed && (
          <button onClick={onToggle} className="grid h-9 w-9 place-items-center rounded-lg text-espresso-muted transition-colors hover:bg-white/[0.07] hover:text-espresso-fg" aria-label="Recolher menu" title="Recolher menu">
            <PanelLeftClose className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>
      {collapsed && (
        <button onClick={onToggle} className="mx-auto mb-2 grid h-9 w-9 place-items-center rounded-lg text-espresso-muted transition-colors hover:bg-white/[0.07] hover:text-espresso-fg" aria-label="Abrir menu" title="Abrir menu">
          <PanelLeftOpen className="h-[18px] w-[18px]" />
        </button>
      )}

      <nav className="no-scrollbar relative flex-1 overflow-y-auto px-3 pb-3">
        {GROUPS.map((g, i) => (
          <div key={g.label} className={cn(i > 0 && "mt-5")}>
            {collapsed
              ? i > 0 && <div className="mx-auto mb-3 h-px w-8 bg-white/10" />
              : <p className="mb-1.5 px-3 text-[10.5px] font-bold uppercase tracking-[0.16em] text-espresso-muted/60">{g.label}</p>}
            <div className="flex flex-col gap-0.5">{g.items.map((it) => <SideLink key={it.to} item={it} collapsed={collapsed} />)}</div>
          </div>
        ))}
      </nav>

      <div className="relative space-y-2 border-t border-white/[0.08] px-3 py-3">
        <SystemSwitchCard to="espaco" collapsed={collapsed} />
        <SideLink item={SETTINGS} collapsed={collapsed} />
        <div className={cn("flex items-center rounded-xl", collapsed ? "flex-col gap-2 py-1" : "gap-2.5 bg-white/[0.04] p-2")}>
          <Avatar name={profile?.full_name || profile?.email || "A"} className="h-9 w-9 bg-gold/20 text-gold" />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-semibold">{profile?.full_name || "Equipe"}</p>
              <p className="truncate text-[11.5px] text-espresso-muted">{profile?.role === "owner" ? "Proprietária" : "Administrador"}</p>
            </div>
          )}
          <button
            onClick={async () => { await signOut(); navigate("/entrar", { replace: true }); }}
            className="grid h-9 w-9 place-items-center rounded-lg text-espresso-muted transition-colors hover:bg-white/[0.07] hover:text-espresso-fg"
            aria-label="Sair" title="Sair"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </motion.aside>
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

/* ── Celular: barra de cima e dock flutuante (igual ao Espaço) ───────────── */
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
        <span className="min-w-0 flex-1 truncate font-display text-[19px] leading-none">{!current || current.to === "/arena" ? "Arena Maljj" : current.short ?? current.label}</span>
        <SystemSwitchButton to="espaco" />
      </div>
    </header>
  );
}

let dockMemo: { l: number; r: number } | null = null;

function MobileDock() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { signOut, profile } = useAuth();
  const canSwitch = useCanSwitch();
  const [moreOpen, setMoreOpen] = useState(false);
  const primary = DOCK.map((to) => ALL.find((i) => i.to === to)!);
  const secondary = ALL.filter((i) => !DOCK.includes(i.to));
  const moreActive = secondary.some((n) => isOn(pathname, n));
  useEffect(() => setMoreOpen(false), [pathname]);

  const idx = (() => {
    const i = primary.findIndex((n) => isOn(pathname, n));
    return i >= 0 ? i : moreActive ? primary.length : -1;
  })();

  // Mesma pílula "líquida" do Espaço: a borda da frente corre mais rápido que a de trás.
  const bar = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLElement | null)[]>([]);
  const l = useMotionValue(dockMemo?.l ?? 0);
  const r = useMotionValue(dockMemo?.r ?? 0);
  const [ready, setReady] = useState(!!dockMemo);
  const clip = useMotionTemplate`inset(6px ${r}px 6px ${l}px round 999px)`;

  useLayoutEffect(() => {
    const el = items.current[idx];
    const box = bar.current;
    if (!el || !box) return;
    const nl = el.offsetLeft;
    const nr = box.clientWidth - (el.offsetLeft + el.offsetWidth);
    dockMemo = { l: nl, r: nr };
    if (!ready || (l.get() === 0 && r.get() === 0)) { l.set(nl); r.set(nr); setReady(true); return; }
    const right = nl > l.get();
    const lead = { type: "spring", stiffness: 340, damping: 34, mass: 0.8 } as const;
    const tail = { type: "spring", stiffness: 150, damping: 24, mass: 1 } as const;
    const a = animate(l, nl, right ? tail : lead);
    const b = animate(r, nr, right ? lead : tail);
    return () => { a.stop(); b.stop(); };
  }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const box = bar.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const el = items.current[idx];
      if (!el) return;
      const nl = el.offsetLeft, nr = box.clientWidth - (el.offsetLeft + el.offsetWidth);
      l.set(nl); r.set(nr); dockMemo = { l: nl, r: nr };
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [idx, l, r]);

  const cells = [
    ...primary.map((item) => ({ key: item.to, icon: item.icon, label: item.short || item.label, item })),
    { key: "mais", icon: MoreHorizontal, label: "Mais", item: null as Item | null },
  ];
  const cellCls = "relative flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full";

  return (
    <>
      <nav className="fixed inset-x-0 z-40 flex justify-center px-4 lg:hidden" style={{ bottom: "calc(var(--safe-bottom) + 12px)" }}>
        <div ref={bar} className="glass-strong relative isolate flex w-full max-w-[420px] items-center justify-between rounded-full p-1.5">
          {idx >= 0 && ready && (
            <motion.span aria-hidden className="pointer-events-none absolute bottom-1.5 top-1.5 z-0 rounded-full bg-espresso shadow-[0_8px_20px_-10px_rgb(var(--shadow-rgb)/0.8)] dark:bg-gold/90" style={{ left: l, right: r }} />
          )}
          {cells.map((c, i) => {
            const Icon = c.icon;
            const inner = (
              <>
                <Icon className="relative z-10 h-5 w-5 text-foreground/65" strokeWidth={1.7} />
                <span className="relative z-10 text-[10.5px] font-semibold text-foreground/60">{c.label}</span>
              </>
            );
            return c.item ? (
              <NavLink key={c.key} ref={(el) => { items.current[i] = el; }} to={c.item.to} end={c.item.end} className={cellCls} aria-current={i === idx ? "page" : undefined}>
                {inner}
              </NavLink>
            ) : (
              <button key={c.key} ref={(el) => { items.current[i] = el; }} onClick={() => setMoreOpen(true)} className={cellCls} aria-label="Mais opções">
                {inner}
              </button>
            );
          })}
          {idx >= 0 && ready && (
            <motion.div aria-hidden className="pointer-events-none absolute inset-0 z-20 flex items-center justify-between p-1.5" style={{ clipPath: clip, WebkitClipPath: clip }}>
              {cells.map((c) => {
                const Icon = c.icon;
                return (
                  <span key={c.key} className={cellCls}>
                    <Icon className="h-5 w-5 text-gold-bright dark:text-ink" strokeWidth={2.1} />
                    <span className="text-[10.5px] font-semibold text-espresso-fg dark:text-ink">{c.label}</span>
                  </span>
                );
              })}
            </motion.div>
          )}
        </div>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent className="pb-[calc(var(--safe-bottom)+20px)]">
          <DialogTitle className="sr-only">Mais opções</DialogTitle>
          <DialogDescription className="sr-only">Outras áreas da Arena</DialogDescription>
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            {secondary.map((item) => {
              const Icon = item.icon;
              const active = isOn(pathname, item);
              return (
                <NavLink key={item.to} to={item.to} className={cn("flex min-h-[96px] flex-col justify-between rounded-[22px] p-4 transition-colors", active ? "bg-espresso text-espresso-fg" : "card text-foreground/85")}>
                  <Icon className={cn("h-5 w-5", active ? "text-gold-bright" : "text-gold-soft")} strokeWidth={1.8} />
                  <span>
                    <span className="block text-[15px] font-semibold">{item.label}</span>
                    {item.hint && <span className={cn("block text-[12px]", active ? "text-espresso-muted" : "text-muted-foreground")}>{item.soon ? "Em breve" : item.hint}</span>}
                  </span>
                </NavLink>
              );
            })}
            {canSwitch && (
              <button type="button" onClick={() => { setMoreOpen(false); switchSystem("espaco"); }} className="card col-span-2 flex items-center gap-3 rounded-[22px] p-4 text-left">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-[#1d1610] ring-1 ring-[#c69c38]/50"><img src="/brand/marca-maljj.svg" alt="" className="w-[60%]" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">Trocar para Espaço Maljj</span>
                  <span className="block text-[12px] text-muted-foreground">Festas e eventos</span>
                </span>
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <span className="text-sm text-muted-foreground">{firstName(profile) ? `Conectado como ${firstName(profile)}` : profile?.email}</span>
            <div className="flex items-center gap-1">
              <ThemeToggle className="h-10 w-10" />
              <button onClick={async () => { await signOut(); navigate("/entrar", { replace: true }); }} className="flex items-center gap-2 rounded-full px-4 py-2 text-sm text-foreground/80 hover:bg-tint/[0.06]">
                <LogOut className="h-4 w-4" /> Sair
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function ArenaLayout() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  useSystemFrame("arena");
  useEffect(() => { markStaffBrowser(); }, []);
  const toggle = () => setCollapsed((c) => {
    const n = !c;
    try { localStorage.setItem(COLLAPSE_KEY, n ? "1" : "0"); } catch { /* sem armazenamento */ }
    return n;
  });

  return (
    <div className="relative min-h-[100dvh]" style={{ ["--sb" as string]: collapsed ? "var(--sidebar-w-collapsed)" : "var(--sidebar-w)" }}>
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <MobileTop />
      <div className="min-h-[100dvh] transition-[padding] duration-[380ms] ease-liquid lg:pl-[var(--sb)]">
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
