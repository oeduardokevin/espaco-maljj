import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Ban, Banknote, CalendarCheck, CalendarClock, Check, CheckCircle2, CircleDollarSign, Clock, Copy, Eye,
  FilePlus2, FileSignature, Gift, Globe, Image as ImageIcon, Link2, Loader2, MessageCircle, PartyPopper, Pencil, PenLine,
  Phone, Plus, Receipt as ReceiptIcon, ScanText, Sparkles, Star, StickyNote, Trash2, User, Wallet, X, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ContractStatusBadge, ContractViewer } from "@/components/contract/ContractViewer";
import { PaymentDialog, type PaymentPreset } from "./PaymentDialog";
import { DeleteReservationDialog, type DeleteTarget } from "./DeleteReservationDialog";
import { ReservationForm } from "./ReservationForm";
import { fetchReservationById, useReservationExtras, useSettings } from "@/data/queries";
import { daysBetween, dueDate } from "@/lib/finance";
import { todayISO } from "@/lib/dates";
import { KeepReservationDialog } from "./KeepReservationDialog";
import { googleWriteReviewUrl } from "@/lib/google";
import { cancelReservation, contractLink, dbError, markReviewRequested, reissueContract, deletePayment, generateContract, readReceipt, receiptUrl, rejectReceipt } from "@/data/actions";
import { ReceiptAiBadge, ReceiptAiDetails } from "./ReceiptAi";
import {
  KIND_LABEL, PAYMENT_SHORT, PAYMENT_TONE, brl, dateBR, firstWord, formatPhone, periodLong, periodShort, spanDays, timeSlotLabel, waLink,
} from "@/lib/format";
import { Chip, IconAction, Progress, Segmented, Stepper, ToneIcon } from "@/components/kit";
import { STAGE, stageClass, stageOf } from "@/lib/stage";
import { cn } from "@/lib/utils";
import type { Receipt } from "@/lib/types";

const METHOD: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", transferencia: "Transferência", outro: "Outro" };
const KIND: Record<string, string> = { sinal: "Sinal", restante: "Restante", parcial: "Parcial", outro: "Outro" };

function ReceiptThumb({ r, onOpen }: { r: Receipt; onOpen: (url: string, mime: string | null) => void }) {
  const [loading, setLoading] = useState(false);
  return (
    <button
      onClick={async () => { setLoading(true); const u = await receiptUrl(r.path); setLoading(false); if (u) onOpen(u, r.mime); else toast.error("Não foi possível abrir o arquivo."); }}
      className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-tint/[0.06] hover:bg-tint/[0.1]"
      aria-label="Ver comprovante"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-5 w-5 text-gold-soft" />}
    </button>
  );
}

function Info({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface px-3.5 py-3">
      <ToneIcon icon={Icon} tone="muted" size="sm" />
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">{label}</p>
        <p className="mt-0.5 break-words text-[14.5px] font-semibold">{value}</p>
      </div>
    </div>
  );
}

/** Ficha completa do agendamento (abre ao tocar numa reserva da agenda). */
export type SheetTab = "evento" | "pagamentos" | "contrato";

export function ReservationSheet({ reservationId, onClose, initialTab = "evento" }: { reservationId: string | null; onClose: () => void; initialTab?: SheetTab }) {
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const { data: r, isLoading } = useQuery({
    queryKey: ["reservation", reservationId],
    queryFn: () => fetchReservationById(reservationId!),
    enabled: !!reservationId,
  });
  const { data: extras } = useReservationExtras(reservationId);
  const [viewContract, setViewContract] = useState(false);
  const [payPreset, setPayPreset] = useState<PaymentPreset | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [keepOpen, setKeepOpen] = useState(false);
  const [delTarget, setDelTarget] = useState<DeleteTarget | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; mime: string | null } | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const autoRead = useRef(new Set<string>());
  const [tab, setTab] = useState<SheetTab>(initialTab);

  useEffect(() => { if (!reservationId) { setViewContract(false); setPreview(null); } else setTab(initialTab); }, [reservationId, initialTab]);

  const refresh = () => Promise.all(
    ["calendar", "reservations", "reservation", "reservation-extras", "contracts", "receipts", "client-res", "finance"].map((k) => qc.invalidateQueries({ queryKey: [k] })),
  );

  const contract = extras?.contract ?? null;
  const pending = (extras?.receipts ?? []).filter((x) => x.status === "pendente");
  const deposit = r?.total_value != null ? Math.round(r.total_value * r.deposit_percent) / 100 : null;

  async function makeContract() {
    if (!r) return;
    setBusy("contract");
    try { await generateContract(r.id); await refresh(); toast.success("Contrato gerado."); }
    catch (e) { toast.error(dbError(e, "Não foi possível gerar o contrato.")); }
    finally { setBusy(null); }
  }

  const [confirmReissue, setConfirmReissue] = useState(false);
  async function newContract() {
    if (!r) return;
    if (!confirmReissue) { setConfirmReissue(true); window.setTimeout(() => setConfirmReissue(false), 5000); return; }
    setConfirmReissue(false);
    setBusy("contract");
    try { await reissueContract(r.id); await refresh(); toast.success("Novo contrato gerado. Envie para a cliente assinar de novo."); }
    catch (e) { toast.error(dbError(e, "Não foi possível gerar o novo contrato.")); }
    finally { setBusy(null); }
  }

  async function copyLink() {
    if (!contract) return;
    try { await navigator.clipboard.writeText(contractLink(contract.token)); toast.success("Link do contrato copiado."); }
    catch { toast.error("Não foi possível copiar."); }
  }

  async function doCancel() {
    if (!r || cancelReason.trim().length < 3) return toast.error("Escreva o motivo do cancelamento.");
    setBusy("cancel");
    try { await cancelReservation(r.id, cancelReason); await refresh(); toast.success("Reserva cancelada. A data foi liberada."); setCancelOpen(false); onClose(); }
    catch (e) { toast.error(dbError(e)); }
    finally { setBusy(null); }
  }

  async function removePayment(id: string) {
    setBusy("pay-" + id);
    try { await deletePayment(id); await refresh(); toast.success("Pagamento removido."); }
    catch (e) { toast.error(dbError(e)); }
    finally { setBusy(null); }
  }

  async function read(id: string, silent = false) {
    setReading(id);
    try {
      const res = await readReceipt(id);
      await refresh();
      if (!silent) {
        if (res.error === "sem_chave") toast.error("Configure a chave da OpenAI para ler comprovantes.");
        else if (res.status === "confere") toast.success("Comprovante conferido pela IA.");
        else if (res.status === "divergente") toast.warning("A IA encontrou pontos para conferir.");
        else if (res.status === "ilegivel") toast("A IA não conseguiu ler este comprovante.");
        else if (res.status === "erro") toast.error(res.error || "Não foi possível ler o comprovante.");
      }
    } catch (e) {
      if (!silent) toast.error(dbError(e));
    } finally {
      setReading(null);
    }
  }

  async function refuse(id: string) {
    setBusy("rec-" + id);
    try { await rejectReceipt(id, "Recusado na conferência"); await refresh(); toast.success("Comprovante recusado."); }
    catch (e) { toast.error(dbError(e)); }
    finally { setBusy(null); }
  }

  useEffect(() => {
    for (const x of extras?.receipts ?? []) {
      if (x.status === "pendente" && !x.ai_status && !autoRead.current.has(x.id)) {
        autoRead.current.add(x.id);
        read(x.id, true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extras?.receipts]);

  const wa = r ? waLink(r.client_phone) : null;
  const pastEvent = !!r && r.status !== "cancelada" && (r.event_date_end ?? r.event_date) < todayISO();
  const waReview = pastEvent && settings?.google_place_id
    ? waLink(r!.client_phone, `Oi, ${(r!.client_name || "").split(" ")[0]}! Aqui é do Espaço Maljj. Esperamos que a festa tenha sido incrível! Se puder, conta pra gente como foi no Google — leva menos de um minuto e ajuda muito: ${googleWriteReviewUrl(settings.google_place_id)}`)
    : null;
  const waContract = r && contract
    ? waLink(r.client_phone, `Olá, ${firstWord(r.client_name)}! Aqui é do Espaço Maljj. Segue o contrato da sua reserva para ${dateBR(r.event_date)}. É só abrir, ler e assinar com sua rubrica: ${contractLink(contract.token)}`)
    : null;

  const total = r?.total_value ?? null;
  const paid = Number(r?.paid_total ?? 0);
  const pct = total ? Math.min(100, Math.round((paid / total) * 100)) : 0;
  const signed = contract?.status === "assinado";
  const depositOk = r?.payment_status === "sinal_pago" || r?.payment_status === "pago";
  const stepDone = [true, !!contract, signed, depositOk, r?.payment_status === "pago"];
  const stepNow = stepDone.findIndex((d) => !d);
  const nDays = r ? spanDays(r.event_date, r.event_date_end) : 1;
  const statusChip = !r ? null
    : r.status === "cancelada" ? <Chip tone="muted" icon={Ban}>Cancelada</Chip>
    : r.status === "pre_reserva" ? <Chip tone="warning" icon={Clock}>Pré-reserva</Chip>
    : signed && depositOk ? <Chip tone="success" icon={CheckCircle2}>Confirmada</Chip>
    : signed ? <Chip tone="info" icon={PenLine}>Assinada</Chip>
    : <Chip tone="gold" icon={CalendarCheck}>Reservada</Chip>;

  const dueInfo = r && r.status === "reservada" && (r.remaining ?? 0) > 0 && r.payment_status !== "nao_informado" ? (() => {
    const dd = dueDate(r, settings);
    return { date: dd, days: daysBetween(todayISO(), dd) };
  })() : null;

  return (
    <>
      <Dialog open={!!reservationId} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="gap-0 p-0 sm:max-w-4xl sm:p-0">
          {isLoading || !r ? (
            <div className="space-y-3 p-6"><div className="skeleton h-24" /><div className="skeleton h-40" /><div className="skeleton h-24" /></div>
          ) : (
            <>
              {/* ── Faixa de cabeçalho ───────────────────────────────── */}
              <div className="hero-espresso px-6 pb-6 pt-7 sm:rounded-t-2xl sm:px-8">
                <div className="flex flex-wrap items-start gap-4 pr-10">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold/20 text-gold-bright">
                    {r.kind !== "diaria" ? <Gift className="h-6 w-6" /> : <PartyPopper className="h-6 w-6" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="text-[22px] font-bold leading-tight text-espresso-fg sm:text-[26px]">{r.client_name}</DialogTitle>
                    <DialogDescription className="mt-1 text-[14px] text-espresso-muted">
                      {periodLong(r.event_date, r.event_date_end)} · {r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)}
                    </DialogDescription>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-espresso-muted">Valor total{nDays > 1 ? ` · ${nDays} diárias` : ""}</p>
                    <p className="tabular font-display text-[34px] leading-none text-espresso-fg">{total == null ? "A definir" : brl(total)}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 [&>span]:border-white/15 [&>span]:bg-white/10 [&>span]:text-espresso-fg">
                    {statusChip}
                    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-[3px] text-[12px] font-semibold", stageClass(stageOf(r)))} title={STAGE[stageOf(r)].next}><span className="st-dot h-2 w-2 rounded-full ring-2 ring-white/20" />{STAGE[stageOf(r)].label}</span>
                    {r.source === "importacao" && <span className="inline-flex items-center rounded-full border px-2.5 py-[3px] text-[12px] font-semibold">Importada</span>}
                    {r.source === "site" && <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-[3px] text-[12px] font-semibold"><Globe className="h-3 w-3" /> Site</span>}
                  </div>
                </div>
              </div>

              <div className="space-y-4 p-5 sm:p-7">
                {r.conflicts > 0 && r.status !== "cancelada" && (
                  <div className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/[0.07] px-4 py-3 text-[14px] text-destructive">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="flex-1">Há mais {r.conflicts === 1 ? "uma reserva" : `${r.conflicts} reservas`} nesta data. Se esta é a que vale, toque em <b>Manter esta</b>; se não vale, use <b>Cancelar reserva</b>.</span>
                    <button type="button" onClick={() => setKeepOpen(true)} className="shrink-0 rounded-full bg-destructive px-3 py-1.5 text-[12.5px] font-bold text-white hover:brightness-110">Manter esta</button>
                  </div>
                )}

                <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
                  {/* ── Coluna: pagamento e etapas ─────────────────────── */}
                  <div className="space-y-4">
                    <div className="card p-4">
                      <div className="flex items-baseline justify-between">
                        <p className="text-[12px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Pagamento</p>
                        <p className="tabular text-[12.5px] text-muted-foreground">{brl(paid)} / {total == null ? "—" : brl(total)}</p>
                      </div>
                      <p className="mt-1 text-[24px] font-bold leading-tight">{pct}% pago</p>
                      <Progress value={pct} tone={pct >= 100 ? "success" : "gold"} className="mt-2 h-2" />
                      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-gold/10 px-1 py-2"><p className="text-[10.5px] font-bold uppercase tracking-wide text-gold-soft">Sinal</p><p className="tabular text-[13.5px] font-bold">{brl(deposit)}</p></div>
                        <div className="rounded-xl bg-success/10 px-1 py-2"><p className="text-[10.5px] font-bold uppercase tracking-wide text-success">Pago</p><p className="tabular text-[13.5px] font-bold">{brl(paid)}</p></div>
                        <div className={cn("rounded-xl px-1 py-2", (r.remaining ?? 0) > 0 ? "bg-warning/10" : "bg-tint/[0.05]")}><p className={cn("text-[10.5px] font-bold uppercase tracking-wide", (r.remaining ?? 0) > 0 ? "text-warning" : "text-muted-foreground")}>Falta</p><p className="tabular text-[13.5px] font-bold">{r.remaining == null ? "—" : brl(r.remaining)}</p></div>
                      </div>
                      {dueInfo && (
                        <p className={cn("mt-3 flex items-center gap-1.5 text-[12.5px]", dueInfo.days < 0 ? "font-semibold text-destructive" : dueInfo.days <= 7 ? "font-semibold text-warning" : "text-muted-foreground")}>
                          <CalendarClock className="h-3.5 w-3.5" /> Restante até {dateBR(dueInfo.date)}{dueInfo.days < 0 ? ` · ${-dueInfo.days} ${-dueInfo.days === 1 ? "dia" : "dias"} de atraso` : dueInfo.days === 0 ? " · vence hoje" : ""}
                        </p>
                      )}
                    </div>

                    {r.status !== "cancelada" && (
                      <div className="card p-4">
                        <p className="mb-3 text-[12px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Etapa da reserva</p>
                        <Stepper steps={["Criada", "Contrato", "Assinado", "Sinal", "Quitado"]} current={stepNow === -1 ? 5 : stepNow} />
                      </div>
                    )}

                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                      {r.client_phone && (
                        <a href={`tel:+55${r.client_phone}`} className="inline-flex h-10 whitespace-nowrap items-center justify-center gap-1.5 rounded-full border border-border bg-surface px-4 text-[14px] font-medium hover:border-gold/45">
                          <Phone className="h-4 w-4" /> {formatPhone(r.client_phone)}
                        </a>
                      )}
                      {wa && (
                        <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-success px-4 text-[14px] font-semibold text-white hover:brightness-110">
                          <MessageCircle className="h-4 w-4" /> WhatsApp
                        </a>
                      )}
                      {waReview && (
                        <a href={waReview} target="_blank" rel="noreferrer" onClick={() => { markReviewRequested(r.id).catch(() => undefined); }}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-gold/45 bg-gold/[0.08] px-4 text-[14px] font-semibold text-gold-soft hover:bg-gold/[0.14] sm:col-span-2 lg:col-span-1 xl:col-span-2">
                          <Star className="h-4 w-4 fill-current" /> Pedir avaliação no Google
                        </a>
                      )}
                    </div>
                  </div>

                  {/* ── Coluna: abas ──────────────────────────────────── */}
                  <div className="min-w-0 space-y-4">
                    <Segmented<"evento" | "pagamentos" | "contrato">
                      layoutId="sheet-tab"
                      value={tab}
                      onChange={setTab}
                      options={[
                        { id: "evento", label: "Evento", icon: CalendarCheck },
                        { id: "pagamentos", label: "Pagamentos", icon: Wallet, count: (extras?.payments ?? []).length + pending.length || undefined },
                        { id: "contrato", label: "Contrato", icon: FileSignature },
                      ]}
                    />

                    {tab === "evento" && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Info icon={User} label="Cliente" value={r.client_name} />
                        <Info icon={CalendarCheck} label={nDays > 1 ? `Datas · ${nDays} diárias` : "Data"} value={periodShort(r.event_date, r.event_date_end)} />
                        <Info icon={Clock} label="Horário" value={r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)} />
                        <Info icon={Sparkles} label="Adicionais" value={[r.addon_gas && "Gás", r.addon_fliperama && "Fliperama"].filter(Boolean).join(" e ") || "Nenhum"} />
                        <Info icon={CircleDollarSign} label={`Sinal (${Number(r.deposit_percent)}%)`} value={brl(deposit)} />
                        <Info icon={Globe} label="Origem" value={r.source === "site" ? "Reservou pelo site" : r.source === "importacao" ? "Importada do sistema antigo" : "Cadastrada no painel"} />
                        {r.notes && <div className="sm:col-span-2"><Info icon={StickyNote} label="Observações" value={r.notes} /></div>}
                      </div>
                    )}

                    {tab === "contrato" && (
                      <section className="card p-4">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <p className="flex items-center gap-2 font-bold"><FileSignature className="h-4 w-4 text-gold-soft" /> Contrato{contract ? ` nº ${String(contract.number).padStart(4, "0")}` : ""}</p>
                          {contract && <ContractStatusBadge c={contract} />}
                        </div>
                        {contract ? (
                          <>
                            <div className="mb-3 flex items-center gap-2 rounded-xl border border-border bg-tint/[0.03] px-3 py-2.5 text-[13px]">
                              <Link2 className="h-4 w-4 shrink-0 text-gold-soft" />
                              <span className="min-w-0 flex-1 truncate text-muted-foreground">{contractLink(contract.token).replace(/^https?:\/\//, "")}</span>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2">
                              <Button onClick={() => setViewContract(true)} className="w-full"><Eye /> Abrir contrato</Button>
                              {waContract && contract.status !== "assinado" ? (
                                <Button asChild className="w-full bg-success text-white hover:brightness-110 [background-image:none]">
                                  <a href={waContract} target="_blank" rel="noreferrer"><MessageCircle /> Enviar pelo WhatsApp</a>
                                </Button>
                              ) : (
                                <Button variant="outline" onClick={copyLink} className="w-full"><Copy /> Copiar link</Button>
                              )}
                              {contract.status !== "assinado" && <Button variant="ghost" onClick={copyLink} className="w-full sm:col-span-2"><Copy /> Copiar link para assinatura</Button>}
                            </div>
                            {contract.status === "assinado" && r.status !== "cancelada" && (
                              <div className="mt-3 rounded-xl border border-border bg-tint/[0.03] p-3 text-[13px]">
                                <p className="text-muted-foreground">Mudou a data, o horário ou o valor depois da assinatura? Gere um novo contrato com os dados atuais; o assinado fica guardado.</p>
                                <Button variant="outline" size="sm" onClick={newContract} disabled={busy === "contract"} className={cn("mt-2 w-full sm:w-auto", confirmReissue && "border-warning text-warning")}>
                                  {busy === "contract" ? <Loader2 className="animate-spin" /> : <FilePlus2 />} {confirmReissue ? "Toque de novo para confirmar" : "Gerar novo contrato"}
                                </Button>
                              </div>
                            )}
                          </>
                        ) : r.status !== "cancelada" ? (
                          <Button onClick={makeContract} disabled={busy === "contract"} className="w-full">
                            {busy === "contract" ? <Loader2 className="animate-spin" /> : <FilePlus2 />} Gerar contrato do modelo
                          </Button>
                        ) : (
                          <p className="text-[14px] text-muted-foreground">Reserva cancelada.</p>
                        )}
                      </section>
                    )}

                    {tab === "pagamentos" && (
                      <div className="space-y-4">
                        {pending.length > 0 && (
                          <section className="rounded-2xl border border-warning/35 bg-warning/[0.07] p-4">
                            <p className="mb-3 flex items-center gap-2 font-bold text-warning"><ReceiptIcon className="h-4 w-4" /> Comprovante para conferir</p>
                            <div className="space-y-3">
                              {pending.map((x) => {
                                const fallback = r.paid_total > 0 ? r.remaining : deposit;
                                const suggested = x.ai_amount != null && x.ai_status !== "ilegivel" ? x.ai_amount : fallback;
                                const isReading = reading === x.id || x.ai_status === "lendo";
                                return (
                                  <div key={x.id} className="rounded-2xl bg-surface p-3 shadow-card">
                                    <div className="flex items-center gap-3">
                                      <ReceiptThumb r={x} onOpen={(url, mime) => setPreview({ url, mime })} />
                                      <div className="min-w-0 flex-1 text-[13px]">
                                        <p className="font-semibold">{x.source === "cliente" ? "Enviado pelo cliente" : "Enviado pelo painel"}</p>
                                        <p className="text-muted-foreground">{new Date(x.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</p>
                                        <div className="mt-1"><ReceiptAiBadge r={x} reading={reading === x.id} /></div>
                                      </div>
                                    </div>
                                    <ReceiptAiDetails r={x} />
                                    <div className="mt-3 flex flex-wrap items-center gap-2">
                                      <Button
                                        size="sm"
                                        onClick={() => setPayPreset({
                                          reservationId: r.id, suggested, kind: r.paid_total > 0 ? "restante" : "sinal",
                                          receiptId: x.id, receiptPath: x.path, paidAt: x.ai_paid_at ? x.ai_paid_at.slice(0, 10) : null,
                                          method: x.ai_data?.tipo === "transferencia" ? "transferencia" : "pix",
                                        })}
                                      >
                                        <Check /> Confirmar{suggested ? ` ${brl(suggested)}` : ""}
                                      </Button>
                                      <Button size="sm" variant="outline" onClick={() => read(x.id)} disabled={isReading}>
                                        {isReading ? <Loader2 className="animate-spin" /> : <ScanText />} {x.ai_status && x.ai_status !== "lendo" ? "Ler de novo" : "Ler com IA"}
                                      </Button>
                                      <button onClick={() => refuse(x.id)} disabled={busy === "rec-" + x.id} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Recusar comprovante">
                                        {busy === "rec-" + x.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Recusar
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                            <p className="mt-3 text-[12px] text-muted-foreground">A IA confere recebedor, valor, data e se o mesmo Pix já foi usado. Quem confirma é você.</p>
                          </section>
                        )}

                        {extras?.depositMethod === "dinheiro" && r.payment_status === "pendente" && r.status !== "cancelada" && (
                          <p className="flex items-center gap-2 rounded-2xl border border-gold/30 bg-gold/[0.08] px-4 py-2.5 text-[13px] font-medium">
                            <Banknote className="h-4 w-4 shrink-0 text-gold-soft" /> O cliente escolheu pagar o sinal em dinheiro. Registre quando receber.
                          </p>
                        )}

                        <div className="card divide-y divide-border">
                          {(extras?.payments ?? []).map((p) => (
                            <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                              <ToneIcon icon={p.method === "dinheiro" ? Banknote : Wallet} tone="success" size="sm" />
                              <div className="min-w-0 flex-1">
                                <p className="tabular font-semibold">{brl(p.amount)} <span className="font-normal text-muted-foreground">· {KIND[p.kind]}</span></p>
                                <p className="text-[12.5px] text-muted-foreground">{dateBR(p.paid_at)} · {METHOD[p.method]}</p>
                              </div>
                              {p.receipt_path && (
                                <IconAction icon={ImageIcon} label="Ver comprovante" onClick={async () => { const u = await receiptUrl(p.receipt_path!); if (u) setPreview({ url: u, mime: p.receipt_path!.endsWith(".pdf") ? "application/pdf" : "image" }); }} />
                              )}
                              <IconAction icon={busy === "pay-" + p.id ? Loader2 : Trash2} label="Remover pagamento" tone="danger" onClick={() => removePayment(p.id)} disabled={busy === "pay-" + p.id} />
                            </div>
                          ))}
                          {(extras?.payments ?? []).length === 0 && (
                            <p className="px-4 py-5 text-center text-[14px] text-muted-foreground">
                              {r.payment_status === "nao_informado" ? "Pagamento não informado (reserva importada)." : "Nenhum pagamento registrado."}
                            </p>
                          )}
                        </div>
                        {r.status !== "cancelada" && (
                          <Button
                            variant="outline"
                            className="w-full"
                            onClick={() => setPayPreset({ reservationId: r.id, suggested: r.paid_total > 0 ? r.remaining : deposit, kind: r.paid_total > 0 ? "restante" : "sinal" })}
                          >
                            <Plus /> Registrar pagamento
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Ações ──────────────────────────────────────────────── */}
                {/* Celular: grade de 2 colunas, todos do mesmo tamanho. Computador: uma linha. */}
                <div className="grid grid-cols-2 gap-2 border-t border-border pt-4 sm:flex sm:flex-wrap sm:items-center">
                  {r.status !== "cancelada" && (
                    <>
                      <Button variant="outline" onClick={() => setEditOpen(true)} className={cn("h-11 w-full sm:h-10 sm:w-auto", contract && "col-span-2")}><Pencil /> {contract ? "Editar / reagendar" : "Editar"}</Button>
                      {!contract && <Button variant="outline" onClick={makeContract} disabled={busy === "contract"} className="h-11 w-full sm:h-10 sm:w-auto">{busy === "contract" ? <Loader2 className="animate-spin" /> : <FilePlus2 />} Gerar contrato</Button>}
                      <Button variant="outline" onClick={() => { setCancelReason(""); setCancelOpen(true); }} className="h-11 w-full border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-10 sm:w-auto"><Ban /> Cancelar</Button>
                    </>
                  )}
                  <button
                    onClick={() => setDelTarget({ id: r.id, clientName: r.client_name, eventDate: r.event_date, eventDateEnd: r.event_date_end, contractNumber: contract?.number ?? null, paidTotal: Number(r.paid_total) || 0 })}
                    className={cn(
                      "inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive sm:ml-auto sm:h-10 sm:w-auto sm:border-transparent",
                      r.status === "cancelada" && "col-span-2",
                    )}
                  >
                    <Trash2 className="h-4 w-4" /> Excluir
                  </button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ContractViewer contract={contract} clientName={r?.client_name} open={viewContract} onOpenChange={setViewContract} />
      <PaymentDialog preset={payPreset} onClose={() => setPayPreset(null)} onSaved={refresh} />
      <KeepReservationDialog reservation={r ?? null} open={keepOpen} onOpenChange={setKeepOpen} onDone={refresh} />
      <ReservationForm open={editOpen} onOpenChange={setEditOpen} editing={r ?? null} onSaved={() => refresh()} />
      <DeleteReservationDialog target={delTarget} onClose={() => setDelTarget(null)} onDeleted={onClose} />

      {/* Cancelar */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Cancelar reserva?</DialogTitle>
          <DialogDescription className="-mt-3">A data fica livre de novo. Pagamentos registrados continuam no histórico.</DialogDescription>
          <label className="block">
            <span className="label mb-2 block">Motivo</span>
            <input className="field" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Ex.: data em conflito, cliente desistiu" autoFocus />
          </label>
          <Button onClick={doCancel} disabled={busy === "cancel"} variant="destructive" size="lg" className="w-full">
            {busy === "cancel" && <Loader2 className="animate-spin" />} Cancelar reserva
          </Button>
        </DialogContent>
      </Dialog>

      {/* Ver comprovante */}
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogTitle>Comprovante</DialogTitle>
          <DialogDescription className="sr-only">Arquivo enviado</DialogDescription>
          {preview && (preview.mime === "application/pdf"
            ? <iframe src={preview.url} title="Comprovante" className="h-[65dvh] w-full rounded-xl bg-white" />
            : <img src={preview.url} alt="Comprovante" className="max-h-[70dvh] w-full rounded-xl object-contain" />)}
          {preview && <a href={preview.url} target="_blank" rel="noreferrer" className="text-center text-[14px] font-semibold text-gold-soft">Abrir em nova aba</a>}
        </DialogContent>
      </Dialog>
    </>
  );
}
