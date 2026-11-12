import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion, animate, useMotionTemplate, useMotionValue } from "framer-motion";
import { CalendarPlus, LogOut, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Plus, Search, UserPlus, type LucideIcon } from "lucide-react";
import { Logo, Mark } from "@/components/brand/Logo";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth, firstName } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { MOBILE_PRIMARY, NAV, NAV_GROUPS, SETTINGS_ITEM, isActive, type NavItem } from "./nav";
import { PageFallback } from "./PageFallback";
import { GoogleAlert } from "./GoogleAlert";
import { NotificationBell, useNotificationsRealtime } from "./NotificationBell";
import { CommandPalette } from "./CommandPalette";
import { ReservationSheet } from "@/components/reservations/ReservationSheet";
import { ReservationForm } from "@/components/reservations/ReservationForm";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OnboardingHost } from "@/components/onboarding/Onboarding";
import { markStaffBrowser } from "@/lib/hosts";
import { onNewReservation, openNewReservation, openSearch, type NewReservationOptions } from "@/lib/uiEvents";
import { Avatar } from "@/components/kit";
import { SystemSwitchButton, SystemSwitchCard } from "@/components/systems/SystemSwitch";
import { useSystemFrame } from "@/components/systems/useSystemFrame";

const SPRING = { type: "spring", stiffness: 420, damping: 38, mass: 0.9 } as const;
// Abrir/recolher o menu: mesma curva na barra e no conteúdo, para andarem juntos.
const SLIDE = { duration: 0.38, ease: [0.22, 1, 0.36, 1] } as const;
const COLLAPSE_KEY = "maljj-menu-recolhido";

function readCollapsed() {
  try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; }
}

/* ── Computador: barra lateral em café, recolhível ───────────────────────── */
/** Item do menu lateral (fora do Sidebar para não ser recriado a cada render). */
function SideItem({ item, active, collapsed, setRef }: { item: NavItem; active: boolean; collapsed: boolean; setRef: (el: HTMLElement | null) => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      ref={setRef}
      to={item.to}
      end={item.end}
      title={collapsed ? item.label : undefined}
      className={cn(
        "group relative z-10 flex h-11 items-center rounded-xl text-[14.5px] font-medium transition-colors duration-300",
        collapsed ? "justify-center px-0" : "gap-3 px-3",
        active ? "text-espresso-fg" : "text-espresso-muted hover:bg-white/[0.05] hover:text-espresso-fg",
      )}
    >
      <Icon className={cn("relative h-[19px] w-[19px] shrink-0 transition-colors duration-300", active ? "text-gold-bright" : "")} strokeWidth={active ? 2 : 1.7} />
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.span
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0, transition: { delay: 0.08, duration: 0.2 } }}
            exit={{ opacity: 0, x: -6, transition: { duration: 0.1 } }}
            className="relative truncate"
          >
            {item.label}
          </motion.span>
        )}
      </AnimatePresence>
    </NavLink>
  );
}

// Posição do destaque guardada fora do componente (não "nasce" no topo ao remontar).
let sideMemo: { t: number; b: number } | null = null;

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { pathname } = useLocation();
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();

  // Destaque "líquido": um só, medido a partir do item ativo; a borda da frente corre
  // mais rápido que a de trás, então ele estica ao passar pelos itens e se recolhe.
  const wrap = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const links = useRef(new Map<string, HTMLElement>());
  const activeKey = [...NAV, SETTINGS_ITEM].find((it) => isActive(pathname, it))?.to ?? null;
  const top = useMotionValue(sideMemo?.t ?? 0);
  const bottom = useMotionValue(sideMemo?.b ?? 0);
  const [placed, setPlaced] = useState(!!sideMemo);

  const measure = useCallback(() => {
    const el = activeKey ? links.current.get(activeKey) : null;
    const box = wrap.current;
    if (!el || !box) return null;
    const a = el.getBoundingClientRect(), w = box.getBoundingClientRect();
    return { t: a.top - w.top, b: w.bottom - a.bottom };
  }, [activeKey]);

  useLayoutEffect(() => {
    const m = measure();
    if (!m) return;
    sideMemo = m;
    if (!placed || (top.get() === 0 && bottom.get() === 0)) { top.set(m.t); bottom.set(m.b); setPlaced(true); return; }
    const down = m.t > top.get();
    const lead = { type: "spring", stiffness: 340, damping: 34, mass: 0.8 } as const;
    const tail = { type: "spring", stiffness: 150, damping: 24, mass: 1 } as const;
    const a = animate(top, m.t, down ? tail : lead);
    const b = animate(bottom, m.b, down ? lead : tail);
    return () => { a.stop(); b.stop(); };
  }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rolar o menu, mudar o tamanho da janela ou recolher o menu: acompanha sem animar.
  useEffect(() => {
    const snap = () => { const m = measure(); if (m) { top.set(m.t); bottom.set(m.b); sideMemo = m; } };
    const nav = navRef.current;
    nav?.addEventListener("scroll", snap, { passive: true });
    window.addEventListener("resize", snap);
    return () => { nav?.removeEventListener("scroll", snap); window.removeEventListener("resize", snap); };
  }, [measure, top, bottom]);
  useEffect(() => {
    // os títulos dos grupos somem/aparecem por ~400 ms: segue o item quadro a quadro
    let raf = 0; const until = performance.now() + 480;
    const loop = () => { const m = measure(); if (m) { top.set(m.t); bottom.set(m.b); sideMemo = m; } if (performance.now() < until) raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [collapsed]); // eslint-disable-line react-hooks/exhaustive-deps

  const refFor = (key: string) => (el: HTMLElement | null) => { if (el) links.current.set(key, el); else links.current.delete(key); };

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? "var(--sidebar-w-collapsed)" : "var(--sidebar-w)" }}
      transition={SLIDE}
      className="fixed bottom-0 left-0 top-0 z-40 hidden flex-col overflow-hidden border-r border-transparent bg-espresso text-espresso-fg dark:border-white/[0.06] lg:flex"
    >
      {/* brilho dourado no topo */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-gold/20 blur-3xl" />

      <div className={cn("relative flex h-[76px] shrink-0 items-center", collapsed ? "justify-center" : "justify-between pl-5 pr-3")}>
        <AnimatePresence initial={false} mode="wait">
          {collapsed ? (
            <motion.div key="m" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.18 }}>
              <Mark className="h-8 w-auto" />
            </motion.div>
          ) : (
            <motion.div key="l" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.1 } }} exit={{ opacity: 0 }}>
              <Logo className="w-[150px]" />
            </motion.div>
          )}
        </AnimatePresence>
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

      <div ref={wrap} className="relative isolate flex min-h-0 flex-1 flex-col">
        {activeKey && placed && (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute inset-x-3 z-0 rounded-xl bg-gradient-to-r from-gold/25 to-gold/[0.08] ring-1 ring-inset ring-gold/35"
            style={{ top, bottom }}
          >
            <span className="absolute -left-3 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-r-full bg-gold" />
          </motion.span>
        )}
        <nav ref={navRef} className="no-scrollbar relative flex-1 overflow-y-auto px-3 pb-3">
          {NAV_GROUPS.map((g, gi) => (
            <div key={g.label} className={cn(gi > 0 && "mt-5")}>
              <AnimatePresence initial={false}>
                {!collapsed ? (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative z-10 mb-1.5 px-3 text-[10.5px] font-bold uppercase tracking-[0.16em] text-espresso-muted/70">
                    {g.label}
                  </motion.p>
                ) : (
                  gi > 0 && <div className="mx-auto mb-3 h-px w-8 bg-white/10" />
                )}
              </AnimatePresence>
              <div className="flex flex-col gap-0.5">
                {g.items.map((it) => <SideItem key={it.to} item={it} active={activeKey === it.to} collapsed={collapsed} setRef={refFor(it.to)} />)}
              </div>
            </div>
          ))}
        </nav>

        <div className="relative border-t border-white/[0.08] px-3 py-3">
          <SystemSwitchCard to="arena" collapsed={collapsed} className="mb-2" />
          <SideItem item={SETTINGS_ITEM} active={activeKey === SETTINGS_ITEM.to} collapsed={collapsed} setRef={refFor(SETTINGS_ITEM.to)} />
          <div className={cn("mt-2 flex items-center rounded-xl", collapsed ? "flex-col gap-2 py-1" : "gap-2.5 bg-white/[0.04] p-2")}>
            <Avatar name={profile?.full_name || profile?.email || "M"} className="h-9 w-9 bg-gold/20 text-gold-bright" />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold">{profile?.full_name || "Equipe"}</p>
                <p className="truncate text-[11.5px] text-espresso-muted">{profile?.role === "owner" ? "Proprietária" : "Administrador"}</p>
              </div>
            )}
            <button
              onClick={async () => { await signOut(); navigate("/entrar", { replace: true }); }}
              className="grid h-9 w-9 place-items-center rounded-lg text-espresso-muted transition-colors hover:bg-white/[0.07] hover:text-espresso-fg"
              aria-label="Sair"
              title="Sair"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </motion.aside>
  );
}

/* ── Computador: barra de cima (título, busca, avisos, nova reserva) ─────── */
function DesktopTopBar() {
  const { pathname } = useLocation();
  const current = NAV.find((n) => isActive(pathname, n));
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header className={cn(
      "sticky top-0 z-30 hidden h-[68px] items-center gap-4 px-8 transition-[background-color,box-shadow,border-color] duration-300 lg:flex",
      scrolled ? "border-b border-border bg-background/85 shadow-[0_8px_24px_-20px_rgb(var(--shadow-rgb)/0.5)] backdrop-blur-xl" : "border-b border-transparent",
    )}>
      <div className="flex min-w-0 items-center gap-2 text-[13.5px]">
        <span className="text-muted-foreground">Espaço Maljj</span>
        <span className="text-muted-foreground/50">/</span>
        <span className="truncate font-semibold">{current?.label ?? "Painel"}</span>
      </div>
      <button
        onClick={openSearch}
        className="mx-auto flex h-10 w-full max-w-[440px] items-center gap-2.5 rounded-full border border-border bg-surface px-4 text-left text-[14px] text-muted-foreground shadow-card transition-colors hover:border-gold/45"
      >
        <Search className="h-4 w-4 text-gold-soft" />
        <span className="flex-1 truncate">Buscar cliente, reserva ou tela…</span>
        <kbd className="rounded-md border border-border bg-tint/[0.04] px-1.5 py-0.5 text-[11px] font-semibold">Ctrl K</kbd>
      </button>
      <div className="flex items-center gap-1.5">
        <NotificationBell className="h-10 w-10 border border-border bg-surface shadow-card" />
        <ThemeToggle className="h-10 w-10" />
        <Button onClick={() => openNewReservation()} className="ml-1 h-10 px-4"><CalendarPlus /> Nova reserva</Button>
      </div>
    </header>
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
        "fixed inset-x-0 top-0 z-40 pt-safe transition-[background-color,box-shadow] duration-500 ease-liquid lg:hidden",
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
              {current?.short ?? current?.label}
            </motion.span>
          </AnimatePresence>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={openSearch} className="grid h-9 w-9 place-items-center rounded-full text-foreground/80 hover:bg-tint/[0.06]" aria-label="Buscar"><Search className="h-[18px] w-[18px]" /></button>
          <NotificationBell />
          <SystemSwitchButton to="arena" />
          <NavLink to="/admin/configuracoes" aria-label="Minha conta">
            <Avatar name={profile?.full_name || profile?.email || "M"} className="h-9 w-9 text-xs" />
          </NavLink>
        </div>
      </div>
    </header>
  );
}

/* ── Celular: dock flutuante + botão de nova reserva ───────────────────── */
// Posição da pílula guardada fora do componente: se a barra for montada de novo,
// ela continua de onde estava em vez de "nascer" na primeira aba.
let dockMemo: { l: number; r: number } | null = null;

/** O que o botão + faz em cada aba (sem entrada = botão escondido). */
function useFabAction(pathname: string, navigate: ReturnType<typeof useNavigate>): { label: string; icon: LucideIcon; run: () => void } | null {
  if (pathname === "/admin" || pathname.startsWith("/admin/agenda") || pathname.startsWith("/admin/contratos")) {
    return { label: "Nova reserva", icon: Plus, run: () => openNewReservation() };
  }
  if (pathname.startsWith("/admin/clientes")) return { label: "Novo cliente", icon: UserPlus, run: () => navigate("/admin/clientes?novo=cliente") };
  if (pathname.startsWith("/admin/financeiro")) return { label: "Lançar despesa ou entrada", icon: Plus, run: () => navigate("/admin/financeiro?novo=despesa") };
  return null;
}

function MobileDock() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { signOut, profile } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const primary = NAV.filter((n) => MOBILE_PRIMARY.includes(n.to));
  const secondary = NAV.filter((n) => !MOBILE_PRIMARY.includes(n.to));
  const moreActive = secondary.some((n) => isActive(pathname, n)) || pathname.startsWith(SETTINGS_ITEM.to);
  const fab = useFabAction(pathname, navigate);

  useEffect(() => setMoreOpen(false), [pathname]);

  // Índice da aba ativa: as principais e, por último, "Mais".
  const idx = (() => {
    const i = primary.findIndex((n) => isActive(pathname, n));
    return i >= 0 ? i : moreActive ? primary.length : -1;
  })();

  // Pílula "líquida": a borda da frente corre mais rápido que a de trás, então ela
  // estica ao passar pelas abas do caminho e se recolhe ao chegar.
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

  // Girar o celular / mudar o tamanho: só reposiciona, sem animar.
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
    { key: "mais", icon: MoreHorizontal, label: "Mais", item: null as NavItem | null },
  ];
  const cellCls = "relative flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full";

  return (
    <>
      <AnimatePresence>
        {fab && (
          <motion.button
            key="fab"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: "spring", stiffness: 520, damping: 32 }}
            onClick={fab.run}
            className="glass-gold fixed right-4 z-40 grid h-14 w-14 place-items-center rounded-full lg:hidden"
            style={{ bottom: "calc(var(--safe-bottom) + 86px)" }}
            aria-label={fab.label}
            title={fab.label}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={fab.label} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.18 }}>
                <fab.icon className="h-6 w-6" strokeWidth={2.4} />
              </motion.span>
            </AnimatePresence>
          </motion.button>
        )}
      </AnimatePresence>
      <nav className="fixed inset-x-0 z-40 flex justify-center px-4 lg:hidden" style={{ bottom: "calc(var(--safe-bottom) + 12px)" }}>
        <div ref={bar} className="glass-strong relative isolate flex w-full max-w-[420px] items-center justify-between rounded-full p-1.5">
          {/* Pílula */}
          {idx >= 0 && ready && (
            <motion.span aria-hidden className="pointer-events-none absolute bottom-1.5 top-1.5 z-0 rounded-full bg-espresso shadow-[0_8px_20px_-10px_rgb(var(--shadow-rgb)/0.8)] dark:bg-gold/90" style={{ left: l, right: r }} />
          )}
          {/* Abas (texto apagado) */}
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
          {/* Mesmas abas em cor clara, visíveis só dentro da pílula */}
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
                    "flex min-h-[96px] flex-col justify-between rounded-[22px] p-4 transition-colors",
                    active ? "bg-espresso text-espresso-fg" : "card text-foreground/85",
                  )}
                >
                  <Icon className={cn("h-5 w-5", active ? "text-gold-bright" : "text-gold-soft")} strokeWidth={1.8} />
                  <span>
                    <span className="block text-[15px] font-semibold">{item.label}</span>
                    {item.hint && <span className={cn("block text-[12px]", active ? "text-espresso-muted" : "text-muted-foreground")}>{item.hint}</span>}
                  </span>
                </NavLink>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <span className="text-sm text-muted-foreground">{firstName(profile) ? `Conectado como ${firstName(profile)}` : profile?.email}</span>
            <div className="flex items-center gap-1">
              <ThemeToggle className="h-10 w-10" />
              <button
                onClick={async () => { await signOut(); navigate("/entrar", { replace: true }); }}
                className="flex items-center gap-2 rounded-full px-4 py-2 text-sm text-foreground/80 hover:bg-tint/[0.06]"
              >
                <LogOut className="h-4 w-4" /> Sair
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Links dos avisos e da busca (?reserva=id) abrem a ficha da reserva em qualquer tela. */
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

/** "Nova reserva" de qualquer tela (barra de cima, botão flutuante, busca, Início). */
function GlobalNewReservation() {
  const [opts, setOpts] = useState<NewReservationOptions | null>(null);
  const [, setParams] = useSearchParams();
  useEffect(() => onNewReservation((o) => setOpts(o)), []);
  return (
    <ReservationForm
      open={!!opts}
      onOpenChange={(o) => !o && setOpts(null)}
      initialDate={opts?.date}
      initialClient={opts?.client ?? null}
      onSaved={(id) => setParams((p) => { const n = new URLSearchParams(p); n.set("reserva", id); return n; }, { replace: true })}
    />
  );
}

export default function AdminLayout() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  useNotificationsRealtime();
  useSystemFrame("espaco");
  // Navegador da equipe: o site (espacomaljj.com.br) não conta essas visitas nas métricas.
  useEffect(() => { markStaffBrowser(); }, []);

  const toggle = () => setCollapsed((c) => {
    const n = !c;
    try { localStorage.setItem(COLLAPSE_KEY, n ? "1" : "0"); } catch { /* sem armazenamento */ }
    return n;
  });

  return (
    <div className="relative min-h-[100dvh]" style={{ ["--sb" as string]: collapsed ? "var(--sidebar-w-collapsed)" : "var(--sidebar-w)" }}>
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <MobileTopBar />

      <div className="min-h-[100dvh] transition-[padding] duration-[380ms] ease-liquid lg:pl-[var(--sb)]">
        <DesktopTopBar />
        <main className="w-full px-4 pb-[calc(var(--safe-bottom)+112px)] pt-[calc(var(--safe-top)+68px)] lg:px-8 lg:pb-12 lg:pt-4">
          <GoogleAlert />
          {/* Só animação de entrada: a página anterior sai na hora (nunca fica tela em branco). */}
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 30 }}
            className="mx-auto w-full max-w-[1280px]"
          >
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </motion.div>
        </main>
      </div>

      <MobileDock />
      <ReservationFromLink />
      <GlobalNewReservation />
      <CommandPalette />
      <OnboardingHost />
    </div>
  );
}
