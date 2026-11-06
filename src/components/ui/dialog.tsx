import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    data-sheet-overlay=""
    className={cn(
      "fixed inset-0 z-50 bg-[hsl(var(--overlay)/0.35)] dark:bg-black/55 backdrop-blur-[6px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

// Classes que valem para a "moldura" do modal (tamanho, cantos, recorte); o resto
// (espaçamento, padding, gap) vai para a área que rola por dentro.
const OUTER_RE = /^(?:[a-z0-9-]+:)*(?:max-w-|min-w-|w-|max-h-|min-h-|h-|rounded|overflow-hidden|border|bg-|shadow)/;
function splitClasses(className?: string) {
  const outer: string[] = [];
  const inner: string[] = [];
  for (const t of (className ?? "").split(/\s+/).filter(Boolean)) (OUTER_RE.test(t) ? outer : inner).push(t);
  return { outer: outer.join(" "), inner: inner.join(" ") };
}

const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 640px)").matches;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    /** Esconde o X padrão (quando o modal já tem um botão de fechar próprio no cabeçalho). */
    hideClose?: boolean;
    /** Mantido por compatibilidade: arrastar para fechar vale para todos os modais no celular. */
    hideGrab?: boolean;
  }
>(({ className, children, hideClose, hideGrab: _hideGrab, ...props }, ref) => {
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  const [node, setNode] = React.useState<HTMLDivElement | null>(null);
  const { outer, inner } = splitClasses(className);

  const setRefs = React.useCallback((n: HTMLDivElement | null) => {
    contentRef.current = n;
    setNode(n);
    if (typeof ref === "function") ref(n);
    else if (ref) (ref as React.MutableRefObject<HTMLDivElement | null>).current = n;
  }, [ref]);

  // ── Puxar para baixo para fechar (celular) ─────────────────────────────
  // Vale pela alça/topo a qualquer momento e pelo conteúdo quando ele já está no topo.
  React.useEffect(() => {
    const content = node;
    const scroller = scrollRef.current;
    if (!content || !scroller) return;
    const st = { on: false, armed: false, fromHandle: false, y0: 0, x0: 0, dy: 0, h: 1, t0: 0 };
    const overlay = () => document.querySelector<HTMLElement>('[data-sheet-overlay][data-state="open"]');

    const start = (e: TouchEvent) => {
      if (isDesktop() || e.touches.length !== 1) return;
      const t = e.touches[0];
      const target = e.target as HTMLElement;
      st.fromHandle = !!target.closest("[data-sheet-handle]");
      st.armed = st.fromHandle || scroller.scrollTop <= 0;
      st.on = false; st.y0 = t.clientY; st.x0 = t.clientX; st.dy = 0; st.h = content.offsetHeight || 1; st.t0 = Date.now();
    };
    const move = (e: TouchEvent) => {
      if (!st.armed) return;
      const t = e.touches[0];
      const dy = t.clientY - st.y0;
      const dx = Math.abs(t.clientX - st.x0);
      if (!st.on) {
        if (dy < 6 || dx > dy) { if (dy < -4 || dx > 10) st.armed = false; return; }
        if (!st.fromHandle && scroller.scrollTop > 0) { st.armed = false; return; }
        st.on = true; st.y0 = t.clientY; content.style.transition = "none";
      }
      e.preventDefault();
      st.dy = Math.max(0, t.clientY - st.y0);
      content.style.transform = `translateY(${st.dy}px)`;
      const ov = overlay(); if (ov) ov.style.opacity = String(Math.max(0.15, 1 - st.dy / st.h));
    };
    const end = () => {
      if (!st.on) { st.armed = false; return; }
      st.on = false; st.armed = false;
      const ov = overlay();
      const fast = st.dy > 60 && st.dy / Math.max(1, Date.now() - st.t0) > 0.6;
      if (st.dy > Math.min(140, st.h * 0.25) || fast) {
        content.style.transition = "transform .22s ease-in";
        content.style.transform = "translateY(100%)";
        if (ov) { ov.style.transition = "opacity .22s"; ov.style.opacity = "0"; }
        window.setTimeout(() => { content.style.animation = "none"; closeRef.current?.click(); }, 200);
      } else {
        content.style.transition = "transform .28s cubic-bezier(.2,.9,.3,1)";
        content.style.transform = "translateY(0)";
        if (ov) { ov.style.transition = "opacity .22s"; ov.style.opacity = ""; }
      }
    };
    content.addEventListener("touchstart", start, { passive: true });
    content.addEventListener("touchmove", move, { passive: false });
    content.addEventListener("touchend", end);
    content.addEventListener("touchcancel", end);
    return () => {
      content.removeEventListener("touchstart", start);
      content.removeEventListener("touchmove", move);
      content.removeEventListener("touchend", end);
      content.removeEventListener("touchcancel", end);
    };
  }, [node]);

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={setRefs}
        className={cn(
          // Moldura: não rola; a alça e o X ficam sempre visíveis.
          "glass-strong fixed z-50 flex flex-col overflow-hidden outline-none duration-300",
          "before:hidden border border-b-0 border-gold/35 sm:border-b",
          "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
          // Celular: folha que sobe de baixo
          "inset-x-0 bottom-0 w-full max-h-[92dvh] rounded-t-[28px]",
          "data-[state=open]:slide-in-from-bottom-full data-[state=closed]:slide-out-to-bottom-full",
          // Computador: cartão centralizado
          "sm:inset-x-auto sm:bottom-auto sm:left-[50%] sm:top-[50%] sm:max-w-lg sm:max-h-[90dvh] sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-2xl",
          "sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95 sm:data-[state=closed]:slide-out-to-left-1/2 sm:data-[state=closed]:slide-out-to-top-[48%] sm:data-[state=open]:slide-in-from-left-1/2 sm:data-[state=open]:slide-in-from-top-[48%]",
          outer,
        )}
        {...props}
      >
        {/* Alça para puxar (celular) */}
        <div data-sheet-handle className="absolute inset-x-0 top-0 z-[60] flex h-7 touch-none justify-center pt-2 sm:hidden" aria-hidden>
          <div className="h-1.5 w-11 rounded-full bg-[rgb(140_130_120/0.6)] shadow-[0_0_0_1px_rgb(255_255_255/0.25)]" />
        </div>
        {/* Fechar */}
        {!hideClose && (
          <DialogPrimitive.Close
            className="absolute right-3 top-3 z-[61] grid h-9 w-9 place-items-center rounded-full border border-border/70 bg-surface/90 text-foreground/75 shadow-card backdrop-blur transition hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            aria-label="Fechar"
          >
            <X className="h-[18px] w-[18px]" />
          </DialogPrimitive.Close>
        )}
        {/* Área que rola. A grade fica num bloco de altura livre dentro dela: assim
            nenhuma faixa (ex.: cabeçalho café) é espremida quando o conteúdo é longo. */}
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
          <div className={cn("relative grid grid-cols-[minmax(0,1fr)] gap-5 p-6 sm:p-7", inner)}>
            {children}
          </div>
        </div>
        {/* Fechar oculto (usado pelo gesto de arrastar) */}
        <DialogPrimitive.Close ref={closeRef} tabIndex={-1} aria-hidden className="sr-only" />
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-1.5 text-center sm:text-left", className)} {...props} />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>button]:w-full [&>button]:h-11 sm:[&>button]:w-auto sm:[&>button]:h-10", className)} {...props} />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("pr-10 text-xl font-bold leading-tight tracking-tight text-foreground", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
