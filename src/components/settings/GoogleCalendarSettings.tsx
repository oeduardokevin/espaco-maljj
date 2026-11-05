import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CalendarCheck2, CalendarSync, ExternalLink, HardDrive, Loader2, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useGoogleStatus } from "@/data/queries";
import { dbError } from "@/data/actions";
import { SettingsSection } from "./SettingsSection";

const MOTIVO: Record<string, string> = {
  negado: "Você não autorizou o acesso no Google.",
  expirou: "O link de conexão expirou. Tente de novo.",
  permissao: "Marque a permissão do Google Agenda na tela do Google.",
  token: "O Google não liberou o acesso. Tente de novo.",
  agenda: "Não foi possível criar a agenda no Google.",
  falha: "Algo deu errado na conexão. Tente de novo.",
};

function ago(iso: string | null) {
  if (!iso) return "ainda não";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "agora há pouco";
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** Conectar o Google Agenda: reservas e bloqueios vão sozinhos para a agenda "Espaço Maljj — Reservas". */
export function GoogleCalendarSettings() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { data: g, isLoading } = useGoogleStatus(true);
  const [busy, setBusy] = useState<"conectar" | "sync" | "sair" | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);

  // Volta do Google
  useEffect(() => {
    const r = params.get("google");
    if (!r) return;
    if (r === "ok") toast.success("Google Agenda conectado! Enviando as reservas…");
    else toast.error(MOTIVO[params.get("motivo") ?? "falha"] ?? MOTIVO.falha);
    setParams({ aba: "google" }, { replace: true });
    qc.invalidateQueries({ queryKey: ["google-status"] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect() {
    setBusy("conectar");
    const { data, error } = await supabase.functions.invoke("google-oauth-start", { body: { return_to: window.location.origin } });
    const url = (data as { url?: string } | null)?.url;
    if (error || !url) {
      setBusy(null);
      let msg = (data as { error?: string } | null)?.error;
      if (!msg && error && "context" in error) { try { msg = (await (error as { context: Response }).context.json()).error; } catch { /* sem detalhe */ } }
      return toast.error(msg || "Não foi possível abrir o login do Google.");
    }
    window.location.href = url;
  }

  async function resync() {
    setBusy("sync");
    const { data, error } = await supabase.rpc("google_resync");
    setBusy(null);
    if (error) return toast.error(dbError(error));
    toast.success(`${data} itens enviados para a fila do Google Agenda.`);
    qc.invalidateQueries({ queryKey: ["google-status"] });
  }

  async function disconnect() {
    if (!confirmOut) { setConfirmOut(true); setTimeout(() => setConfirmOut(false), 4000); return; }
    setBusy("sair");
    const { error } = await supabase.rpc("google_disconnect");
    setBusy(null);
    if (error) return toast.error(dbError(error));
    toast.success("Google Agenda desconectado.");
    qc.invalidateQueries({ queryKey: ["google-status"] });
  }

  if (isLoading || !g) return <div className="skeleton h-64 rounded-[26px]" />;

  const connected = g.status === "conectado";
  const broken = g.status === "erro";

  return (
    <SettingsSection
      icon={CalendarSync}
      title="Google Agenda"
      description="Cada reserva, mudança de pagamento, cancelamento e bloqueio aparece sozinho numa agenda “Espaço Maljj — Reservas” no Google. A mesma conexão guarda o backup no Google Drive."
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {connected || broken ? (
          <motion.div key="on" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
            <div className={broken ? "rounded-2xl border border-destructive/30 bg-destructive/[0.06] p-4" : "rounded-2xl border border-success/30 bg-success/[0.06] p-4"}>
              <div className="flex items-start gap-3">
                <div className={broken ? "grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-destructive/12 text-destructive" : "grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-success/12 text-success"}>
                  {broken ? <AlertTriangle className="h-5 w-5" /> : <CalendarCheck2 className="h-5 w-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{broken ? "Conexão com o Google caiu" : "Conectado"}</p>
                  <p className="truncate text-[13.5px] text-muted-foreground">{g.email ?? "Conta Google"}</p>
                  {broken && g.last_error && <p className="mt-1.5 text-[13px] text-destructive">{g.last_error}</p>}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[12.5px]">
                <div className="rounded-xl bg-background/60 px-3 py-2">
                  <p className="text-muted-foreground">Última atualização</p>
                  <p className="font-semibold">{ago(g.last_sync_at)}</p>
                </div>
                <div className="rounded-xl bg-background/60 px-3 py-2">
                  <p className="text-muted-foreground">Na fila</p>
                  <p className="flex items-center gap-1.5 font-semibold">
                    {g.pending > 0 && <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-soft" />}
                    {g.pending > 0 ? `${g.pending} enviando…` : "tudo em dia"}
                  </p>
                </div>
              </div>
              {connected && (
                <p className={g.drive ? "mt-2 text-[12.5px] text-muted-foreground" : "mt-2 text-[12.5px] font-semibold text-warning"}>
                  {g.drive ? "Backup semanal no Google Drive: liberado." : "Backup no Google Drive ainda não liberado: toque em “Liberar backup no Drive”."}
                </p>
              )}
              {g.failed > 0 && <p className="mt-2 text-[12.5px] text-warning">{g.failed} item(ns) não foram para o Google nos últimos 2 dias. Use “Sincronizar tudo de novo”.</p>}
            </div>

            <div className="flex flex-wrap gap-2">
              {broken ? (
                <Button onClick={connect} disabled={!!busy}>{busy === "conectar" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Reconectar</Button>
              ) : !g.drive ? (
                <Button onClick={connect} disabled={!!busy}>{busy === "conectar" ? <Loader2 className="animate-spin" /> : <HardDrive />} Liberar backup no Drive</Button>
              ) : (
                <Button variant="outline" onClick={resync} disabled={!!busy}>{busy === "sync" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Sincronizar tudo de novo</Button>
              )}
              <Button asChild variant="outline"><a href="https://calendar.google.com" target="_blank" rel="noreferrer"><ExternalLink /> Abrir Google Agenda</a></Button>
              <Button variant="ghost" onClick={disconnect} disabled={!!busy} className="text-muted-foreground hover:text-destructive sm:ml-auto">
                {busy === "sair" ? <Loader2 className="animate-spin" /> : <Unplug />} {confirmOut ? "Toque de novo para desconectar" : "Desconectar"}
              </Button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="off" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <ul className="mb-4 space-y-2 text-[13.5px] text-muted-foreground">
              <li>• Entre com a conta Google onde a dona quer ver as reservas.</li>
              <li>• O sistema cria uma agenda separada, “Espaço Maljj — Reservas”, sem misturar com os compromissos pessoais.</li>
              <li>• Cores por situação: pré-reserva, pagamento pendente, sinal pago, pago e bloqueios. Lembrete 1 dia antes de cada evento.</li>
              <li>• A mesma conexão guarda o backup semanal numa pasta “Espaço Maljj — Backups” no Google Drive (o sistema só vê os arquivos que ele mesmo cria).</li>
              <li>• Se a conexão cair, aparece um aviso no painel para reconectar.</li>
            </ul>
            <Button onClick={connect} disabled={!!busy} size="lg" className="w-full sm:w-auto">
              {busy === "conectar" ? <Loader2 className="animate-spin" /> : <CalendarSync />} Conectar Google Agenda
            </Button>
            <p className="mt-3 text-[12px] text-muted-foreground">
              Enquanto o site não está no ar, o Google mostra o aviso de “app não verificado” e a conexão precisa ser renovada a cada 7 dias. No lançamento isso é resolvido.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </SettingsSection>
  );
}
