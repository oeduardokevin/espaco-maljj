import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BellOff, BellRing, FlaskConical, Laptop, Loader2, MonitorSmartphone, Send, Share, Smartphone, SquarePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { usePushDevices } from "@/data/queries";
import { currentSubscription, disablePush, enablePush, isIOS, isStandalone, pushSupported, sendTestPush, testHere } from "@/lib/push";
import { openTour } from "@/components/onboarding/tour";
import { cn } from "@/lib/utils";
import { SettingsSection } from "./SettingsSection";

const EVENTS = [
  ["Nova pré-reserva pelo site", "na hora"],
  ["Contrato criado e contrato assinado", "na hora"],
  ["Comprovante recebido", "na hora"],
  ["Sinal ou pagamento confirmado", "na hora"],
  ["Cliente vai pagar o sinal em dinheiro", "na hora"],
  ["Pré-reserva expirada sem sinal", "na hora"],
  ["Google Agenda desconectado ou reconectado", "na hora"],
  ["Festa amanhã", "às 10h"],
  ["Restante vence amanhã / venceu ontem", "às 10h"],
];

/** Ligar as notificações neste aparelho, testar e ver os aparelhos cadastrados. */
export function NotificationSettings() {
  const qc = useQueryClient();
  const { data: devices } = usePushDevices();
  const [here, setHere] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState<"on" | "off" | "test" | "here" | null>(null);
  const [last, setLast] = useState<{ ok: boolean; text: string } | null>(null);
  const perm = typeof Notification !== "undefined" ? Notification.permission : "default";
  const iosNeedsInstall = isIOS() && !isStandalone();

  useEffect(() => { currentSubscription().then((s) => setHere(s?.endpoint ?? null)).catch(() => setHere(null)); }, []);
  const active = !!here && (devices ?? []).some((d) => d.endpoint === here);

  async function on() {
    setBusy("on");
    try {
      const err = await enablePush();
      if (err) return toast.error(err);
      const s = await currentSubscription();
      setHere(s?.endpoint ?? null);
      await qc.invalidateQueries({ queryKey: ["push-devices"] });
      const r = await sendTestPush().catch(() => null);
      toast.success(r?.sent ? "Notificações ligadas. Mandamos um aviso de teste." : "Notificações ligadas neste aparelho.");
    } catch {
      toast.error("Não foi possível ligar as notificações neste aparelho.");
    } finally {
      setBusy(null);
    }
  }

  async function off() {
    setBusy("off");
    await disablePush().catch(() => undefined);
    setHere(null);
    await qc.invalidateQueries({ queryKey: ["push-devices"] });
    setBusy(null);
    toast.success("Notificações desligadas neste aparelho.");
  }

  async function test() {
    setBusy("test");
    setLast(null);
    try {
      const r = await sendTestPush();
      const text = !r.devices
        ? "Nenhum aparelho seu está cadastrado. Ligue as notificações em pelo menos um aparelho."
        : !r.sent
          ? "O aviso não chegou a nenhum aparelho. Desligue e ligue de novo as notificações no aparelho."
          : `Enviado para ${r.sent} de ${r.devices} ${r.devices === 1 ? "aparelho" : "aparelhos"}. Confira se a notificação apareceu.`;
      setLast({ ok: !!r.sent, text });
      if (r.sent) toast.success("Notificação de teste enviada."); else toast.error(text);
      qc.invalidateQueries({ queryKey: ["push-devices"] });
    } catch {
      setLast({ ok: false, text: "Não foi possível enviar o teste. Verifique a internet e tente de novo." });
      toast.error("Não foi possível enviar o teste.");
    } finally {
      setBusy(null);
    }
  }

  async function testLocal() {
    setBusy("here");
    setLast(null);
    try {
      const err = await testHere();
      setLast(err ? { ok: false, text: err } : { ok: true, text: "Aviso mostrado neste aparelho. Se ele não apareceu, confira se o modo Não Perturbe/Foco está ligado." });
    } catch {
      setLast({ ok: false, text: "Este aparelho não conseguiu mostrar o aviso." });
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string) {
    await supabase.from("push_subscriptions").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["push-devices"] });
  }

  return (
    <div className="space-y-4">
      <SettingsSection icon={BellRing} title="Notificações" description="Os avisos aparecem no sino do painel e, nos aparelhos ligados aqui, como notificação no celular ou no computador — mesmo com o painel fechado.">
        {iosNeedsInstall ? (
          <div className="rounded-2xl border border-gold/35 bg-gold/[0.07] p-4 text-[14px]">
            <p className="mb-2 font-bold">No iPhone, instale o painel primeiro</p>
            <ol className="space-y-1.5 text-muted-foreground">
              <li className="flex items-center gap-2"><Share className="h-4 w-4 shrink-0 text-gold-soft" /> 1. No Safari, toque em <b className="text-foreground">Compartilhar</b>.</li>
              <li className="flex items-center gap-2"><SquarePlus className="h-4 w-4 shrink-0 text-gold-soft" /> 2. Toque em <b className="text-foreground">Adicionar à Tela de Início</b>.</li>
              <li className="flex items-center gap-2"><Smartphone className="h-4 w-4 shrink-0 text-gold-soft" /> 3. Abra o painel pelo ícone Maljj: o passo a passo para permitir as notificações aparece sozinho.</li>
            </ol>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => openTour("instalar")}><MonitorSmartphone /> Ver o passo a passo completo</Button>
          </div>
        ) : !pushSupported() ? (
          <p className="text-[14px] text-muted-foreground">Este navegador não aceita notificações. No computador, use o Chrome ou o Edge; no celular, o Chrome (Android) ou o app instalado (iPhone).</p>
        ) : (
          <div className={cn("flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center", active ? "border-success/30 bg-success/[0.06]" : "border-border")}>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{active ? "Ligadas neste aparelho" : perm === "denied" ? "Bloqueadas neste navegador" : "Desligadas neste aparelho"}</p>
              <p className="text-[13px] text-muted-foreground">
                {active ? "Você vai receber os avisos aqui." : perm === "denied" ? "Libere as notificações nas configurações do navegador (cadeado ao lado do endereço) e tente de novo." : "Ligue para receber os avisos aqui."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {active ? (
                <>
                  <Button variant="ghost" onClick={off} disabled={!!busy} className="text-muted-foreground">{busy === "off" ? <Loader2 className="animate-spin" /> : <BellOff />} Desligar</Button>
                </>
              ) : (
                <Button onClick={on} disabled={!!busy || here === undefined}>{busy === "on" ? <Loader2 className="animate-spin" /> : <BellRing />} Ligar notificações</Button>
              )}
            </div>
          </div>
        )}

        <div className="mt-5 rounded-2xl border border-border p-4">
          <div className="flex items-start gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/10 text-gold-soft"><FlaskConical className="h-[18px] w-[18px]" /></div>
            <div className="min-w-0 flex-1">
              <p className="font-bold">Testar notificações</p>
              <p className="text-[13px] text-muted-foreground">
                Manda um aviso de teste para {devices?.length === 1 ? "o seu aparelho ligado" : devices?.length ? `os seus ${devices.length} aparelhos ligados` : "os seus aparelhos ligados"}. Só você recebe.
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={test} disabled={!!busy || !devices?.length}>
              {busy === "test" ? <Loader2 className="animate-spin" /> : <Send />} Enviar notificação de teste
            </Button>
            {pushSupported() && perm === "granted" && (
              <Button variant="outline" onClick={testLocal} disabled={!!busy}>
                {busy === "here" ? <Loader2 className="animate-spin" /> : <BellRing />} Testar só neste aparelho
              </Button>
            )}
          </div>
          {!devices?.length && <p className="mt-2 text-[13px] text-muted-foreground">Ligue as notificações em pelo menos um aparelho para poder testar.</p>}
          {last && (
            <p role="status" className={cn("mt-3 rounded-xl px-3 py-2 text-[13px] font-medium", last.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>{last.text}</p>
          )}
        </div>

        {(devices?.length ?? 0) > 0 && (
          <div className="mt-5">
            <p className="label mb-2">Seus aparelhos</p>
            <div className="space-y-2">
              {devices!.map((d) => (
                <div key={d.id} className="flex items-center gap-3 rounded-2xl border border-border px-4 py-2.5">
                  {/iphone|android|ipad/i.test(d.label ?? "") ? <Smartphone className="h-[18px] w-[18px] shrink-0 text-gold-soft" /> : <Laptop className="h-[18px] w-[18px] shrink-0 text-gold-soft" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold">{d.label ?? "Aparelho"}{d.endpoint === here ? " · este" : ""}</p>
                    <p className="text-[12px] text-muted-foreground">
                      desde {new Date(d.created_at).toLocaleDateString("pt-BR")}
                      {d.last_ok_at ? ` · último aviso ${new Date(d.last_ok_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : ""}
                    </p>
                  </div>
                  <button onClick={() => remove(d.id)} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-tint/[0.06] hover:text-destructive" aria-label="Remover aparelho"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          </div>
        )}
      </SettingsSection>

      <SettingsSection icon={BellRing} title="O que avisa" description="Para você e para a dona, em todos os aparelhos ligados.">
        <div className="divide-y divide-border">
          {EVENTS.map(([t, w]) => (
            <div key={t} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
              <span>{t}</span>
              <span className="shrink-0 rounded-full bg-tint/[0.06] px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">{w}</span>
            </div>
          ))}
        </div>
      </SettingsSection>
    </div>
  );
}
