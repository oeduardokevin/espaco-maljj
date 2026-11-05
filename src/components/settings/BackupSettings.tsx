import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, DatabaseBackup, Download, ExternalLink, HardDrive, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useBackups, useGoogleStatus, type BackupRun } from "@/data/queries";
import { cn } from "@/lib/utils";
import { SettingsSection } from "./SettingsSection";

const FILE_LABEL: Record<string, string> = {
  "todas-as-reservas.pdf": "Reservas (PDF)",
  "todas-as-reservas.csv": "Reservas (planilha)",
  "clientes.csv": "Clientes",
  "pagamentos.csv": "Pagamentos",
  "despesas-e-entradas.csv": "Despesas e entradas",
  "dados-completos.json": "Dados completos",
};

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

async function download(b: BackupRun, name: string) {
  const { data, error } = await supabase.storage.from("backups").createSignedUrl(`${b.storage_prefix}/${name}`, 120, { download: name });
  if (error || !data) return toast.error("Não foi possível baixar esse arquivo.");
  window.location.href = data.signedUrl;
}

/** Backup automático (toda semana) no Google Drive e no armazenamento do sistema, com botão "Gerar agora". */
export function BackupSettings() {
  const qc = useQueryClient();
  const { data: g } = useGoogleStatus(false);
  const { data: runs, isLoading } = useBackups();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const drive = g?.status === "conectado" && g.drive;
  const running = runs?.some((r) => r.status === "rodando");

  async function runNow() {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("backup", { body: {} });
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["backups"] });
    let msg = (data as { error?: string } | null)?.error;
    if (error && !msg && "context" in error) { try { msg = (await (error as { context: Response }).context.json()).error; } catch { /* sem detalhe */ } }
    if (error || msg) return toast.error(msg || "O backup falhou.");
    const d = data as { drive: boolean; drive_error: string | null };
    if (d.drive) toast.success("Backup pronto e guardado no Google Drive.");
    else toast.warning(`Backup guardado no sistema, mas não no Drive: ${d.drive_error ?? "Drive não liberado."}`);
  }

  return (
    <SettingsSection
      icon={DatabaseBackup}
      title="Backup"
      description="Toda semana (domingo de madrugada) o sistema guarda uma cópia de tudo: reservas em PDF e planilha, clientes, pagamentos, despesas e os dados completos."
    >
      <div className={cn("mb-4 flex items-start gap-3 rounded-2xl border p-4", drive ? "border-success/30 bg-success/[0.06]" : "border-warning/35 bg-warning/[0.07]")}>
        <HardDrive className={cn("mt-0.5 h-5 w-5 shrink-0", drive ? "text-success" : "text-warning")} />
        <div className="min-w-0 flex-1 text-[13.5px]">
          {drive ? (
            <>
              <p className="font-semibold">Google Drive ligado</p>
              <p className="text-muted-foreground">Os backups vão para a pasta “Espaço Maljj — Backups” no Drive de {g?.email}, além do armazenamento do sistema.</p>
            </>
          ) : (
            <>
              <p className="font-semibold">Google Drive ainda não liberado</p>
              <p className="text-muted-foreground">
                {g?.status === "conectado"
                  ? "A conexão com o Google foi feita antes do backup existir. Reconecte uma vez (e marque a permissão do Drive) para os backups irem também para o Drive."
                  : "Conecte o Google (marcando a permissão do Drive) para os backups irem também para o Drive."}
                {" "}Enquanto isso, eles ficam guardados no sistema.
              </p>
              <Button asChild size="sm" variant="outline" className="mt-2.5"><Link to="/admin/configuracoes?aba=google"><RefreshCw /> {g?.status === "conectado" ? "Reconectar o Google" : "Conectar o Google"}</Link></Button>
            </>
          )}
        </div>
      </div>

      <Button onClick={runNow} disabled={busy || running} className="mb-5 w-full sm:w-auto">
        {busy || running ? <Loader2 className="animate-spin" /> : <DatabaseBackup />} {busy || running ? "Gerando backup…" : "Gerar backup agora"}
      </Button>

      <p className="label mb-2">Últimos backups</p>
      {isLoading && <div className="skeleton h-16 rounded-2xl" />}
      {!isLoading && !runs?.length && <p className="text-[13.5px] text-muted-foreground">Nenhum backup ainda.</p>}
      <div className="space-y-2">
        {runs?.map((b) => (
          <div key={b.id} className="rounded-2xl border border-border">
            <button onClick={() => setOpen(open === b.id ? null : b.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left" disabled={b.status === "rodando" || !b.files.length}>
              {b.status === "rodando" ? <Loader2 className="h-5 w-5 shrink-0 animate-spin text-gold-soft" />
                : b.status === "ok" ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
                  : <AlertTriangle className={cn("h-5 w-5 shrink-0", b.status === "erro" ? "text-destructive" : "text-warning")} />}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold capitalize">{when(b.created_at)}</span>
                <span className="block truncate text-[12.5px] text-muted-foreground">
                  {b.trigger === "auto" ? "Automático" : "Gerado agora"} ·{" "}
                  {b.status === "rodando" ? "gerando…" : b.status === "ok" ? "no Drive e no sistema" : b.status === "parcial" ? "só no sistema" : b.error ?? "falhou"}
                  {b.counts ? ` · ${b.counts.reservations ?? 0} reservas, ${b.counts.clients ?? 0} clientes` : ""}
                </span>
              </span>
              {b.drive_folder_url && (
                <a href={b.drive_folder_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Abrir no Drive">
                  <ExternalLink className="h-4 w-4 text-gold-soft" />
                </a>
              )}
            </button>
            <AnimatePresence initial={false}>
              {open === b.id && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="flex flex-wrap gap-2 border-t border-border px-4 py-3">
                    {b.files.map((f) => (
                      <button key={f.name} onClick={() => download(b, f.name)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold hover:border-gold/50">
                        <Download className="h-3.5 w-3.5 text-gold-soft" /> {FILE_LABEL[f.name] ?? f.name}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </SettingsSection>
  );
}
