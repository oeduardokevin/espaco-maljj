import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { ThemeProvider } from "@/hooks/useTheme";
import { BootScreen } from "@/components/layout/PageFallback";
import { Button } from "@/components/ui/button";
import { isStandalonePWA } from "@/lib/pwa";
import { pageName, track } from "@/lib/track";
import { hostKind, wrongHostTarget } from "@/lib/hosts";
import { DEMO_BASE, isDemo } from "@/demo/mode";
import { entryPath, loadSystem, type SystemId } from "@/lib/systems";
import { SystemTransition } from "@/components/systems/SystemTransition";

const DemoBar = lazy(() => import("@/demo/DemoBar"));
const DEMO = isDemo();

const AdminLayout = lazy(loadSystem.espaco);
const ArenaLayout = lazy(loadSystem.arena);
const ArenaHome = lazy(() => import("@/arena/pages/ArenaHome"));
const ArenaSettings = lazy(() => import("@/arena/pages/ArenaSettings"));
const ArenaFinance = lazy(() => import("@/arena/pages/ArenaFinance"));
const GroupPage = lazy(() => import("@/components/grupo/GroupPage"));
const ArenaPanel = lazy(() => import("@/arena/pages/ArenaPanel"));
const ArenaSite = lazy(() => import("@/arena/site/ArenaSite"));
const ArenaSiteBooking = lazy(() => import("@/arena/site/ArenaSiteBooking"));
const ArenaAgenda = lazy(() => import("@/arena/pages/ArenaAgenda"));
const ArenaClients = lazy(() => import("@/arena/pages/ArenaClients"));
const ArenaSchool = lazy(() => import("@/arena/pages/ArenaSchool"));
const PublicHome = lazy(() => import("@/pages/PublicHome"));
const PrivacyPage = lazy(() => import("@/pages/public/Legal").then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import("@/pages/public/Legal").then((m) => ({ default: m.TermsPage })));
const Login = lazy(() => import("@/pages/Login"));
const FirstAccess = lazy(() => import("@/pages/FirstAccess"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const Reservar = lazy(() => import("@/pages/public/Reservar"));
const ContractPage = lazy(() => import("@/pages/public/ContractPage"));
const Dashboard = lazy(() => import("@/pages/admin/Dashboard"));
const Agenda = lazy(() => import("@/pages/admin/Agenda"));
const Contracts = lazy(() => import("@/pages/admin/Contracts"));
const Clients = lazy(() => import("@/pages/admin/Clients"));
const Financial = lazy(() => import("@/pages/admin/Financial"));
const Reports = lazy(() => import("@/pages/admin/Reports"));
const Settings = lazy(() => import("@/pages/admin/Settings"));
const Prospeccao = lazy(() => import("@/pages/Prospeccao"));
const SiteMetrics = lazy(() => import("@/pages/admin/SiteMetrics"));

/** Métricas do site: conta cada página pública aberta (o painel e o login não entram). */
function PageTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (hostKind() === "app" || /^\/(admin|arena|entrar|primeiro-acesso|app|bio|prospeccao|prospec%C3%A7%C3%A3o|prospecção)(\/|$)/.test(pathname)) return;
    track("pagina", pageName(pathname));
  }, [pathname]);
  return null;
}

/** Link da bio do Instagram: espacomaljj.com.br/bio → direto na agenda da reserva, marcado como Instagram. */
const BIO_TARGET = "/reservar?utm_source=instagram&utm_medium=bio&utm_campaign=link_na_bio";

/**
 * Site em espacomaljj.com.br e painel em app.espacomaljj.com.br:
 * quem abre uma página no endereço errado é levado para o certo (com o mesmo caminho).
 */
function HostGuard({ children }: { children: React.ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const target = wrongHostTarget(pathname, search, hash);
  useEffect(() => { if (target) window.location.replace(target); }, [target]);
  return target ? <BootScreen /> : <>{children}</>;
}

// Se alguma leitura do banco falhar, avisa na tela (antes a tela só ficava zerada, sem dizer nada).
let lastLoadError = 0;
const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      if (Date.now() - lastLoadError < 8000) return;
      lastLoadError = Date.now();
      console.error("[carregar]", error);
      toast.error("Não foi possível carregar parte dos dados. Atualize a página; se continuar, avise o suporte.", { duration: 8000 });
    },
  }),
  defaultOptions: {
    queries: { staleTime: 60_000, gcTime: 10 * 60_000, refetchOnWindowFocus: false, retry: 1 },
  },
});

/** Conta logada mas sem perfil de equipe: não vê nada do sistema. */
function NoAccess() {
  const { signOut, user } = useAuth();
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="font-display text-3xl">Sem acesso ao painel</p>
      <p className="max-w-sm text-muted-foreground">A conta {user?.email} não faz parte da equipe do Espaço Maljj.</p>
      <Button variant="outline" onClick={signOut}>Sair</Button>
    </div>
  );
}

function RequireStaff({ children, allowPasswordChange = false }: { children: React.ReactNode; allowPasswordChange?: boolean }) {
  const { session, profile, loading, notStaff } = useAuth();
  const location = useLocation();
  if (loading || (session && !profile && !notStaff)) return <BootScreen />;
  if (!session) return <Navigate to="/entrar" replace state={{ from: location.pathname }} />;
  if (notStaff) return <NoAccess />;
  if (profile?.must_change_password && !allowPasswordChange) return <Navigate to="/primeiro-acesso" replace />;
  return <>{children}</>;
}

/** Onde a pessoa continua: último sistema e última tela usados neste aparelho. */
const startPath = (systems?: SystemId[] | null) => (DEMO ? "/admin" : entryPath(systems));

/** Só entra no sistema quem tem acesso a ele (os outros vão para o sistema que usam). */
function RequireSystem({ id, children }: { id: SystemId; children: React.ReactNode }) {
  const { profile } = useAuth();
  if (DEMO) return id === "espaco" ? <>{children}</> : <Navigate to="/admin" replace />;
  const allowed = profile?.systems?.length ? profile.systems : ["espaco" as SystemId];
  if (!allowed.includes(id)) return <Navigate to={startPath(allowed)} replace />;
  return <>{children}</>;
}

function LoginRoute() {
  const { session, profile, loading } = useAuth();
  if (loading) return <BootScreen />;
  if (session && profile) return <Navigate to={profile.must_change_password ? "/primeiro-acesso" : startPath(profile.systems)} replace />;
  return <Login />;
}

/** Entrada do app instalado (start_url do manifesto) e depois do login: continua de onde parou. */
function AppEntry() {
  const { session, profile, loading, notStaff } = useAuth();
  if (loading || (session && !profile && !notStaff)) return <BootScreen />;
  return <Navigate to={session ? startPath(profile?.systems) : "/entrar"} replace />;
}

/** Raiz: visitante vê o site; app aberto pelo ícone vai direto para o painel. */
function PublicRoot() {
  if (isStandalonePWA() || hostKind() === "app") return <AppEntry />;
  return <PublicHome />;
}

export default function App() {
  return (
    <ThemeProvider>
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <TooltipProvider delayDuration={300}>
          <AuthProvider>
            <BrowserRouter basename={DEMO ? DEMO_BASE : undefined}>
              {!DEMO && <PageTracker />}
              <HostGuard>
              <Suspense fallback={<BootScreen />}>
                <Routes>
                  <Route path="/" element={DEMO ? <Navigate to="/admin" replace /> : <PublicRoot />} />
                  {DEMO && <Route path="/entrar" element={<Navigate to="/admin" replace />} />}
                  {DEMO && <Route path="/primeiro-acesso" element={<Navigate to="/admin" replace />} />}
                  {!DEMO && <Route path="/prospeccao" element={<Prospeccao />} />}
                  {!DEMO && <Route path="/prospecção" element={<Navigate to="/prospeccao" replace />} />}
                  <Route path="/app" element={<AppEntry />} />
                  <Route path="/bio" element={<Navigate to={BIO_TARGET} replace />} />
                  <Route path="/reservar" element={<Reservar />} />
                  <Route path="/arenamaljj" element={<ArenaSite />} />
                  <Route path="/arenamaljj/reserva/:token" element={<ArenaSiteBooking />} />
                  <Route path="/privacidade" element={<PrivacyPage />} />
                  <Route path="/termos" element={<TermsPage />} />
                  <Route path="/contrato/:token" element={<ContractPage />} />
                  <Route path="/entrar" element={<LoginRoute />} />
                  <Route
                    path="/primeiro-acesso"
                    element={<RequireStaff allowPasswordChange><FirstAccess /></RequireStaff>}
                  />
                  <Route
                    path="/admin"
                    element={<RequireStaff><RequireSystem id="espaco"><AdminLayout /></RequireSystem></RequireStaff>}
                  >
                    <Route index element={<Dashboard />} />
                    <Route path="agenda" element={<Agenda />} />
                    <Route path="contratos" element={<Contracts />} />
                    <Route path="clientes" element={<Clients />} />
                    <Route path="financeiro" element={<Financial />} />
                    <Route path="relatorios" element={<Reports />} />
                    <Route path="grupo" element={<GroupPage />} />
                    <Route path="configuracoes" element={<Settings />} />
                    <Route path="metricas" element={<SiteMetrics />} />
                    <Route path="*" element={<Navigate to="/admin" replace />} />
                  </Route>
                  {!DEMO && (
                    <Route
                      path="/arena"
                      element={<RequireStaff><RequireSystem id="arena"><ArenaLayout /></RequireSystem></RequireStaff>}
                    >
                      <Route index element={<ArenaHome />} />
                      <Route path="agenda" element={<ArenaAgenda />} />
                      <Route path="clientes" element={<ArenaClients />} />
                      <Route path="escolinha" element={<ArenaSchool />} />
                      <Route path="financeiro" element={<ArenaFinance />} />
                      <Route path="painel" element={<ArenaPanel />} />
                      <Route path="grupo" element={<GroupPage />} />
                      <Route path="configuracoes" element={<ArenaSettings />} />
                      <Route path="*" element={<Navigate to="/arena" replace />} />
                    </Route>
                  )}
                  <Route path="*" element={<NotFound />} />
                </Routes>
                {!DEMO && <SystemTransition />}
              </Suspense>
              </HostGuard>
              <Toaster />
              {DEMO && <Suspense fallback={null}><DemoBar /></Suspense>}
            </BrowserRouter>
          </AuthProvider>
        </TooltipProvider>
      </MotionConfig>
    </QueryClientProvider>
    </ThemeProvider>
  );
}

