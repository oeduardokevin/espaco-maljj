import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";
import { Ambient } from "@/components/brand/Ambient";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Mark } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { useAuth } from "@/hooks/useAuth";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Primeiro acesso da proprietária: confirma o nome e troca a senha provisória.
 * Só aparece enquanto o perfil estiver marcado com must_change_password.
 */
export default function FirstAccess() {
  const { profile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [name, setName] = useState(profile?.full_name === "Espaço Maljj" ? "" : profile?.full_name || "");

  if (profile && !profile.must_change_password && step !== 2) return <Navigate to="/admin" replace />;

  const done = async () => {
    setStep(2);
    await refreshProfile();
    window.setTimeout(() => navigate("/admin", { replace: true }), 1600);
  };

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center px-5 pb-[calc(var(--safe-bottom)+24px)] pt-[calc(var(--safe-top)+24px)]">
      <Ambient />
      <ThemeToggle className="absolute right-4 top-[calc(var(--safe-top)+16px)] z-10" />
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex items-center justify-center gap-2">
          {[0, 1].map((i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all duration-500 ease-liquid ${step >= i ? "w-8 bg-gold" : "w-4 bg-tint/15"}`}
            />
          ))}
        </div>

        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div
              key="s0"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.45, ease: EASE }}
              className="glass rounded-[30px] p-6 sm:p-7"
            >
              <Mark className="mb-6 h-10 w-auto" />
              <h1 className="font-display text-[32px] leading-tight tracking-wide">Boas-vindas ao seu painel</h1>
              <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
                Aqui ficam as reservas, os contratos, a agenda e o financeiro do Espaço Maljj. Antes de começar, dois passos rápidos.
              </p>
              <label className="mt-7 block">
                <span className="label mb-2 block">Como prefere ser chamada?</span>
                <input
                  className="field"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome"
                  autoComplete="name"
                  autoFocus
                />
              </label>
              <Button className="mt-7 w-full" size="lg" disabled={!name.trim()} onClick={() => setStep(1)}>
                Continuar <ArrowRight />
              </Button>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div
              key="s1"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.45, ease: EASE }}
              className="glass rounded-[30px] p-6 sm:p-7"
            >
              <h1 className="font-display text-[32px] leading-tight tracking-wide">Crie sua senha</h1>
              <p className="mb-6 mt-3 text-[15px] leading-relaxed text-muted-foreground">
                A senha que você recebeu é provisória. Escolha uma só sua — ninguém mais vai saber.
              </p>
              <ChangePasswordForm fullName={name.trim()} submitLabel="Salvar e entrar" onDone={done} />
              <button onClick={() => setStep(0)} className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground">
                Voltar
              </button>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="s2"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, ease: EASE }}
              className="glass flex flex-col items-center rounded-[30px] px-6 py-12 text-center"
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", stiffness: 300, damping: 18, delay: 0.1 }}
                className="glass-gold mb-6 grid h-16 w-16 place-items-center rounded-full"
              >
                <Check className="h-7 w-7" strokeWidth={2.4} />
              </motion.div>
              <h1 className="font-display text-[32px] tracking-wide">Tudo pronto{name ? `, ${name.split(" ")[0]}` : ""}</h1>
              <p className="mt-2 text-[15px] text-muted-foreground">Abrindo o painel…</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
