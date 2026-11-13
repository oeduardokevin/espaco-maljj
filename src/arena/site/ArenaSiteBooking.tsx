import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import QRCode from "qrcode";
import { toast } from "sonner";
import { CalendarPlus, Check, CheckCircle2, Clock3, Copy, Hourglass, Loader2, MapPin, MessageCircle, RotateCcw, Upload, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { brl, waLink } from "@/lib/format";
import { pixPayload } from "@/lib/pix";
import { PIX_TYPE_SHORT, displayPixKey, guessPixType, type PixKeyType } from "@/lib/pixKey";
import { cn } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { SITE_BASE, SiteShell, mapsLink } from "./SiteShell";
import { sendReceipt, siteError, useSiteBooking, type SiteBooking } from "./siteData";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const WD = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const longDate = (iso: string) => { const d = new Date(iso + "T12:00:00"); return `${WD[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`; };
const shortDate = (iso: string) => { const d = new Date(iso + "T12:00:00"); return `${WD[d.getDay()].replace("-feira", "")}, ${d.getDate()} de ${MONTHS[d.getMonth()].slice(0, 3)}`; };
const h = (t: string) => t.replace(":00", "h").replace(":", "h");

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast.success(`${what} copiado.`); } catch { toast.error("Não foi possível copiar."); }
}

function useCountdown(until: string | null) {
  const [left, setLeft] = useState(() => (until ? new Date(until).getTime() - Date.now() : 0));
  useEffect(() => {
    if (!until) return;
    const tick = () => setLeft(new Date(until).getTime() - Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [until]);
  return Math.max(0, left);
}

/** Arquivo .ics para salvar o jogo no calendário do celular. */
function icsHref(b: SiteBooking) {
  const dt = (t: string) => `${b.date.replace(/-/g, "")}T${t.replace(":", "")}00`;
  const body = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Arena Maljj//Reserva//PT", "BEGIN:VEVENT",
    `UID:arena-${b.number}-${b.date}@arenamaljj`, `DTSTART;TZID=America/Sao_Paulo:${dt(b.start)}`, `DTEND;TZID=America/Sao_Paulo:${dt(b.end)}`,
    "SUMMARY:Jogo na Arena Maljj", `LOCATION:${(b.address ?? "Arena Maljj").replace(/,/g, "\\,")}`, "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(body)}`;
}

function Summary({ b }: { b: SiteBooking }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-tint/[0.04] p-4 ring-1 ring-inset ring-border">
      <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gold text-center text-ink">
        <span className="font-display text-[22px] leading-none tabular">{new Date(b.date + "T12:00:00").getDate()}</span>
        <span className="-mt-2 text-[10.5px] font-bold uppercase">{MONTHS[new Date(b.date + "T12:00:00").getMonth()].slice(0, 3)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold first-letter:uppercase">{shortDate(b.date)}</p>
        <p className="text-[14px] text-muted-foreground">{h(b.start)} às {h(b.end)} · reserva nº {String(b.number).padStart(5, "0")}</p>
      </div>
      <p className="font-display text-[22px] tabular">{brl(b.price)}</p>
    </div>
  );
}

function PixBox({ b, token, onSent }: { b: SiteBooking; token: string; onSent: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const payload = useMemo(
    () => (b.pix.key ? pixPayload({ key: b.pix.key, name: b.pix.holder ?? "Arena Maljj", city: "Ribeirao Neves", amount: b.price, txid: `ARENA${b.number}` }) : null),
    [b.pix.key, b.pix.holder, b.price, b.number],
  );
  useEffect(() => {
    if (!payload) return;
    let alive = true;
    QRCode.toDataURL(payload, { margin: 2, width: 480, errorCorrectionLevel: "M", color: { dark: "#141210", light: "#FFFFFF" } })
      .then((u) => alive && setQr(u)).catch(() => alive && setQr(null));
    return () => { alive = false; };
  }, [payload]);

  async function upload(file: File) {
    setSending(true);
    try { await sendReceipt(token, file); toast.success("Comprovante enviado!"); onSent(); }
    catch (e) { toast.error(siteError(e)); }
    finally { setSending(false); }
  }

  return (
    <div className="space-y-5">
      <div className="flex justify-center">
        <div className="rounded-[22px] bg-white p-4 shadow-[0_16px_40px_-22px_rgb(0_0_0/0.55)]">
          {qr ? <img src={qr} alt="QR Code do Pix" className="h-[232px] w-[232px]" /> : <div className="skeleton h-[232px] w-[232px]" />}
        </div>
      </div>
      <Button size="lg" className="w-full" onClick={() => payload && copy(payload, "Código Pix")}><Copy /> Copiar Pix copia e cola</Button>
      {b.pix.key && (
        <div className="rounded-2xl bg-tint/[0.04] p-4">
          <p className="text-[12px] text-muted-foreground">Chave Pix ({PIX_TYPE_SHORT[(b.pix.type as PixKeyType) || guessPixType(b.pix.key)]}) · {b.pix.holder}{b.pix.bank ? ` · ${b.pix.bank}` : ""}</p>
          <div className="mt-1 flex items-center gap-2">
            <p className="flex-1 text-[16px] font-bold tabular">{displayPixKey(b.pix.type, b.pix.key)}</p>
            <button type="button" onClick={() => copy(b.pix.key!, "Chave Pix")} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ring-1 ring-inset ring-border hover:ring-gold/50"><Copy className="h-3.5 w-3.5" /> Copiar</button>
          </div>
        </div>
      )}
      <div className="h-px bg-border" />
      <div>
        <p className="mb-3 text-center text-[14.5px] font-semibold">Pagou? Envie o comprovante para garantir o horário.</p>
        <label className={cn("flex min-h-[72px] cursor-pointer items-center justify-center gap-3 rounded-2xl bg-gold px-4 py-4 text-[17px] font-extrabold text-ink shadow-[0_14px_34px_-12px_hsl(var(--gold)/0.75)] ring-2 ring-gold/40 ring-offset-2 ring-offset-background transition hover:brightness-105 active:scale-[0.98]", sending && "pointer-events-none opacity-70")}>
          {sending ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
          {sending ? "Enviando…" : "Já paguei · enviar comprovante"}
          <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        </label>
      </div>
    </div>
  );
}

export default function ArenaSiteBooking() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const { data: b, isLoading, isError, refetch } = useSiteBooking(token);
  const left = useCountdown(b?.state === "aguardando" ? b.hold_until : null);
  const expiredNow = b?.state === "aguardando" && b.hold_until && left === 0;
  const state = expiredNow ? "expirada" : b?.state;
  const refresh = () => qc.invalidateQueries({ queryKey: ["arena-site", "booking", token] });
  const wa = b ? waLink(b.whatsapp, `Olá! Fiz a reserva nº ${String(b.number).padStart(5, "0")} pelo site (${longDate(b.date)}, ${h(b.start)} às ${h(b.end)}).`) : null;
  const maps = mapsLink(b?.address ?? null);
  const mm = String(Math.floor(left / 60000)).padStart(2, "0"), ss = String(Math.floor((left % 60000) / 1000)).padStart(2, "0");

  return (
    <SiteShell whatsapp={b?.whatsapp} address={b?.address} title="Sua reserva · Arena Maljj">
      <div className="mx-auto max-w-lg px-4 pb-16 pt-8 sm:px-6">
        {isLoading ? (
          <div className="space-y-4"><div className="skeleton h-10 w-2/3" /><div className="skeleton h-24" /><div className="skeleton h-80" /></div>
        ) : isError ? (
          <div className="py-16 text-center">
            <p className="font-display text-[24px]">Não conseguimos abrir a reserva.</p>
            <Button className="mt-5" onClick={() => refetch()}>Tentar de novo</Button>
          </div>
        ) : !b ? (
          <div className="py-16 text-center">
            <p className="font-display text-[24px]">Reserva não encontrada</p>
            <p className="mt-2 text-muted-foreground">Confira o link ou faça uma nova reserva.</p>
            <Button asChild className="mt-6"><Link to={SITE_BASE}>Ver horários</Link></Button>
          </div>
        ) : (
          <div className="space-y-5">
            {state === "aguardando" && (
              <>
                <div>
                  <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-gold-soft">Falta só o Pix</p>
                  <h1 className="mt-1 font-display text-[32px] leading-tight">{b.name ? `${b.name}, seu` : "Seu"} horário está guardado</h1>
                </div>
                <div className="flex items-center gap-3 rounded-2xl bg-gold/[0.12] px-4 py-3 ring-1 ring-inset ring-gold/40" role="timer" aria-live="off">
                  <Hourglass className="h-5 w-5 shrink-0 text-gold-soft" />
                  <span className="flex-1 text-[14.5px]">Pague e envie o comprovante em até</span>
                  <span className="font-display text-[24px] tabular">{mm}:{ss}</span>
                </div>
                <Summary b={b} />
                <div className="card p-5"><PixBox b={b} token={token} onSent={refresh} /></div>
              </>
            )}

            {state === "conferindo" && (
              <>
                <div className="text-center">
                  <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-gold/15 text-gold-soft"><Clock3 className="h-8 w-8" /></span>
                  <h1 className="mt-4 font-display text-[30px] leading-tight">Comprovante recebido!</h1>
                  <p className="mt-2 text-muted-foreground">A Arena confere o pagamento e confirma por aqui e pelo WhatsApp. Pode fechar esta página.</p>
                </div>
                <Summary b={b} />
                <ol className="card space-y-3 p-5 text-[14.5px]">
                  <li className="flex items-center gap-3"><Check className="h-5 w-5 text-success" /> Horário escolhido</li>
                  <li className="flex items-center gap-3"><Check className="h-5 w-5 text-success" /> Comprovante enviado</li>
                  <li className="flex items-center gap-3 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Arena conferindo o pagamento</li>
                </ol>
              </>
            )}

            {state === "confirmada" && (
              <>
                <div className="text-center">
                  <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-success/15 text-success"><CheckCircle2 className="h-9 w-9" /></span>
                  <h1 className="mt-4 font-display text-[32px] leading-tight">Reserva confirmada!</h1>
                  <p className="mt-2 text-muted-foreground">Te esperamos na quadra{b.name ? `, ${b.name}` : ""}. Bom jogo!</p>
                </div>
                <Summary b={b} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button asChild variant="outline" size="lg"><a href={icsHref(b)} download="arena-maljj.ics"><CalendarPlus /> Salvar no calendário</a></Button>
                  {maps && <Button asChild variant="outline" size="lg"><a href={maps} target="_blank" rel="noreferrer"><MapPin /> Como chegar</a></Button>}
                </div>
              </>
            )}

            {(state === "expirada" || state === "cancelada") && (
              <div className="py-6 text-center">
                <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-destructive/10 text-destructive"><XCircle className="h-8 w-8" /></span>
                <h1 className="mt-4 font-display text-[28px] leading-tight">{state === "expirada" ? "O tempo para pagar acabou" : "Reserva cancelada"}</h1>
                <p className="mt-2 text-muted-foreground">{state === "expirada" ? "O horário foi liberado. Se ainda estiver livre, é só reservar de novo." : "Se foi engano, fale com a Arena pelo WhatsApp."}</p>
                <div className="mt-5"><Summary b={b} /></div>
                <Button asChild size="lg" className="mt-5"><Link to={SITE_BASE}><RotateCcw /> Escolher outro horário</Link></Button>
              </div>
            )}

            {wa && (
              <a href={wa} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-2xl py-3 text-[14.5px] font-semibold text-muted-foreground hover:text-foreground">
                <MessageCircle className="h-4 w-4 text-success" /> Dúvidas? Fale com a Arena no WhatsApp
              </a>
            )}
          </div>
        )}
      </div>
    </SiteShell>
  );
}
