import { useLayoutEffect } from "react";
import { Link } from "react-router-dom";
import { MapPin, MessageCircle } from "lucide-react";
import { waLink } from "@/lib/format";
import { cn } from "@/lib/utils";

export const SITE_BASE = "/arenamaljj";

/** Liga o tema da Arena enquanto o site está aberto (e devolve o do Espaço ao sair). */
function useArenaTheme(title: string) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const had = root.classList.contains("arena");
    root.classList.add("arena");
    const prevTitle = document.title;
    document.title = title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const prevColor = meta?.content;
    if (meta) meta.content = root.classList.contains("dark") ? "#15110d" : "#f3ede2";
    return () => {
      if (!had) root.classList.remove("arena");
      document.title = prevTitle;
      if (meta && prevColor) meta.content = prevColor;
    };
  }, [title]);
}

export const mapsLink = (address: string | null) =>
  address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`Arena Maljj ${address}`)}` : null;

export function SiteShell({ children, whatsapp, address, title = "Arena Maljj · Reserve sua quadra", bottomBar = false }: {
  children: React.ReactNode; whatsapp?: string | null; address?: string | null; title?: string;
  /** Há uma barra fixa embaixo no celular: o rodapé ganha espaço para não ficar escondido atrás dela. */
  bottomBar?: boolean;
}) {
  useArenaTheme(title);
  const wa = waLink(whatsapp, "Olá! Vim pelo site de reservas da Arena Maljj.");
  const maps = mapsLink(address ?? null);
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background">
        <div className="mx-auto flex h-[60px] max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link to={SITE_BASE} className="flex items-center gap-2.5" aria-label="Arena Maljj · início">
            <img src="/brand/arena/selo.webp" alt="" className="h-10 w-10 rounded-full" draggable={false} />
            <span className="font-display text-[19px] leading-[0.9] tracking-tight">ARENA<br />MALJJ</span>
          </Link>
          <div className="flex-1" />
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-semibold ring-1 ring-inset ring-border hover:bg-tint/[0.05]">
              <MessageCircle className="h-4 w-4 text-success" /> <span className="hidden sm:inline">WhatsApp</span>
            </a>
          )}
        </div>
      </header>
      <main>{children}</main>
      <footer className={cn("border-t border-border/60 transition-[padding] duration-300", bottomBar && "pb-[calc(env(safe-area-inset-bottom)+96px)] lg:pb-0")}>
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-[13.5px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src="/brand/arena/selo.webp" alt="" className="h-8 w-8 rounded-full opacity-90" draggable={false} />
            <span><b className="text-foreground">Arena Maljj</b>{address ? ` · ${address}` : ""}</span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {maps && <a href={maps} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-foreground"><MapPin className="h-4 w-4" /> Como chegar</a>}
            {wa && <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-foreground"><MessageCircle className="h-4 w-4" /> Falar com a Arena</a>}
            <Link to="/privacidade" className="hover:text-foreground">Privacidade</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
