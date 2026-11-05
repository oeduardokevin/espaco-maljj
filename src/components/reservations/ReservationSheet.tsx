import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Ban, Banknote, Copy, Eye, FilePlus2, FileSignature, Gift, Image as ImageIcon, Loader2, MessageCircle,
  Pencil, Phone, Plus, Receipt as ReceiptIcon, ScanText, Trash2, X,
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
import { cancelReservation, contractLink, dbError, deletePayment, generateContract, readReceipt, receiptUrl, rejectReceipt } from "@/data/actions";
import { ReceiptAiBadge, ReceiptAiDetails } from "./ReceiptAi";
import {
  KIND_LABEL, PAYMENT_SHORT, PAYMENT_TONE, brl, dateBR, dateLong, firstWord, formatPhone, timeSlotLabel, waLink,
} from "@/lib/format";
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

/** Ficha completa do agendamento (abre ao tocar numa reserva da agenda). */
export function ReservationSheet({ reservationId, onClose }: { reservationId: string | null; onClose: () => void }) {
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
  const [delTarget, setDelTarget] = useState<DeleteTarget | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; mime: string | null } | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const autoRead = useRef(new Set<string>());

  useEffect(() => { if (!reservationId) { setViewContract(false); setPreview(null); } }, [reservationId]);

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
  const waContract = r && contract
    ? waLink(r.client_phone, `Olá, ${firstWord(r.client_name)}! Aqui é do Espaço Maljj. Segue o contrato da sua reserva para ${dateBR(r.event_date)}. É só abrir, ler e assinar com sua rubrica: ${contractLink(contract.token)}`)
    : null;

  return (
    <>
      <Dialog open={!!reservationId} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-xl">
          {isLoading || !r ? (
            <div className="space-y-3 py-6"><div className="skeleton h-7 w-2/3" /><div className="skeleton h-24" /><div className="skeleton h-24" /></div>
          ) : (
            <>
              <div className="pr-6">
                <DialogTitle className="flex items-center gap-2">
                  {r.kind !== "diaria" && <Gift className="h-5 w-5 text-gold-soft" />} {r.client_name}
                </DialogTitle>
                <DialogDescription className="mt-1">
                  {dateLong(r.event_date)}{r.event_date_end && ` e ${dateBR(r.event_date_end, { day: "2-digit", month: "2-digit" })}`} ·{" "}
                  {r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)}
                </DialogDescription>
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.status === "pre_reserva" && (
                    <span className="rounded-full border border-warning/30 bg-warning/12 px-2.5 py-1 text-xs font-semibold text-warning">Pré-reserva · aguardando sinal</span>
                  )}
                  {r.status === "cancelada" && <span className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground">Cancelada</span>}
                  <span className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", PAYMENT_TONE[r.payment_status].chip)}>{PAYMENT_SHORT[r.payment_status]}</span>
                  {r.source === "importacao" && <span className="rounded-full bg-tint/[0.05] px-2.5 py-1 text-xs font-medium text-muted-foreground">Importada do PDF</span>}
                </div>
              </div>

              {r.conflicts > 0 && r.status !== "cancelada" && (
                <div className="flex items-start gap-2 rounded-2xl bg-destructive/10 px-4 py-3 text-[14px] text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Há mais {r.conflicts === 1 ? "uma reserva" : `${r.conflicts} reservas`} nesta data. Se esta não vale, use <b>Cancelar reserva</b> abaixo.</span>
                </div>
              )}

              {/* Valores */}
              <div className="surface grid grid-cols-3 gap-2 rounded-2xl p-4 text-[14px]">
                <div><p className="text-muted-foreground">Total</p><p className="tabular font-bold">{r.total_value == null ? "A definir" : brl(r.total_value)}</p></div>
                <div><p className="text-muted-foreground">Pago</p><p className="tabular font-bold">{brl(r.paid_total)}</p></div>
                <div><p className="text-muted-foreground">Falta</p><p className="tabular font-bold">{r.remaining == null ? "—" : brl(r.remaining)}</p></div>
                {r.status === "reservada" && (r.remaining ?? 0) > 0 && r.payment_status !== "nao_informado" && (() => {
                  const due = dueDate(r, settings);
                  const d = daysBetween(todayISO(), due);
                  return (
                    <p className={cn("col-span-3 text-[13px]", d < 0 ? "font-semibold text-destructive" : d <= 7 ? "text-warning" : "text-muted-foreground")}>
                      Restante até {dateBR(due)}{d < 0 ? ` · ${-d} ${-d === 1 ? "dia" : "dias"} de atraso` : d === 0 ? " · vence hoje" : ""}
                    </p>
                  );
                })()}
                {(r.addon_gas || r.addon_fliperama) && (
                  <p className="col-span-3 text-[13px] text-muted-foreground">Adicionais: {[r.addon_gas && "gás", r.addon_fliperama && "fliperama"].filter(Boolean).join(" e ")}</p>
                )}
                {r.notes && <p className="col-span-3 text-[13px] text-muted-foreground">{r.notes}</p>}
              </div>

              <div className="flex flex-wrap gap-2">
                {r.client_phone && (
                  <a href={`tel:+55${r.client_phone}`} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-tint/[0.05] px-4 text-[14px] font-medium hover:bg-tint/[0.09]">
                    <Phone className="h-4 w-4" /> {formatPhone(r.client_phone)}
                  </a>
                )}
                {wa && (
                  <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-success/12 px-4 text-[14px] font-semibold text-success hover:bg-success/20">
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </a>
                )}
              </div>

              {/* Contrato */}
              <section className="glass rounded-2xl p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 font-bold"><FileSignature className="h-4 w-4 text-gold-soft" /> Contrato</p>
                  {contract && <ContractStatusBadge c={contract} />}
                </div>
                {contract ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button onClick={() => setViewContract(true)} className="w-full"><Eye /> Abrir contrato</Button>
                    {contract.status !== "assinado" ? (
                      <>
                        {waContract && (
                          <Button asChild variant="outline" className="w-full">
                            <a href={waContract} target="_blank" rel="noreferrer"><MessageCircle /> Enviar pelo WhatsApp</a>
                          </Button>
                        )}
                        <Button variant="ghost" onClick={copyLink} className="w-full sm:col-span-2"><Copy /> Copiar link para assinatura</Button>
                      </>
                    ) : (
                      <Button variant="outline" onClick={copyLink} className="w-full"><Copy /> Copiar link</Button>
                    )}
                  </div>
                ) : r.status !== "cancelada" ? (
                  <Button onClick={makeContract} disabled={busy === "contract"} variant="outline" className="w-full">
                    {busy === "contract" ? <Loader2 className="animate-spin" /> : <FilePlus2 />} Gerar contrato do modelo
                  </Button>
                ) : (
                  <p className="text-[14px] text-muted-foreground">Reserva cancelada.</p>
                )}
              </section>

              {/* Comprovantes para conferir */}
              {pending.length > 0 && (
                <section className="rounded-2xl border border-warning/35 bg-warning/[0.07] p-4">
                  <p className="mb-3 flex items-center gap-2 font-bold text-warning"><ReceiptIcon className="h-4 w-4" /> Comprovante para conferir</p>
                  <div className="space-y-3">
                    {pending.map((x) => {
                      const fallback = r.paid_total > 0 ? r.remaining : deposit;
                      const suggested = x.ai_amount != null && x.ai_status !== "ilegivel" ? x.ai_amount : fallback;
                      const isReading = reading === x.id || x.ai_status === "lendo";
                      return (
                        <div key={x.id} className="rounded-2xl bg-background/50 p-3">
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
                              Confirmar{suggested ? ` ${brl(suggested)}` : ""}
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
                  <p className="mt-3 text-[12px] text-muted-foreground">A IA lê o comprovante e confere recebedor, valor, data e se o mesmo Pix já foi usado. Quem confirma é você.</p>
                </section>
              )}

              {/* Pagamentos */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <p className="label">Pagamentos</p>
                  {r.status !== "cancelada" && (
                    <button
                      onClick={() => setPayPreset({ reservationId: r.id, suggested: r.paid_total > 0 ? r.remaining : deposit, kind: r.paid_total > 0 ? "restante" : "sinal" })}
                      className="inline-flex items-center gap-1 text-[14px] font-semibold text-gold-soft"
                    >
                      <Plus className="h-4 w-4" /> Registrar
                    </button>
                  )}
                </div>
                {extras?.depositMethod === "dinheiro" && r.payment_status === "pendente" && r.status !== "cancelada" && (
                  <p className="mb-2 flex items-center gap-2 rounded-2xl border border-gold/30 bg-gold/[0.08] px-4 py-2.5 text-[13px] font-medium">
                    <Banknote className="h-4 w-4 shrink-0 text-gold-soft" /> O cliente escolheu pagar o sinal em dinheiro. Registre quando receber.
                  </p>
                )}
                <div className="space-y-2">
                  {(extras?.payments ?? []).map((p) => (
                    <div key={p.id} className="surface flex items-center gap-3 rounded-2xl px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="tabular font-semibold">{brl(p.amount)} <span className="font-normal text-muted-foreground">· {KIND[p.kind]}</span></p>
                        <p className="text-[13px] text-muted-foreground">{dateBR(p.paid_at)} · {METHOD[p.method]}</p>
                      </div>
                      {p.receipt_path && (
                        <button onClick={async () => { const u = await receiptUrl(p.receipt_path!); if (u) setPreview({ url: u, mime: p.receipt_path!.endsWith(".pdf") ? "application/pdf" : "image" }); }} className="grid h-9 w-9 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Ver comprovante">
                          <ImageIcon className="h-4 w-4 text-gold-soft" />
                        </button>
                      )}
                      <button onClick={() => removePayment(p.id)} disabled={busy === "pay-" + p.id} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Remover pagamento">
                        {busy === "pay-" + p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      </button>
                    </div>
                  ))}
                  {(extras?.payments ?? []).length === 0 && (
                    <p className="text-[14px] text-muted-foreground">
                      {r.payment_status === "nao_informado" ? "Pagamento não informado (reserva importada)." : "Nenhum pagamento registrado."}
                    </p>
                  )}
                </div>
              </section>

              {r.status !== "cancelada" && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Button variant="outline" onClick={() => setEditOpen(true)}><Pencil /> Editar</Button>
                  <Button variant="ghost" onClick={() => { setCancelReason(""); setCancelOpen(true); }} className="text-destructive hover:bg-destructive/10"><Ban /> Cancelar reserva</Button>
                </div>
              )}
              <button
                onClick={() => setDelTarget({ id: r.id, clientName: r.client_name, eventDate: r.event_date, eventDateEnd: r.event_date_end, contractNumber: contract?.number ?? null, paidTotal: Number(r.paid_total) || 0 })}
                className="mx-auto flex items-center gap-1.5 pt-1 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" /> Excluir reserva e contrato permanentemente
              </button>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ContractViewer contract={contract} clientName={r?.client_name} open={viewContract} onOpenChange={setViewContract} />
      <PaymentDialog preset={payPreset} onClose={() => setPayPreset(null)} onSaved={refresh} />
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
