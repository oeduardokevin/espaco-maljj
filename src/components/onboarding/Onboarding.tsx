import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, BellRing, CalendarDays, CalendarSync, Check, CheckCircle2, ChevronRight, CircleDollarSign,
  DatabaseBackup, Download, ExternalLink, FileSignature, Globe, HardDrive, LayoutDashboard, Loader2, Lock, MoreHorizontal, PartyPopper, RefreshCw,
  ScanLine, Send, Share, ShieldCheck, Smartphone, SquarePlus, Users, Wallet, X,
  type LucideIcon,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Mark } from "@/components/brand/Logo";
import { firstName, useAuth } from "@/hooks/useAuth";
import { currentSubscription, enablePush, isIOS, pushSupported, sendTestPush } from "@/lib/push";
import { canPromptInstall, isStandalonePWA, onInstallAvailability, promptInstall } from "@/lib/pwa";
import { cn } from "@/lib/utils";
import { appOrigin, siteOrigin } from "@/lib/hosts";
import { dismissPushPrompt, pushPromptDismissed, rememberTourReturn, takeTourReturn, TOUR_EVENT, type TourStart } from "./tour";
import { useGoogleStatus } from "@/data/queries";
import { toast } from "sonner";

const EASE = [0.22, 1, 0.36, 1] as const;

/* ─────────────────────────── Ilustrações de cada passo ─────────────────────────── */

function Frame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative mx-auto w-full max-w-[340px] rounded-[22px] border border-border bg-background/60 p-3.5 shadow-sm", className)}>
      {children}
    </div>
  );
}

function Chip({ children, tone = "muted" }: { children: React.ReactNode; tone?: "gold" | "ok" | "warn" | "muted" | "bad" }) {
  const tones = {
    gold: "bg-gold/15 text-gold-soft",
    ok: "bg-success/[0.12] text-success",
    warn: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    bad: "bg-destructive/[0.12] text-destructive",
    muted: "bg-tint/[0.07] text-muted-foreground",
  };
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold", tones[tone])}>{children}</span>;
}

function ArtWelcome() {
  return (
    <div className="flex flex-col items-center">
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.7, ease: EASE }}
        className="overflow-hidden rounded-[28px] shadow-[0_18px_40px_-18px_rgba(120,90,20,0.55)] ring-1 ring-gold/30"
      >
        <img src="/icons/icon-192.png" alt="Ícone do app Maljj" width={96} height={96} className="block h-24 w-24" />
      </motion.div>
      <div className="mt-5 flex flex-wrap justify-center gap-1.5">
        {["Agenda", "Contratos", "Pix com IA", "Financeiro", "Google Agenda", "Avisos"].map((t, i) => (
          <motion.span key={t} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 + i * 0.06 }}>
            <Chip tone="gold">{t}</Chip>
          </motion.span>
        ))}
      </div>
    </div>
  );
}

function ArtDashboard() {
  return (
    <Frame>
      <div className="grid grid-cols-2 gap-2">
        {[
          ["Próximas festas", "6", "esta semana"],
          ["A receber", "R$ 8.450", "no mês"],
          ["Datas livres", "4", "em janeiro"],
          ["Para decidir", "2", "datas em conflito"],
        ].map(([t, v, s], i) => (
          <div key={t} className={cn("rounded-2xl border border-border p-2.5", i === 3 && "border-destructive/30 bg-destructive/[0.05]")}>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t}</p>
            <p className="mt-0.5 text-[17px] font-bold">{v}</p>
            <p className="text-[10px] text-muted-foreground">{s}</p>
          </div>
        ))}
      </div>
    </Frame>
  );
}

function ArtAgenda() {
  const state = (d: number) => (d % 7 === 0 || d % 7 === 6 ? "res" : d === 10 ? "pre" : d === 17 ? "blk" : d === 15 ? "hol" : d % 3 === 0 ? "res" : "free");
  return (
    <Frame>
      <p className="mb-2 text-center text-[13px] font-bold">Março</p>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => {
          const s = state(d);
          return (
            <div
              key={d}
              className={cn(
                "grid aspect-square place-items-center rounded-lg text-[11px] font-semibold",
                s === "res" && "bg-gold/20 text-gold-soft",
                s === "pre" && "bg-amber-400/25 text-amber-700 dark:text-amber-300",
                s === "blk" && "bg-tint/[0.12] text-muted-foreground line-through",
                s === "hol" && "ring-1 ring-gold/60",
                s === "free" && "bg-tint/[0.04]",
              )}
            >
              {d}
            </div>
          );
        })}
      </div>
      <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
        <Chip tone="gold">Reservada</Chip><Chip tone="warn">Pré-reserva</Chip><Chip>Bloqueada</Chip>
      </div>
    </Frame>
  );
}

function ArtSite() {
  return (
    <Frame>
      <div className="flex items-center gap-2 rounded-full bg-tint/[0.06] px-3 py-1.5 text-[11px] text-muted-foreground">
        <Lock className="h-3 w-3" /> {siteOrigin().replace(/^https?:\/\//, "")}/reservar
      </div>
      <div className="mt-3 space-y-2">
        {[
          ["1", "Cliente escolhe a data livre"],
          ["2", "Preenche os dados e vê o valor"],
          ["3", "Vira pré-reserva por 24h"],
          ["4", "Recebe o contrato para assinar"],
        ].map(([n, t]) => (
          <div key={n} className="flex items-center gap-2.5 text-[13px]">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gold/15 text-[11px] font-bold text-gold-soft">{n}</span>
            {t}
          </div>
        ))}
      </div>
    </Frame>
  );
}

function ArtContracts() {
  const rows: [string, string, number, React.ReactNode][] = [
    ["Ana Paula", "14/03", 100, <Chip tone="ok" key="a">Confirmado</Chip>],
    ["Carlos M.", "21/03", 30, <Chip tone="gold" key="b">Assinado</Chip>],
    ["Juliana R.", "28/03", 0, <Chip tone="warn" key="c">Aguardando assinatura</Chip>],
  ];
  return (
    <Frame>
      <div className="divide-y divide-border">
        {rows.map(([n, d, p, c]) => (
          <div key={n} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">{n} <span className="font-medium text-muted-foreground">· {d}</span></p>
              <div className="mt-1 h-1.5 w-full max-w-[110px] overflow-hidden rounded-full bg-tint/[0.08]">
                <div className="h-full rounded-full bg-gold" style={{ width: `${p}%` }} />
              </div>
            </div>
            {c}
          </div>
        ))}
      </div>
    </Frame>
  );
}

function ArtPayments() {
  return (
    <Frame>
      <div className="flex items-start gap-3">
        <div className="grid h-14 w-11 shrink-0 place-items-center rounded-lg border border-dashed border-gold/50 bg-gold/[0.06]">
          <ScanLine className="h-5 w-5 text-gold-soft" />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5 text-[12px]">
          <p className="font-bold">Comprovante enviado pela cliente</p>
          <p className="flex items-center gap-1.5 text-success"><Check className="h-3.5 w-3.5" /> Recebedor confere</p>
          <p className="flex items-center gap-1.5 text-success"><Check className="h-3.5 w-3.5" /> Valor do sinal: R$ 300,00</p>
          <p className="flex items-center gap-1.5 text-success"><Check className="h-3.5 w-3.5" /> Pix concluído hoje</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between rounded-xl bg-gold/10 px-3 py-2 text-[12px]">
        <span className="font-semibold">Restante até 7 dias antes</span>
        <Chip tone="gold">Confirmar</Chip>
      </div>
    </Frame>
  );
}

function ArtFinance() {
  const bars = [62, 80, 45, 92, 70, 58];
  return (
    <Frame>
      <div className="flex items-end justify-between gap-2 px-1" style={{ height: 76 }}>
        {bars.map((h, i) => (
          <motion.div
            key={i}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ delay: 0.1 + i * 0.05, duration: 0.5, ease: EASE }}
            style={{ height: `${h}%`, transformOrigin: "bottom" }}
            className={cn("flex-1 rounded-t-lg", i === bars.length - 1 ? "bg-gold" : "bg-gold/35")}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-dashed border-gold/45 px-3 py-2 text-[12px]">
        <ScanLine className="h-4 w-4 shrink-0 text-gold-soft" />
        <span className="min-w-0 flex-1 truncate"><b>Foto da nota</b> → despesa lançada pela IA</span>
        <Chip tone="ok">Conferir</Chip>
      </div>
    </Frame>
  );
}

function ArtClients() {
  return (
    <Frame>
      <div className="flex items-center gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-full border border-gold/40 bg-gold/10 text-[13px] font-bold text-gold-soft">MS</div>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold">Maria Souza</p>
          <p className="text-[12px] text-muted-foreground">(31) 9 9999-0000 · 3 festas</p>
        </div>
      </div>
      <div className="mt-3 rounded-xl bg-success/10 px-3 py-2 text-[12px] font-semibold text-success">
        Esse cliente já está cadastrado — usando o mesmo cadastro.
      </div>
    </Frame>
  );
}

function ArtGoogle() {
  return (
    <Frame className="flex items-center justify-around py-5">
      {[
        [CalendarSync, "Google Agenda", "todas as reservas"],
        [DatabaseBackup, "Google Drive", "backup todo domingo"],
      ].map(([Icon, t, s]) => {
        const I = Icon as LucideIcon;
        return (
          <div key={t as string} className="flex flex-col items-center text-center">
            <div className="glass grid h-14 w-14 place-items-center rounded-2xl"><I className="h-6 w-6 text-gold-soft" /></div>
            <p className="mt-2 text-[12px] font-bold">{t as string}</p>
            <p className="text-[11px] text-muted-foreground">{s as string}</p>
          </div>
        );
      })}
    </Frame>
  );
}

function ArtNotifications() {
  return (
    <div className="mx-auto w-full max-w-[340px] space-y-2">
      {[
        ["Nova pré-reserva pelo site", "Maria Souza · sábado, 14/03", "agora"],
        ["Comprovante recebido", "Sinal de R$ 300,00 · Carlos M.", "5 min"],
        ["Festa amanhã", "Ana Paula · 12h às 00h", "10:00"],
      ].map(([t, s, h], i) => (
        <motion.div
          key={t}
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 + i * 0.12, ease: EASE, duration: 0.5 }}
          className="glass flex items-center gap-3 rounded-2xl p-2.5"
        >
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/15"><Mark className="h-4 w-auto" /></div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold">{t}</p>
            <p className="truncate text-[12px] text-muted-foreground">{s}</p>
          </div>
          <span className="shrink-0 text-[11px] text-muted-foreground">{h}</span>
        </motion.div>
      ))}
    </div>
  );
}

/* ─────────────────────────── Passos com ação ─────────────────────────── */

function StepItem({ n, icon: Icon, children }: { n: number; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold/15 text-[12px] font-bold text-gold-soft">{n}</span>
      <span className="min-w-0 flex-1 pt-0.5 text-[14px] leading-snug">{children}</span>
      <Icon className="mt-1 h-4 w-4 shrink-0 text-gold-soft" />
    </li>
  );
}

function IPhoneSteps() {
  return (
    <ol className="space-y-3">
      <StepItem n={1} icon={Globe}>Abra <b>{appOrigin().replace(/^https?:\/\//, "")}</b> no <b>Safari</b> do iPhone.</StepItem>
      <StepItem n={2} icon={Share}>Toque em <b>Compartilhar</b> (quadrado com a seta para cima). Se não aparecer, toque primeiro em <b>•••</b>.</StepItem>
      <StepItem n={3} icon={SquarePlus}>Role a lista e toque em <b>Adicionar à Tela de Início</b>. Deixe ligado <b>Abrir como App Web</b>.</StepItem>
      <StepItem n={4} icon={Check}>Toque em <b>Adicionar</b>. O ícone <b>Maljj</b> aparece na tela do celular.</StepItem>
      <StepItem n={5} icon={Smartphone}>Abra pelo ícone e entre com seu e-mail e senha. Na hora aparece o botão para <b>permitir as notificações</b>.</StepItem>
    </ol>
  );
}

function InstallStep() {
  const standalone = isStandalonePWA();
  const ios = isIOS();
  const android = /android/i.test(navigator.userAgent);
  const [can, setCan] = useState(canPromptInstall());
  const [installed, setInstalled] = useState(false);
  useEffect(() => onInstallAvailability(() => setCan(canPromptInstall())), []);

  if (standalone) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-success/30 bg-success/[0.07] p-4">
        <CheckCircle2 className="h-6 w-6 shrink-0 text-success" />
        <div>
          <p className="font-bold">Você já está usando o app</p>
          <p className="text-[13px] text-muted-foreground">Ele abre direto no painel, em tela cheia, pelo ícone Maljj.</p>
        </div>
      </div>
    );
  }

  if (ios) return <div className="rounded-2xl border border-gold/35 bg-gold/[0.06] p-4"><IPhoneSteps /></div>;

  return (
    <div className="space-y-3">
      {can || installed ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-border p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="font-bold">{installed ? "App instalado" : android ? "Instalar neste celular" : "Instalar neste computador"}</p>
            <p className="text-[13px] text-muted-foreground">{installed ? "Abra pelo ícone Maljj quando quiser." : "Abre o painel em janela própria, com ícone, sem procurar o site."}</p>
          </div>
          {!installed && (
            <Button onClick={async () => setInstalled(await promptInstall())}><Download /> Instalar o app</Button>
          )}
        </div>
      ) : android ? (
        <div className="rounded-2xl border border-border p-4">
          <ol className="space-y-3">
            <StepItem n={1} icon={MoreHorizontal}>No Chrome, toque em <b>⋮</b> (canto de cima).</StepItem>
            <StepItem n={2} icon={SquarePlus}>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</StepItem>
            <StepItem n={3} icon={Smartphone}>Abra pelo ícone <b>Maljj</b>.</StepItem>
          </ol>
        </div>
      ) : null}
      {!android && (
        <details className="group rounded-2xl border border-gold/35 bg-gold/[0.05] p-4" open={!can}>
          <summary className="flex cursor-pointer list-none items-center gap-2 font-bold">
            <Smartphone className="h-4 w-4 text-gold-soft" /> Como instalar no iPhone
            <ChevronRight className="ml-auto h-4 w-4 transition-transform group-open:rotate-90" />
          </summary>
          <div className="mt-3"><IPhoneSteps /></div>
        </details>
      )}
    </div>
  );
}

type PermState = "idle" | "busy" | "on" | "error";

function PermissionStep({ onEnabled }: { onEnabled?: () => void }) {
  const qc = useQueryClient();
  const ios = isIOS();
  const standalone = isStandalonePWA();
  const supported = pushSupported();
  const [state, setState] = useState<PermState>("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [perm, setPerm] = useState(typeof Notification !== "undefined" ? Notification.permission : "default");

  useEffect(() => {
    currentSubscription().then((s) => { if (s && Notification.permission === "granted") setState("on"); }).catch(() => undefined);
  }, []);

  async function allow() {
    setState("busy");
    setMsg(null);
    try {
      const err = await enablePush();
      setPerm(typeof Notification !== "undefined" ? Notification.permission : "default");
      if (err) { setState("error"); setMsg(err); return; }
      await qc.invalidateQueries({ queryKey: ["push-devices"] });
      setState("on");
      onEnabled?.();
      const r = await sendTestPush().catch(() => null);
      setMsg(r?.sent ? "Mandamos uma notificação de teste. Ela deve aparecer em instantes." : null);
    } catch {
      setState("error");
      setMsg("Não foi possível ligar agora. Tente de novo.");
    }
  }

  async function test() {
    setTesting(true);
    const r = await sendTestPush().catch(() => null);
    setTesting(false);
    setMsg(r?.sent ? "Notificação de teste enviada." : "O teste não chegou. Feche e abra o app e tente de novo.");
  }

  if (ios && !standalone) {
    return (
      <div className="rounded-2xl border border-gold/35 bg-gold/[0.06] p-4 text-[14px]">
        <p className="font-bold">No iPhone, primeiro instale o app</p>
        <p className="mt-1 text-muted-foreground">
          A Apple só deixa o site mandar notificações quando ele está na Tela de Início. Siga o passo anterior, abra pelo ícone <b className="text-foreground">Maljj</b> e
          esta tela aparece com o botão <b className="text-foreground">Permitir notificações</b>.
        </p>
      </div>
    );
  }
  if (!supported) {
    return <p className="rounded-2xl border border-border p-4 text-[14px] text-muted-foreground">Este navegador não aceita notificações. No computador use o Chrome ou o Edge; no Android, o Chrome.</p>;
  }
  if (perm === "denied") {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive/[0.05] p-4 text-[14px]">
        <p className="font-bold">As notificações estão bloqueadas neste aparelho</p>
        <p className="mt-1 text-muted-foreground">
          {ios
            ? "No iPhone: Ajustes → Notificações → Maljj → ligue Permitir Notificações. Depois volte aqui."
            : "Toque no cadeado ao lado do endereço do site → Notificações → Permitir. Depois recarregue a página."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {state === "on" ? (
        <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-3 rounded-2xl border border-success/30 bg-success/[0.07] p-4">
          <CheckCircle2 className="h-7 w-7 shrink-0 text-success" />
          <div className="min-w-0 flex-1">
            <p className="font-bold">Notificações ligadas neste aparelho</p>
            <p className="text-[13px] text-muted-foreground">Os avisos chegam aqui mesmo com o app fechado.</p>
          </div>
        </motion.div>
      ) : (
        <Button size="lg" className="h-14 w-full text-[16px]" onClick={allow} disabled={state === "busy"}>
          {state === "busy" ? <Loader2 className="animate-spin" /> : <BellRing />} Permitir notificações
        </Button>
      )}
      {state === "on" && (
        <Button variant="outline" className="w-full" onClick={test} disabled={testing}>
          {testing ? <Loader2 className="animate-spin" /> : <Send />} Enviar notificação de teste
        </Button>
      )}
      {state !== "on" && <p className="text-center text-[12px] text-muted-foreground">O aparelho vai perguntar se pode mostrar notificações: toque em <b>Permitir</b>.</p>}
      {msg && <p role="status" className={cn("rounded-xl px-3 py-2 text-[13px] font-medium", state === "error" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success")}>{msg}</p>}
    </div>
  );
}

/* ─────────────────────── Conectar Google ─────────────────────── */

const GOOGLE_MOTIVO: Record<string, string> = {
  negado: "Você não autorizou no Google. Tente de novo e toque em Permitir.",
  expirou: "O link expirou. Toque no botão de novo.",
  permissao: "Marque a permissão do Google Agenda na tela do Google.",
  token: "O Google não liberou o acesso. Tente de novo.",
  agenda: "Não foi possível criar a agenda no Google. Tente de novo.",
  falha: "Algo deu errado na conexão. Tente de novo.",
};

/** Botão que leva ao login do Google e, na volta, mostra "Conectado". Serve para a Agenda e para o Drive. */
function GoogleConnectStep({ kind }: { kind: "google" | "drive" }) {
  const { data: g, isLoading } = useGoogleStatus(true);
  const [busy, setBusy] = useState(false);

  const linked = g?.status === "conectado";
  const ok = kind === "google" ? linked : linked && !!g?.drive;
  const broken = g?.status === "erro";

  async function connect() {
    setBusy(true);
    rememberTourReturn(kind);
    const { data, error } = await supabase.functions.invoke("google-oauth-start", { body: { return_to: window.location.origin, to: "tour" } });
    const url = (data as { url?: string } | null)?.url;
    if (error || !url) {
      setBusy(false);
      let msg = (data as { error?: string } | null)?.error;
      if (!msg && error && "context" in error) { try { msg = (await (error as { context: Response }).context.json()).error; } catch { /* sem detalhe */ } }
      toast.error(msg || "Não foi possível abrir o login do Google.");
      return;
    }
    window.location.href = url;
  }

  if (isLoading || !g) return <div className="skeleton h-24 rounded-2xl" />;

  if (ok) {
    return (
      <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="space-y-3">
        <div className="flex items-center gap-3 rounded-2xl border border-success/30 bg-success/[0.07] p-4">
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 18, delay: 0.1 }}>
            <CheckCircle2 className="h-8 w-8 shrink-0 text-success" />
          </motion.span>
          <div className="min-w-0 flex-1">
            <p className="font-bold">{kind === "google" ? "Google Agenda conectado" : "Backup no Drive conectado"}</p>
            <p className="truncate text-[13px] text-muted-foreground">{g.email ?? "Conta Google"}</p>
          </div>
        </div>
        <p className="text-[13px] text-muted-foreground">
          {kind === "google"
            ? "As reservas já estão indo para a agenda “Espaço Maljj — Reservas”."
            : "Todo domingo uma cópia de tudo vai para a pasta “Espaço Maljj — Backups”."}
        </p>
        {kind === "google" && (
          <Button asChild variant="outline" className="w-full"><a href="https://calendar.google.com" target="_blank" rel="noreferrer"><ExternalLink /> Abrir o Google Agenda</a></Button>
        )}
      </motion.div>
    );
  }

  const needsDriveOnly = kind === "drive" && linked && !g.drive;
  return (
    <div className="space-y-3">
      {broken && (
        <p className="rounded-xl bg-destructive/10 px-3 py-2 text-[13px] font-medium text-destructive">A conexão com o Google caiu. Entre de novo para religar.</p>
      )}
      <Button size="lg" className="h-14 w-full text-[16px]" onClick={connect} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : broken ? <RefreshCw /> : kind === "google" ? <CalendarSync /> : <HardDrive />}
        {broken ? "Reconectar com o Google" : needsDriveOnly ? "Liberar o Drive no Google" : "Entrar com o Google"}
      </Button>
      <ul className="space-y-1.5 text-[12.5px] text-muted-foreground">
        <li>• Use a conta Google da dona do espaço.</li>
        <li>• Na tela do Google, deixe marcadas as permissões {kind === "google" ? "da Agenda e do Drive" : "do Drive"}.</li>
        <li>• Se aparecer “app não verificado”, toque em Avançado → Continuar.</li>
      </ul>
    </div>
  );
}

/* ─────────────────────────── Roteiro ─────────────────────────── */

type Step = {
  id: string;
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  text: string;
  points?: string[];
  art?: React.ReactNode;
  body?: React.ReactNode;
};

function useSteps(mode: "full" | "device", name: string): Step[] {
  return useMemo(() => {
    const ios = isIOS();
    const standalone = isStandalonePWA();
    if (mode === "device") {
      return [
        {
          id: "instalado", icon: PartyPopper, eyebrow: "App instalado",
          title: name ? `Pronto, ${name}! O app está no seu celular` : "Pronto! O app está no seu celular",
          text: "Agora ele abre direto no painel pelo ícone Maljj. Falta só um passo: deixar o celular avisar você sobre reservas, comprovantes e festas.",
          art: <ArtNotifications />,
        },
        {
          id: "permitir", icon: BellRing, eyebrow: "Notificações",
          title: "Permita as notificações",
          text: "Toque no botão e confirme no aviso do celular. Você pode desligar quando quiser em Configurações → Notificações.",
          body: <PermissionStep />,
        },
        {
          id: "pronto", icon: Check, eyebrow: "Tudo certo",
          title: "Está tudo pronto",
          text: "Os avisos chegam na hora (nova reserva, contrato assinado, comprovante) e os lembretes às 10h (festa amanhã, restante vencendo).",
        },
      ];
    }
    return [
      {
        id: "inicio", icon: PartyPopper, eyebrow: "Boas-vindas",
        title: name ? `Olá, ${name}! Este é o painel do Espaço Maljj` : "Este é o painel do Espaço Maljj",
        text: "Reservas, contratos, pagamentos, agenda e financeiro num lugar só, no computador e no celular. Em 2 minutos você conhece tudo.",
        art: <ArtWelcome />,
      },
      {
        id: "dashboard", icon: LayoutDashboard, eyebrow: "Início",
        title: "O resumo do espaço",
        text: "A primeira tela mostra o que precisa da sua atenção.",
        points: ["Próximas festas e pré-reservas esperando o sinal", "Quanto falta receber e quem está com o restante vencendo", "Datas livres do mês e datas em conflito para decidir"],
        art: <ArtDashboard />,
      },
      {
        id: "agenda", icon: CalendarDays, eyebrow: "Agenda",
        title: "Todas as datas num calendário",
        text: "Cada cor mostra a situação do dia. Toque num dia para abrir a reserva ou criar uma nova.",
        points: ["Bloqueie datas com motivo (manutenção, uso próprio): elas somem do site", "Feriados contam como fim de semana no valor", "Natal e Ano Novo são pacotes de 2 dias"],
        art: <ArtAgenda />,
      },
      {
        id: "site", icon: Globe, eyebrow: "Reserva pelo site",
        title: "O cliente reserva sozinho",
        text: "No site, o cliente vê só as datas livres, o valor certo do dia e faz a reserva em poucos minutos.",
        points: ["A data fica segura por 24h esperando o sinal", "O contrato é gerado na hora com os dados do cliente", "Quem já é cliente não vira um cadastro novo"],
        art: <ArtSite />,
      },
      {
        id: "contratos", icon: FileSignature, eyebrow: "Contratos",
        title: "Contrato assinado no celular",
        text: "Mande o link pelo WhatsApp: o cliente lê, assina com o dedo e já paga o sinal na mesma página.",
        points: ["Aguardando assinatura → Assinado → Confirmado (com sinal pago)", "Barra mostra quanto já foi pago de cada festa", "Editar, cancelar ou excluir de vez (digitando EXCLUIR)"],
        art: <ArtContracts />,
      },
      {
        id: "pagamentos", icon: CircleDollarSign, eyebrow: "Pagamentos",
        title: "Pix conferido pela IA",
        text: "O cliente envia o comprovante pelo link do contrato e a IA confere para você.",
        points: ["Confere quem recebeu, o valor e a data do Pix", "Você só toca em Confirmar", "Pagamento em dinheiro: registre na ficha da reserva", "O restante vence 7 dias antes da festa"],
        art: <ArtPayments />,
      },
      {
        id: "financeiro", icon: Wallet, eyebrow: "Financeiro e relatórios",
        title: "Entradas, despesas e saldo do mês",
        text: "Tire foto de uma nota, cupom ou extrato: a IA separa o que é entrada e o que é despesa para você conferir.",
        points: ["Aba A receber com cobrança pronta no WhatsApp", "Comparação com o mesmo mês do ano passado", "Relatórios em PDF e planilha para o contador"],
        art: <ArtFinance />,
      },
      {
        id: "clientes", icon: Users, eyebrow: "Clientes",
        title: "O histórico de cada cliente",
        text: "Todas as festas, pagamentos e contratos de cada pessoa.",
        points: ["Telefone, CPF ou e-mail iguais avisam que o cliente já existe", "Botão direto para o WhatsApp do cliente"],
        art: <ArtClients />,
      },
      {
        id: "google", icon: CalendarSync, eyebrow: "Google Agenda",
        title: "Conecte o Google Agenda",
        text: "Cada reserva aparece sozinha no Google Agenda, com a cor da etapa e lembrete um dia antes.",
        art: <ArtGoogle />,
        body: <GoogleConnectStep kind="google" />,
      },
      {
        id: "drive", icon: HardDrive, eyebrow: "Backup",
        title: "Ligue o backup no Google Drive",
        text: "Todo domingo o sistema guarda uma cópia completa (clientes, reservas, contratos e financeiro) no seu Drive.",
        points: ["Backup na hora: Configurações → Backup"],
        body: <GoogleConnectStep kind="drive" />,
      },
      {
        id: "avisos", icon: BellRing, eyebrow: "Avisos",
        title: "Você fica sabendo de tudo",
        text: "O sino no topo guarda os avisos. Com as notificações ligadas, eles chegam no celular mesmo com o app fechado.",
        points: ["Na hora: nova reserva, contrato assinado, comprovante, pagamento", "Às 10h: festa amanhã e restante vencendo"],
        art: <ArtNotifications />,
      },
      {
        id: "instalar", icon: Smartphone, eyebrow: "App no celular",
        title: standalone ? "App instalado" : ios ? "Coloque o app na Tela de Início" : "Tenha o app no celular",
        text: standalone
          ? "Perfeito: você já abriu pelo ícone."
          : ios
            ? "Assim o painel abre em tela cheia pelo ícone e pode mandar notificações."
            : "O painel pode virar um app com ícone, sem precisar procurar o site.",
        body: <InstallStep />,
      },
      {
        id: "permitir", icon: ShieldCheck, eyebrow: "Notificações",
        title: "Permita as notificações",
        text: ios && !standalone ? "Esse passo é feito dentro do app instalado." : "Toque no botão e confirme no aviso do aparelho.",
        body: <PermissionStep />,
      },
      {
        id: "pronto", icon: Check, eyebrow: "Tudo pronto",
        title: "Pode começar!",
        text: "Para ver esta apresentação de novo: Configurações → Conta → Ver apresentação. Testar as notificações: Configurações → Notificações.",
      },
    ];
  }, [mode, name]);
}

/* ─────────────────────────── Janela ─────────────────────────── */

function Wizard({ mode, start, onClose }: { mode: "full" | "device"; start?: TourStart; onClose: (finished: boolean) => void }) {
  const { profile } = useAuth();
  const steps = useSteps(mode, firstName(profile) || "");
  const startIdx = Math.max(0, start ? steps.findIndex((s) => s.id === start) : 0);
  const [i, setI] = useState(startIdx);
  const [dir, setDir] = useState(1);
  const step = steps[i];
  const last = i === steps.length - 1;

  const go = useCallback((n: number) => {
    setDir(n > i ? 1 : -1);
    setI(Math.min(steps.length - 1, Math.max(0, n)));
  }, [i, steps.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(i + 1);
      else if (e.key === "ArrowLeft") go(i - 1);
      else if (e.key === "Escape") onClose(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, i, onClose]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  const Icon = step.icon;
  const isMarkIcon = step.id === "inicio";

  return createPortal(
    <motion.div
      className="fixed inset-0 z-[70] flex items-stretch justify-center bg-[hsl(var(--overlay)/0.4)] backdrop-blur-[8px] dark:bg-black/60 sm:items-center sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        initial={{ y: 30, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 20, opacity: 0 }}
        transition={{ duration: 0.45, ease: EASE }}
        className="glass-strong relative flex w-full max-w-[560px] flex-col overflow-hidden bg-background/95 sm:h-[min(720px,calc(100dvh-48px))] sm:rounded-[32px]"
      >
        {/* topo: progresso + pular */}
        <div className="flex items-center gap-3 px-5 pb-2 pt-[calc(var(--safe-top)+16px)] sm:pt-5">
          <div className="flex min-w-0 flex-1 gap-1">
            {steps.map((s, k) => (
              <button
                key={s.id}
                onClick={() => go(k)}
                aria-label={`Ir para ${s.eyebrow}`}
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-tint/[0.1]"
              >
                <motion.span
                  className="block h-full rounded-full bg-gold"
                  initial={false}
                  animate={{ width: k <= i ? "100%" : "0%" }}
                  transition={{ duration: 0.4, ease: EASE }}
                />
              </button>
            ))}
          </div>
          {!last && (
            <button onClick={() => onClose(false)} className="flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-muted-foreground hover:bg-tint/[0.06] hover:text-foreground">
              {mode === "device" ? "Agora não" : "Pular"} <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* conteúdo */}
        <div className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 pb-4 pt-2 sm:px-7">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div
              key={step.id}
              custom={dir}
              initial={{ opacity: 0, x: dir * 36 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -36 }}
              transition={{ duration: 0.35, ease: EASE }}
            >
              {step.art && <div className="mb-6 mt-2">{step.art}</div>}
              <div className="mb-2 flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-gold/[0.12] text-gold-soft">
                  {isMarkIcon ? <Mark className="h-3.5 w-auto" /> : <Icon className="h-4 w-4" />}
                </span>
                <span className="text-[12px] font-bold uppercase tracking-[0.12em] text-gold-soft">{step.eyebrow}</span>
                <span className="ml-auto text-[12px] font-semibold text-muted-foreground">{i + 1} de {steps.length}</span>
              </div>
              <h2 id="tour-title" className="font-display text-[26px] leading-tight sm:text-[30px]">{step.title}</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{step.text}</p>
              {step.points && (
                <ul className="mt-4 space-y-2">
                  {step.points.map((p) => (
                    <li key={p} className="flex items-start gap-2.5 text-[14px] leading-snug">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-gold-soft" /> {p}
                    </li>
                  ))}
                </ul>
              )}
              {step.body && <div className="mt-5">{step.body}</div>}
              {last && (
                <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.1, ease: EASE, duration: 0.6 }} className="mt-8 flex justify-center">
                  <div className="glass-gold grid h-20 w-20 place-items-center rounded-full"><Check className="h-9 w-9 text-ink" strokeWidth={2.4} /></div>
                </motion.div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* rodapé */}
        <div className="flex items-center gap-2 border-t border-border/60 px-5 pb-[calc(var(--safe-bottom)+16px)] pt-3 sm:pb-5">
          {i > 0 && !last ? (
            <Button variant="ghost" onClick={() => go(i - 1)}><ArrowLeft /> Voltar</Button>
          ) : <span />}
          <div className="flex-1" />
          {last ? (
            <Button size="lg" className="min-w-[180px]" onClick={() => onClose(true)}>
              {mode === "device" ? "Abrir o painel" : "Começar a usar"} <ArrowRight />
            </Button>
          ) : (
            <Button size="lg" className="min-w-[140px]" onClick={() => go(i + 1)}>
              {i === 0 ? "Vamos lá" : "Próximo"} <ArrowRight />
            </Button>
          )}
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

/**
 * Fica no painel e decide quando mostrar:
 *  - apresentação completa: no primeiro acesso de cada pessoa (profiles.tour_done_at vazio) ou pelo Configurações;
 *  - "app instalado → permitir notificações": ao abrir pelo ícone num aparelho que ainda não liberou os avisos.
 */
export function OnboardingHost() {
  const { profile, refreshProfile } = useAuth();
  const [open, setOpen] = useState<{ mode: "full" | "device"; start?: TourStart; manual: boolean } | null>(null);

  // Primeiro acesso.
  useEffect(() => {
    if (!profile || profile.must_change_password || open) return;
    if (!profile.tour_done_at) { setOpen({ mode: "full", manual: false }); return; }
    // App aberto pelo ícone, sem notificações ligadas neste aparelho.
    if (!isStandalonePWA() || !pushSupported() || pushPromptDismissed()) return;
    if (Notification.permission === "denied") return;
    let alive = true;
    currentSubscription()
      .then((s) => { if (alive && !s) setOpen({ mode: "device", manual: false }); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [profile?.id, profile?.tour_done_at, profile?.must_change_password]); // eslint-disable-line react-hooks/exhaustive-deps

  // Volta do login do Google feito pela apresentação.
  const qc = useQueryClient();
  useEffect(() => {
    const url = new URL(window.location.href);
    const res = url.searchParams.get("google");
    if (!res) return;
    const step = takeTourReturn();
    if (!step) return; // veio das Configurações: lá mesmo trata
    url.searchParams.delete("google"); url.searchParams.delete("motivo");
    const motivo = new URLSearchParams(window.location.search).get("motivo") ?? "falha";
    window.history.replaceState(null, "", url.pathname + (url.search ? url.search : "") + url.hash);
    qc.invalidateQueries({ queryKey: ["google-status"] });
    if (res === "ok") toast.success("Google conectado!");
    else toast.error(GOOGLE_MOTIVO[motivo] ?? GOOGLE_MOTIVO.falha);
    setOpen({ mode: "full", start: step, manual: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Pedido pelo Configurações.
  useEffect(() => {
    const onOpen = (e: Event) => setOpen({ mode: "full", start: (e as CustomEvent<TourStart>).detail, manual: true });
    window.addEventListener(TOUR_EVENT, onOpen);
    return () => window.removeEventListener(TOUR_EVENT, onOpen);
  }, []);

  async function close(_finished: boolean) {
    const cur = open;
    setOpen(null);
    if (!cur) return;
    if (cur.mode === "device") {
      // Não pergunta de novo neste aparelho (dá para ligar depois em Configurações → Notificações).
      dismissPushPrompt();
      return;
    }
    if (!profile?.tour_done_at) {
      await supabase.rpc("finish_tour").then(() => refreshProfile(), () => undefined);
    }
  }

  return (
    <AnimatePresence>
      {open && <Wizard key={`${open.mode}-${open.start ?? ""}`} mode={open.mode} start={open.start} onClose={close} />}
    </AnimatePresence>
  );
}
