import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/manrope";
import "./index.css";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { isChunkLoadError, reloadForStaleChunk } from "./lib/chunkReload";
import { hostKind } from "./lib/hosts";
import { isDemo } from "./demo/mode";

// O app instalável (PWA) é o painel: o manifesto só existe no app.espacomaljj.com.br
// (e nos endereços de teste). No site dos clientes o navegador não oferece instalar o painel.
if (!isDemo() && hostKind() !== "site") {
  const link = document.createElement("link");
  link.rel = "manifest";
  link.href = "/manifest.json";
  document.head.appendChild(link);
}

// Depois de um deploy novo, abas antigas pedem arquivos que não existem mais:
// recarrega uma vez (com trava) para pegar a versão nova.
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  reloadForStaleChunk();
});
window.addEventListener("unhandledrejection", (event) => {
  if (isChunkLoadError(event.reason)) {
    event.preventDefault();
    reloadForStaleChunk();
  }
});

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Elemento #root não encontrado");
const root = createRoot(rootElement);

function BootstrapError({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <div className="surface w-full max-w-md rounded-3xl p-6">
        <h1 className="font-display text-2xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
        <button onClick={() => window.location.reload()} className="glass-gold mt-5 h-11 w-full rounded-full text-sm font-semibold">
          Recarregar
        </button>
      </div>
    </div>
  );
}

async function bootstrap() {
  if (isDemo()) {
    const { installDemo } = await import("./demo/install");
    installDemo();
  } else if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) {
    root.render(
      <BootstrapError
        title="Configuração incompleta"
        description="Faltam as variáveis do Supabase no arquivo .env.local (veja o .env.example)."
      />,
    );
    return;
  }
  try {
    const { default: App } = await import("./App.tsx");
    root.render(
      <React.StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </React.StrictMode>,
    );
  } catch (error) {
    if (isChunkLoadError(error)) return reloadForStaleChunk();
    console.error("[Bootstrap] Falha ao carregar a aplicação:", error);
    root.render(<BootstrapError title="Erro ao carregar" description="Tente recarregar a página." />);
  }
}

void bootstrap();

if (isDemo()) {
  // Demonstração: sem service worker (nada de cache nem notificações reais).
} else if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((err) => console.error("[SW] Falha ao registrar:", err));
  });
} else if ("serviceWorker" in navigator) {
  // Em desenvolvimento: o service worker só cuida das notificações (sem cache, para não atrapalhar o Vite).
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js?dev=1").catch((err) => console.error("[SW] Falha ao registrar:", err));
  });
}
