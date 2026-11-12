import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { sharedRequest } from "@/lib/sharedRequest";
import { isDemo } from "@/demo/mode";
import { toast } from "sonner";
import type { SystemId } from "@/lib/systems";

export type Role = "owner" | "admin";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  must_change_password: boolean;
  password_changed_at: string | null;
  /** Quando terminou a apresentação do sistema (nulo = mostra no próximo acesso). */
  tour_done_at: string | null;
  /** Sistemas que a pessoa usa (Espaço e/ou Arena). */
  systems: SystemId[];
}

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  /** true enquanto lê a sessão guardada no aparelho (sem ir ao servidor). */
  loading: boolean;
  /** true quando há sessão mas a conta não é da equipe (sem perfil). */
  notStaff: boolean;
  refreshProfile: () => Promise<Profile | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

async function fetchProfile(userId: string): Promise<Profile | null> {
  return sharedRequest(`profile:${userId}`, async () => {
    const { data } = await supabase
      .from("profiles")
      .select("id, email, full_name, role, must_change_password, password_changed_at, tour_done_at, systems")
      .eq("id", userId)
      .maybeSingle();
    return (data as Profile | null) ?? null;
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [notStaff, setNotStaff] = useState(false);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s?.user) {
      setProfile(null);
      setNotStaff(false);
      return null;
    }
    const p = await fetchProfile(s.user.id);
    setProfile(p);
    setNotStaff(!p);
    return p;
  }, []);

  useEffect(() => {
    let alive = true;

    // Sessão lida do aparelho — não faz ida ao servidor (ver lib/authUser.ts).
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      await loadProfile(data.session);
      if (alive) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // Renovação de token não muda o perfil: evita leitura extra a cada hora.
      if (event === "TOKEN_REFRESHED") return;
      // Fora do callback para não travar o cliente do Supabase.
      setTimeout(() => { void loadProfile(s); }, 0);
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const refreshProfile = useCallback(() => loadProfile(session), [loadProfile, session]);

  const signOut = useCallback(async () => {
    if (isDemo()) { toast.info("Na demonstração você não precisa sair. É só fechar a página."); return; }
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
  }, []);

  const value = useMemo<AuthState>(
    () => ({ session, user: session?.user ?? null, profile, loading, notStaff, refreshProfile, signOut }),
    [session, profile, loading, notStaff, refreshProfile, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth precisa estar dentro de <AuthProvider>");
  return ctx;
}

export function firstName(p: Profile | null): string {
  return (p?.full_name || "").trim().split(/\s+/)[0] || "";
}
