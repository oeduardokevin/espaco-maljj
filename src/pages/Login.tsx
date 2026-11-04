import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Ambient } from "@/components/brand/Ambient";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/PasswordField";
import { authErrorMessage } from "@/lib/authErrors";
import { isStandalonePWA } from "@/lib/pwa";

const EMAIL_KEY = "maljj:last-email";
const EASE = [0.22, 1, 0.36, 1] as const;

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try { setEmail(localStorage.getItem(EMAIL_KEY) || ""); } catch { /* sem armazenamento */ }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const clean = email.trim().toLowerCase();
    const { error: err } = await supabase.auth.signInWithPassword({ email: clean, password });
    setLoading(false);
    if (err) return setError(authErrorMessage(err));
    try { localStorage.setItem(EMAIL_KEY, clean); } catch { /* ok */ }
    navigate("/admin", { replace: true });
  }

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center px-5 pb-[calc(var(--safe-bottom)+24px)] pt-[calc(var(--safe-top)+24px)]">
      <Ambient />
      <ThemeToggle className="absolute right-4 top-[calc(var(--safe-top)+16px)] z-10" />

      <motion.div
        initial={{ opacity: 0, y: 14, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.9, ease: EASE }}
        className="mb-9"
      >
        <Logo className="w-[220px] sm:w-[250px]" />
      </motion.div>

      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.8, delay: 0.12, ease: EASE }}
        className="glass w-full max-w-[400px] rounded-[30px] p-6 sm:p-7"
      >
        <h1 className="font-display text-[30px] leading-none tracking-wide">Entrar no painel</h1>
        <p className="mt-2 text-[15px] text-muted-foreground">Reservas, contratos e agenda do espaço.</p>

        <div className="mt-7 space-y-4">
          <label className="block">
            <span className="label mb-2 block">E-mail</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
              placeholder="seu@email.com"
            />
          </label>
          <label className="block">
            <span className="label mb-2 block">Senha</span>
            <PasswordField
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        </div>

        {error && (
          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-4 text-sm text-destructive" role="alert">
            {error}
          </motion.p>
        )}

        <Button type="submit" size="lg" className="mt-7 w-full" disabled={loading}>
          {loading && <Loader2 className="animate-spin" />}
          Entrar
        </Button>
      </motion.form>

      {!isStandalonePWA() && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 0.6 }}>
          <Link to="/" className="mt-7 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Voltar ao site
          </Link>
        </motion.div>
      )}
    </div>
  );
}
