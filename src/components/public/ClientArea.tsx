import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle, Banknote, CalendarDays, Check, ChevronDown, Clock, CreditCard, Download, FileText, Hourglass, Loader2,
  MapPin, MessageCircle, PartyPopper, QrCode, Receipt, UserRound,
} from "lucide-react";
import { Mark } from "@/components/brand/Logo";
import { MoneyInput } from "@/components/form/MoneyInput";
import { Button } from "@/components/ui/button";
import { ActionCard, DataRow, MapSheet } from "./PublicUI";
import { CashPanel, PixPanel } from "./PayPanels";
import { brl, dateBR, firstWord, periodLong, timeSlotLabel } from "@/lib/format";
import { moneyInput, parseMoney } from "@/lib/masks";
import { todayISO } from "@/lib/dates";
import { VENUE, whatsappLink } from "@/lib/venue";
import { rise, springSnappy, springSoft, tap } from "@/lib/motionPresets";
import { cn } from "@/lib/utils";
import type { PublicContract } from "@/lib/publicContract";

const KIND: Record<string, string> = { sinal: "Sinal", restante: "Restante", parcial: "Pagamento parcial", outro: "Pagamento" };
const METHOD: Record<string, string> = { pix: "Pix", dinheiro: "dinheiro", cartao: "cartão", transferencia: "transferência", outro: "outro" };

type AmountMode = "sinal" | "total" | "outro";

function Card({ icon: Icon, title, right, children, className }: {
  icon: React.ElementType; title: string; right?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <motion.section variants={rise} className={cn("glass overflow-hidden rounded-[26px]", className)}>
      <div className="flex items-center gap-3 px-5 pb-2 pt-5">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/12 text-gold-soft"><Icon className="h-[18px] w-[18px]" /></div>
        <h2 className="min-w-0 flex-1 font-display text-[19px] font-semibold leading-tight">{title}</h2>
        {right}
      </div>
      <div className="px-5 pb-5 pt-2">{children}</div>
    </motion.section>
  );
}

function Chip({ tone, children }: { tone: "success" | "warning" | "gold"; children: React.ReactNode }) {
  return (
    <span className={cn(
      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-bold",
      tone === "success" && "border-success/30 bg-success/10 text-success",
      tone === "warning" && "border-warning/30 bg-warning/10 text-warning",
      tone === "gold" && "border-gold/35 bg-gold/10 text-gold-soft",
    )}>
      {children}
    </span>
  );
}

/**
 * Área do cliente: aparece no link do contrato depois de assinar e pagar
 * (mesmo que o pagamento ainda esteja em conferência). Mostra o evento, o
 * financeiro com histórico, e deixa pagar o restante — tudo ou parte — no Pix
 * ou em dinheiro.
 */
export function ClientArea({
  c, token, onRefetch, holdText, onPdf, pdfBusy, onReadContract,
}: {
  c: PublicContract;
  token: string;
  onRefetch: () => void;
  holdText: string | null;
  onPdf: () => void;
  pdfBusy: boolean;
  onReadContract: () => void;
}) {
  const r = c.reservation;
  const payments = c.payments ?? [];
  const receipts = c.receipts ?? [];
  const number = String(c.number).padStart(4, "0");
  const total = r.total_value;
  const paid = Number(r.paid_total ?? 0);
  const remaining = total != null ? Math.max(Math.round((total - paid) * 100) / 100, 0) : null;
  const dueDeposit = r.deposit_value != null ? Math.max(Math.round((r.deposit_value - paid) * 100) / 100, 0) : 0;
  const confirmed = r.payment_status === "sinal_pago" || r.payment_status === "pago";
  const pending = receipts.filter((x) => x.status === "pendente");
  const refused = receipts.filter((x) => x.status === "recusado");
  const pendingAmount = pending.reduce((s, x) => s + (x.amount ?? 0), 0);
  const cashDeposit = !confirmed && r.deposit_method === "dinheiro" && dueDeposit > 0 && pending.length === 0;
  const allPaid = total != null && remaining === 0;

  const slotText = r.kind === "diaria" ? timeSlotLabel(r.time_slot) : r.kind === "natal" ? "Pacote de Natal" : "Pacote de Ano Novo";
  const dateLongText = useMemo(() => {
    const d = new Date(r.event_date + "T12:00:00");
    const s = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }, [r.event_date]);
  const daysLeft = Math.round((new Date(r.event_date + "T12:00:00").getTime() - new Date(todayISO() + "T12:00:00").getTime()) / 86_400_000);

  // Pagamento
  const canPayDeposit = !confirmed && dueDeposit > 0 && pending.length === 0;
  const [open, setOpen] = useState(!confirmed && pending.length === 0 && !cashDeposit);
  const [mode, setMode] = useState<AmountMode>(canPayDeposit ? "sinal" : "total");
  const [custom, setCustom] = useState("");
  const [method, setMethod] = useState<"pix" | "dinheiro" | null>(null);
  const [mapOpen, setMapOpen] = useState(false);

  const customValue = parseMoney(custom) ?? 0;
  const amount = mode === "sinal" ? dueDeposit : mode === "total" ? remaining ?? 0 : customValue;
  const customError = mode === "outro" && custom
    ? customValue < 1 ? "Valor mínimo de R$ 1,00." : remaining != null && customValue > remaining ? `O máximo é ${brl(remaining)}.` : null
    : null;
  const amountOk = amount > 0 && !customError && (remaining == null || amount <= remaining + 0.001);
  const leftAfter = remaining != null && amountOk ? Math.max(remaining - amount, 0) : null;

  const cashMsg = (v: number) =>
    `Olá! Sou ${c.client_name}, contrato nº ${number} (${dateBR(r.event_date)}, ${slotText}). Quero pagar ${brl(v)} em dinheiro` +
    (remaining != null && v < remaining - 0.001 ? ` — o restante de ${brl(remaining - v)} fica para depois` : "") +
    ". Como combinamos a entrega?";

  const payChip = r.payment_status === "pago" || allPaid
    ? <Chip tone="success"><Check className="h-3.5 w-3.5" strokeWidth={3} /> Tudo pago</Chip>
    : confirmed ? <Chip tone="success"><Check className="h-3.5 w-3.5" strokeWidth={3} /> Sinal pago</Chip>
    : pending.length > 0 ? <Chip tone="warning"><Clock className="h-3.5 w-3.5" /> Pagamento em análise</Chip>
    : cashDeposit ? <Chip tone="warning"><Banknote className="h-3.5 w-3.5" /> Sinal em dinheiro a combinar</Chip>
    : r.payment_status === "nao_informado" ? null
    : <Chip tone="warning"><AlertCircle className="h-3.5 w-3.5" /> Sinal pendente</Chip>;

  const amountOptions: { id: AmountMode; label: string; value: string }[] = [
    ...(canPayDeposit ? [{ id: "sinal" as const, label: `Só o sinal (${Number(r.deposit_percent)}%)`, value: brl(dueDeposit) }] : []),
    { id: "total", label: "Tudo que falta", value: brl(remaining) },
    { id: "outro", label: "Outro valor", value: "Você escolhe" },
  ];

  return (
    <>
      {/* Boas-vindas */}
      <motion.div variants={rise} className="mb-6 pt-2 text-center">
        <motion.div
          initial={{ scale: 0.6, rotate: -8, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ ...springSoft, delay: 0.05 }}
          className="glass-gold mx-auto mb-4 grid h-16 w-16 place-items-center rounded-[22px] shadow-[0_18px_40px_-20px_rgb(160_122_38/0.8)]"
        >
          <Mark className="h-9 w-auto opacity-85 [filter:brightness(0.25)]" />
        </motion.div>
        <h1 className="font-display text-[30px] font-semibold leading-tight">Olá, {firstWord(c.client_name)}!</h1>
        <p className="mt-1 text-[14.5px] text-muted-foreground">Aqui estão todos os detalhes do seu evento.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Chip tone="success"><Check className="h-3.5 w-3.5" strokeWidth={3} /> Contrato assinado</Chip>
          {payChip}
        </div>
      </motion.div>

      <div className="space-y-4">
        {/* Prazo da data separada (só enquanto o sinal não chegou nem foi enviado) */}
        {holdText && !confirmed && pending.length === 0 && (
          <motion.div variants={rise} className="flex items-center gap-3 rounded-[22px] border border-warning/30 bg-warning/[0.07] px-4 py-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-warning/15 text-warning"><Hourglass className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1 text-[13px]">
              <p className="font-bold text-foreground">Data separada para você</p>
              <p className="text-muted-foreground">Pague o sinal antes do prazo para garantir.</p>
            </div>
            <p className="tabular font-display text-[20px] font-semibold text-warning">{holdText}</p>
          </motion.div>
        )}

        {/* Sinal em dinheiro escolhido e ainda não entregue */}
        {cashDeposit && (
          <motion.div variants={rise}>
            <CashPanel
              title="Sinal em dinheiro"
              amount={dueDeposit}
              message={cashMsg(dueDeposit)}
              note="Prefere pagar no Pix? Use “Pagar o sinal” logo abaixo."
            />
          </motion.div>
        )}

        {/* Evento */}
        <Card
          icon={CalendarDays}
          title="Seu evento"
          right={daysLeft > 0 ? <span className="shrink-0 rounded-full bg-gold/12 px-2.5 py-1 text-[12px] font-bold text-gold-soft">{daysLeft === 1 ? "É amanhã!" : `Faltam ${daysLeft} dias`}</span> : daysLeft === 0 ? <span className="shrink-0 rounded-full bg-success/12 px-2.5 py-1 text-[12px] font-bold text-success">É hoje!</span> : null}
        >
          <div className="divide-y divide-border/60">
            {([
              [r.event_date_end && r.kind === "diaria" ? "Datas" : "Data", r.kind === "diaria" ? (r.event_date_end ? periodLong(r.event_date, r.event_date_end) : dateLongText) : `${dateBR(r.event_date)} e ${dateBR(r.event_date_end ?? r.event_date)}`],
              ["Horário", slotText],
              ["Convidados", `até ${c.capacity ?? 100} pessoas`],
              ...(r.addon_gas || r.addon_fliperama ? [["Adicionais", [r.addon_gas && "Gás do fogão", r.addon_fliperama && "Fliperama"].filter(Boolean).join(" e ")]] : []),
              ["Contrato", `nº ${number}`],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 py-2.5 text-[14px] first:pt-0 last:pb-0">
                <span className="text-muted-foreground">{k}</span>
                <span className="text-right font-semibold">{v}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* Financeiro */}
        <Card icon={CreditCard} title="Financeiro">
          {total == null ? (
            <p className="text-[14px] text-muted-foreground">O valor deste pacote é combinado com a gente pelo WhatsApp.</p>
          ) : (
            <>
              <div className="space-y-2.5">
                <DataRow label="Valor total" value={brl(total)} />
                <DataRow label={`Sinal (${Number(r.deposit_percent)}%)`} value={brl(r.deposit_value)} />
                <DataRow label="Total pago" value={<span className="text-success">{brl(paid)}</span>} />
                {pending.length > 0 && <DataRow label="Em análise" value={<span className="text-warning">{pendingAmount > 0 ? brl(pendingAmount) : `${pending.length} comprovante${pending.length > 1 ? "s" : ""}`}</span>} />}
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-tint/[0.07]">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-gold to-gold-deep"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, Math.round((paid / total) * 100))}%` }}
                  transition={{ ...springSoft, delay: 0.2 }}
                />
              </div>
              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <p className="text-[13px] text-muted-foreground">Valor restante</p>
                  {r.remaining_due_date && remaining! > 0 && <p className="text-[12px] text-muted-foreground">pagar até {dateBR(r.remaining_due_date)}</p>}
                </div>
                <p className={cn("font-display text-[30px] font-semibold leading-none tabular", allPaid && "text-success")}>{allPaid ? "Quitado" : brl(remaining)}</p>
              </div>

              {(payments.length > 0 || receipts.length > 0) && (
                <div className="mt-5 border-t border-border/70 pt-4">
                  <p className="label mb-2.5">Histórico de pagamentos</p>
                  <div className="space-y-2">
                    {payments.map((p, i) => (
                      <motion.div key={i} variants={rise} className="flex items-center gap-3 rounded-2xl bg-tint/[0.04] px-3.5 py-2.5">
                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-success/12 text-success"><Check className="h-4 w-4" strokeWidth={3} /></div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-semibold">{KIND[p.kind] ?? "Pagamento"} via {METHOD[p.method] ?? p.method}</p>
                          <p className="text-[12px] text-muted-foreground">{dateBR(p.paid_at)}</p>
                        </div>
                        <p className="tabular text-[14px] font-bold text-success">{brl(p.amount)}</p>
                      </motion.div>
                    ))}
                    {pending.map((x, i) => (
                      <div key={"p" + i} className="flex items-center gap-3 rounded-2xl border border-warning/25 bg-warning/[0.06] px-3.5 py-2.5">
                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning"><Clock className="h-4 w-4" /></div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-semibold">Comprovante em análise</p>
                          <p className="text-[12px] text-muted-foreground">enviado {new Date(x.created_at).toLocaleDateString("pt-BR")}</p>
                        </div>
                        <p className="tabular text-[14px] font-bold text-warning">{x.amount != null ? brl(x.amount) : "—"}</p>
                      </div>
                    ))}
                    {refused.slice(0, 2).map((x, i) => (
                      <div key={"r" + i} className="flex items-center gap-3 rounded-2xl border border-destructive/20 bg-destructive/[0.05] px-3.5 py-2.5">
                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive"><AlertCircle className="h-4 w-4" /></div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-semibold">Comprovante não confirmado</p>
                          <p className="text-[12px] text-muted-foreground">enviado {new Date(x.created_at).toLocaleDateString("pt-BR")} · fale com a gente</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </Card>

        {/* Pagar (tudo ou parte) */}
        {remaining != null && remaining > 0 && (
          <motion.section variants={rise} className="glass overflow-hidden rounded-[26px]">
            <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-5 py-4 text-left">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/12 text-gold-soft"><Receipt className="h-[18px] w-[18px]" /></div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[19px] font-semibold leading-tight">{canPayDeposit ? "Pagar o sinal" : "Pagar valor restante"}</p>
                <p className="tabular text-[13.5px] font-bold text-gold-soft">{brl(canPayDeposit ? dueDeposit : remaining)}</p>
              </div>
              <motion.span animate={{ rotate: open ? 180 : 0 }} transition={springSnappy}><ChevronDown className="h-5 w-5 text-muted-foreground" /></motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open && (
                <motion.div
                  key="pagar"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={springSoft}
                  className="overflow-hidden"
                >
                  <div className="border-t border-border/70 px-5 pb-5 pt-4">
                    <p className="label mb-2.5">Quanto você quer pagar?</p>
                    <div className={cn("grid gap-2", amountOptions.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
                      {amountOptions.map((o) => {
                        const on = mode === o.id;
                        return (
                          <motion.button
                            key={o.id}
                            whileTap={tap}
                            onClick={() => { setMode(o.id); if (o.id === "outro" && !custom && remaining) setCustom(""); }}
                            className={cn("relative rounded-2xl border px-3 py-3 text-left duration-200", on ? "border-gold/60 text-ink" : "border-border bg-tint/[0.03] hover:border-gold/40")}
                          >
                            {on && <motion.span layoutId="valor-pagar" className="glass-gold absolute inset-0 z-0 rounded-2xl" transition={springSnappy} />}
                            <span className={cn("relative z-10 block text-[12px] font-semibold leading-tight", on ? "text-ink/75" : "text-muted-foreground")}>{o.label}</span>
                            <span className="relative z-10 mt-1 block tabular text-[14.5px] font-bold leading-tight">{o.value}</span>
                          </motion.button>
                        );
                      })}
                    </div>

                    <AnimatePresence initial={false}>
                      {mode === "outro" && (
                        <motion.div key="outro" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={springSoft} className="overflow-hidden">
                          <div className="pt-3">
                            <MoneyInput value={custom} onChange={setCustom} autoFocus placeholder={moneyInput(Math.min(remaining, 100))} className="h-14 text-[18px] font-bold" />
                            <p className={cn("mt-1.5 text-[12.5px]", customError ? "text-destructive" : "text-muted-foreground")}>
                              {customError ?? (leftAfter != null && customValue > 0 ? `Fica em aberto: ${brl(leftAfter)}` : `Digite quanto quer pagar agora (até ${brl(remaining)}).`)}
                            </p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <p className="label mb-2.5 mt-5">Forma de pagamento</p>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        { id: "pix", icon: QrCode, title: "Pix", text: "QR Code na hora" },
                        { id: "dinheiro", icon: Banknote, title: "Dinheiro", text: "Combinar no WhatsApp" },
                      ] as const).map((m) => {
                        const on = method === m.id;
                        return (
                          <motion.button
                            key={m.id}
                            whileTap={tap}
                            disabled={!amountOk}
                            onClick={() => setMethod(m.id)}
                            className={cn("flex items-center gap-3 rounded-2xl border p-3 text-left duration-200 disabled:opacity-50", on ? "border-gold/60 bg-gold/[0.08]" : "border-border bg-tint/[0.03] hover:border-gold/40")}
                          >
                            <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", m.id === "pix" ? "bg-success/12 text-success" : "bg-gold/14 text-gold-soft")}><m.icon className="h-5 w-5" /></div>
                            <div className="min-w-0">
                              <p className="text-[15px] font-bold leading-tight">{m.title}</p>
                              <p className="text-[12px] leading-tight text-muted-foreground">{m.text}</p>
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>

                  <AnimatePresence initial={false} mode="popLayout">
                    {method && amountOk && (
                      <motion.div
                        key={method}
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8, transition: { duration: 0.12 } }}
                        transition={springSoft}
                        className="border-t border-border/70"
                      >
                        {method === "pix" ? (
                          <PixPanel framed={false} title="Pix" amount={amount} pix={c.pix} number={c.number} token={token} txSuffix={mode === "sinal" ? "S" : "P"} onSent={() => { setOpen(false); setMethod(null); onRefetch(); }} />
                        ) : (
                          <CashPanel framed={false} title="Dinheiro" amount={amount} message={cashMsg(amount)} />
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.section>
        )}

        {allPaid && (
          <motion.div variants={rise} className="flex items-center gap-3 rounded-[22px] border border-success/30 bg-success/[0.07] px-4 py-3.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-success/15 text-success"><PartyPopper className="h-5 w-5" /></div>
            <p className="text-[14px]"><span className="font-bold">Tudo pago!</span> <span className="text-muted-foreground">Agora é só aproveitar a festa.</span></p>
          </motion.div>
        )}

        {/* Contrato */}
        <Card icon={FileText} title="Seu contrato">
          {c.signature_png && (
            <div className="mb-4 flex items-center gap-3 rounded-[18px] border border-border/70 p-3">
              <img src={c.signature_png} alt="Rubrica" className="h-12 w-auto max-w-[110px] rounded-lg bg-white p-1" />
              <div className="min-w-0 text-[12.5px]">
                <p className="truncate font-semibold">Assinado por {c.signer_name}</p>
                <p className="text-muted-foreground">{c.signed_at && new Date(c.signed_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</p>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={onPdf} disabled={pdfBusy} className="h-12">{pdfBusy ? <Loader2 className="animate-spin" /> : <Download />} Baixar PDF</Button>
            <Button onClick={onReadContract} variant="outline" className="h-12"><FileText /> Ler contrato</Button>
          </div>
        </Card>

        {/* Dados */}
        <Card icon={UserRound} title="Seus dados">
          <div className="divide-y divide-border/60">
            {([
              ["Nome", c.client_name],
              ["CPF", c.client_cpf],
              ["Telefone", c.client_phone],
              ["E-mail", c.client_email],
            ] as [string, string | null][]).filter(([, v]) => !!v).map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 py-2.5 text-[14px] first:pt-0 last:pb-0">
                <span className="text-muted-foreground">{k}</span>
                <span className="min-w-0 break-words text-right font-semibold">{v}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-muted-foreground">Algum dado errado? Fale com a gente para corrigir.</p>
        </Card>

        <ActionCard icon={MapPin} title="Onde fica o espaço" text="Botafogo, Justinópolis · toque para ver o mapa" onClick={() => setMapOpen(true)} />
        <ActionCard icon={MessageCircle} title="Falar com o Espaço Maljj" text={`WhatsApp ${VENUE.whatsappLabel}`} href={whatsappLink(`Olá! Sou ${c.client_name}, contrato nº ${number} (${dateBR(r.event_date)}).`)} />
      </div>

      <MapSheet open={mapOpen} onOpenChange={setMapOpen} />
    </>
  );
}
