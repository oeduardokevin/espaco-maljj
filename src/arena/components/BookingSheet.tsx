import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CalendarClock, Check, FileCheck2, Globe, Hourglass, Loader2, MessageCircle, Repeat, Trash2, UserRound } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/form/MoneyInput";
import { brl, waLink } from "@/lib/format";
import { moneyInput, parseMoney } from "@/lib/masks";
import { cn } from "@/lib/utils";
import { WEEKDAYS, hLabel } from "../data";
import {
  KIND_LABEL, KIND_STYLE, METHOD_LABEL, PAY_LABEL, PAY_STYLE, bookingName, dowOf, dueOf, friendlyError, hhmm,
  openReceipt, useBooking, useCancelSeriesFrom, useUpdateBooking, type PayMethod,
} from "../agendaData";

export function BookingSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: b, isLoading } = useBooking(id);
  const update = useUpdateBooking();
  const cancelSeries = useCancelSeriesFrom();
  const [method, setMethod] = useState<PayMethod>("pix");
  const [partial, setPartial] = useState("");
  const [mode, setMode] = useState<"none" | "partial" | "cancel">("none");
  const [notes, setNotes] = useState("");

  useEffect(() => { setMode("none"); setPartial(""); setNotes(b?.notes ?? ""); if (b?.payment_method) setMethod(b.payment_method); }, [b?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); } catch (e) { toast.error(friendlyError(e)); }
  };

  const busy = update.isPending || cancelSeries.isPending;
  const confirmMsg = b ? `Olá, ${b.client?.name.split(" ")[0] ?? ""}! Aqui é da Arena Maljj. Sua reserva de ${new Date(b.date + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}, das ${hLabel(hhmm(b.start_time))} às ${hLabel(hhmm(b.end_time))}, está confirmada. Bom jogo!` : "";
  const wa = b?.client?.phone
    ? waLink(b.client.phone, b.source === "site" && b.payment_status === "pago" ? confirmMsg : `Olá, ${b.client.name.split(" ")[0]}! Aqui é da Arena Maljj.`)
    : null;
  const hm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-0 p-0 sm:max-w-lg sm:p-0">
        {isLoading || !b ? (
          <div className="space-y-3 p-6"><DialogTitle className="sr-only">Reserva</DialogTitle><div className="skeleton h-20" /><div className="skeleton h-32" /></div>
        ) : (
          <>
            <div className="hero-espresso px-6 pb-5 pt-6 sm:rounded-t-2xl">
              <div className="flex items-start gap-3 pr-10">
                <span className={cn("mt-1 h-3 w-3 shrink-0 rounded-full", KIND_STYLE[b.kind].dot)} />
                <div className="min-w-0">
                  <DialogTitle className="text-[22px] font-bold leading-tight text-espresso-fg">{bookingName(b)}</DialogTitle>
                  <DialogDescription className="mt-1 text-[14px] text-espresso-muted">
                    {WEEKDAYS[dowOf(b.date)]}, {new Date(b.date + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "long" })} · {hLabel(hhmm(b.start_time))} às {hLabel(hhmm(b.end_time))}
                  </DialogDescription>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-1 text-[12.5px] font-semibold text-espresso-fg">
                      {b.kind === "mensalista" && <Repeat className="h-3.5 w-3.5" />} {KIND_LABEL[b.kind]}
                    </span>
                    <span className={cn("rounded-full px-2.5 py-1 text-[12.5px] font-semibold", PAY_STYLE[b.payment_status].chip)}>{PAY_LABEL[b.payment_status]}</span>
                    {b.source === "site" && <span className="inline-flex items-center gap-1.5 rounded-full bg-gold/20 px-2.5 py-1 text-[12.5px] font-semibold text-espresso-fg"><Globe className="h-3.5 w-3.5" /> Pelo site</span>}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-5 p-6">
              <div className="grid grid-cols-3 gap-2.5 text-center">
                {[
                  { l: "Valor", v: brl(b.price) },
                  { l: "Recebido", v: brl(b.payment_status === "pago" ? b.price : b.paid_amount) },
                  { l: "Falta", v: brl(dueOf(b)) },
                ].map((x) => (
                  <div key={x.l} className="rounded-2xl bg-tint/[0.04] p-3 ring-1 ring-inset ring-border">
                    <p className="text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">{x.l}</p>
                    <p className="mt-1 text-[17px] font-bold tabular">{x.v}</p>
                  </div>
                ))}
              </div>

              {b.source === "site" && b.status === "ativa" && (b.receipt_path ? (
                <div className="flex items-center gap-3 rounded-2xl bg-gold/[0.10] p-4 ring-1 ring-inset ring-gold/35">
                  <FileCheck2 className="h-5 w-5 shrink-0 text-gold-soft" />
                  <span className="flex-1 text-[14px]"><b>Comprovante enviado</b>{b.receipt_at ? ` às ${hm(b.receipt_at)} de ${new Date(b.receipt_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}` : ""}. Confira no banco e marque como pago.</span>
                  <Button size="sm" variant="outline" className="h-9" onClick={() => openReceipt(b.receipt_path!).catch(() => toast.error("Não foi possível abrir o comprovante."))}>Ver</Button>
                </div>
              ) : b.payment_status === "pendente" && b.hold_until ? (
                <div className="flex items-center gap-3 rounded-2xl bg-tint/[0.04] p-4 ring-1 ring-inset ring-border">
                  <Hourglass className="h-5 w-5 shrink-0 text-muted-foreground" />
                  <span className="flex-1 text-[14px]">Aguardando o Pix do cliente. Sem comprovante até as <b>{hm(b.hold_until)}</b>, o horário é liberado sozinho.</span>
                </div>
              ) : null)}

              {b.payment_status !== "pago" && b.payment_status !== "isento" && (
                <div className="space-y-3 rounded-2xl bg-success/[0.07] p-4 ring-1 ring-inset ring-success/25">
                  <p className="text-[14px] font-semibold">Registrar pagamento</p>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(METHOD_LABEL) as PayMethod[]).map((m) => (
                      <button key={m} type="button" onClick={() => setMethod(m)} aria-pressed={method === m}
                        className={cn("h-9 rounded-full px-3.5 text-[13.5px] font-semibold ring-1 ring-inset", method === m ? "bg-foreground text-background ring-foreground" : "ring-border")}>
                        {METHOD_LABEL[m]}
                      </button>
                    ))}
                  </div>
                  {mode === "partial" ? (
                    <div className="flex gap-2">
                      <div className="flex-1"><MoneyInput value={partial} onChange={setPartial} autoFocus /></div>
                      <Button disabled={busy} onClick={() => {
                        const v = parseMoney(partial);
                        if (v == null || v <= 0) return toast.error("Informe quanto foi pago.");
                        const total = (b.paid_amount || 0) + v;
                        void run(() => update.mutateAsync({ id: b.id, paid_amount: Math.min(total, b.price), payment_status: total >= b.price ? "pago" : "parcial", payment_method: method }), "Pagamento registrado.");
                      }}>Salvar</Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Button className="flex-1" disabled={busy} onClick={() => run(() => update.mutateAsync({ id: b.id, payment_status: "pago", paid_amount: b.price, payment_method: method }), "Marcado como pago.")}>
                        {update.isPending ? <Loader2 className="animate-spin" /> : <Check />} Pagou {brl(dueOf(b))}
                      </Button>
                      <Button variant="outline" disabled={busy} onClick={() => { setPartial(moneyInput(0)); setMode("partial"); }}>Parte</Button>
                    </div>
                  )}
                </div>
              )}
              {(b.payment_status === "pago" || b.payment_status === "isento") && (
                <button type="button" className="text-[13px] font-semibold text-muted-foreground underline-offset-2 hover:underline" disabled={busy}
                  onClick={() => run(() => update.mutateAsync({ id: b.id, payment_status: "pendente", paid_amount: 0, payment_method: null }), "Pagamento desfeito.")}>
                  {b.payment_status === "pago" ? `Pago${b.payment_method ? ` no ${METHOD_LABEL[b.payment_method].toLowerCase()}` : ""} · desfazer` : "Isento · desfazer"}
                </button>
              )}

              <label className="block">
                <span className="mb-1.5 block text-[13.5px] font-semibold">Observação</span>
                <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (b.notes ?? "") && run(() => update.mutateAsync({ id: b.id, notes: notes || null }), "Observação salva.")} placeholder="Opcional" />
              </label>

              <div className="flex flex-wrap gap-2">
                {wa && <Button asChild variant="outline"><a href={wa} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a></Button>}
                {b.client && <Button asChild variant="outline"><Link to={`/arena/clientes?c=${b.client.id}`} onClick={onClose}><UserRound /> Cliente</Link></Button>}
                <Button variant="ghost" className="ml-auto text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setMode(mode === "cancel" ? "none" : "cancel")}><Trash2 /> Cancelar</Button>
              </div>

              {mode === "cancel" && (
                <div className="space-y-2 rounded-2xl bg-destructive/[0.07] p-4 ring-1 ring-inset ring-destructive/25">
                  <p className="text-[14px] font-semibold">O horário volta a ficar livre.</p>
                  <Button variant="destructive" className="w-full" disabled={busy}
                    onClick={async () => { await run(() => update.mutateAsync({ id: b.id, status: "cancelada" }), "Reserva cancelada."); onClose(); }}>
                    <CalendarClock /> Cancelar só este jogo
                  </Button>
                  {b.series_id && (
                    <Button variant="outline" className="w-full border-destructive/40 text-destructive hover:bg-destructive/10" disabled={busy}
                      onClick={async () => { await run(() => cancelSeries.mutateAsync({ seriesId: b.series_id!, from: b.date }), "Mensalista encerrado a partir deste jogo."); onClose(); }}>
                      <Repeat /> Cancelar este e os próximos do mensalista
                    </Button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
