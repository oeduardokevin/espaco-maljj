import { useEffect, useMemo, useRef, useState } from "react";
import { track } from "@/lib/track";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle, ArrowLeft, Banknote, Check, ChevronRight, Download, FileText, Hourglass, Loader2, MessageCircle, PenLine, QrCode, ShieldCheck, Star, X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PublicShell } from "@/components/public/PublicShell";
import { BottomBar, DataRow, StepHeading } from "@/components/public/PublicUI";
import { ContractBody } from "@/components/contract/ContractBody";
import { SignaturePad, type SignaturePadHandle } from "@/components/SignaturePad";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { downloadContractPdf } from "@/lib/contractPdf";
import { brl, dateBR, periodShort, timeSlotLabel } from "@/lib/format";
import { VENUE, whatsappLink } from "@/lib/venue";
import { venueRules } from "@/lib/venueContent";
import { rise, springBouncy, springSnappy, springSoft, stepVariants, tap } from "@/lib/motionPresets";
import { cn } from "@/lib/utils";
import type { PublicContract } from "@/lib/publicContract";
import { ClientArea } from "@/components/public/ClientArea";
import { googleWriteReviewUrl } from "@/lib/google";
import { PixPanel } from "@/components/public/PayPanels";

type Phase = "leitura" | "pagamento" | "concluido" | "cancelado" | "expirado";
const STEPS = ["Leitura", "Aceite", "Assinatura", "Pagamento", "Concluído"];

function useCountdown(until: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  if (!until) return null;
  const ms = new Date(until).getTime() - now;
  if (ms <= 0) return { expired: true, text: "00:00:00" };
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000), s = Math.floor((ms % 60_000) / 1000);
  return { expired: false, text: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` };
}

/** Indicador numerado das 5 etapas (Leitura → Concluído) com barra que enche. */
function ContractStepper({ current }: { current: number }) {
  return (
    <div className="mb-6">
      <div className="flex items-center">
        {STEPS.map((label, i) => {
          const n = i + 1;
          const done = current > n, active = current === n;
          return (
            <div key={label} className="flex flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center">
                <motion.div
                  animate={{ scale: active ? 1.08 : 1 }}
                  transition={springBouncy}
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-full text-[12px] font-bold duration-300",
                    done || active ? "glass-gold text-ink" : "bg-tint/[0.07] text-muted-foreground",
                  )}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {done ? (
                      <motion.span key="ok" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={springSnappy}><Check className="h-4 w-4" strokeWidth={3} /></motion.span>
                    ) : (
                      <motion.span key="n" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>{n}</motion.span>
                    )}
                  </AnimatePresence>
                </motion.div>
                <span className={cn("mt-1.5 hidden text-[10.5px] font-semibold min-[420px]:block", done || active ? "text-gold-soft" : "text-muted-foreground")}>{label}</span>
              </div>
              {i < STEPS.length - 1 && (
                <div className="mx-1.5 h-[3px] flex-1 overflow-hidden rounded-full bg-tint/[0.08] min-[420px]:-mt-5">
                  <motion.div className="h-full origin-left bg-gradient-to-r from-gold to-gold-deep" initial={false} animate={{ scaleX: current > n ? 1 : 0 }} transition={springSoft} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Check desenhado (círculo + traço) para os momentos de sucesso. */
function SuccessMark({ tone = "success" }: { tone?: "success" | "gold" }) {
  return (
    <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springBouncy} className="relative mx-auto mb-4 h-20 w-20">
      <motion.span
        className={cn("absolute inset-0 rounded-full", tone === "success" ? "bg-success/15" : "bg-gold/20")}
        initial={{ scale: 0.4, opacity: 0.9 }}
        animate={{ scale: [1, 1.35, 1], opacity: [0.9, 0, 0.9] }}
        transition={{ duration: 1.6, delay: 0.35, ease: "easeOut" }}
      />
      <span className={cn("absolute inset-0 rounded-full", tone === "success" ? "bg-success/15" : "bg-gold/20")} />
      <svg viewBox="0 0 52 52" className={cn("relative h-20 w-20", tone === "success" ? "text-success" : "text-gold-soft")}>
        <motion.path d="M15 27 l8 8 l15 -17" fill="none" stroke="currentColor" strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, delay: 0.25, ease: [0.65, 0, 0.35, 1] }} />
      </svg>
    </motion.div>
  );
}

export default function ContractPage() {
  const { token = "" } = useParams();
  const { data: c, isLoading, refetch } = useQuery({
    queryKey: ["public-contract", token],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("public_get_contract", { p_token: token });
      if (error) throw error;
      return data as PublicContract | null;
    },
    refetchOnWindowFocus: true,
  });

  const pad = useRef<SignaturePadHandle>(null);
  const [padEmpty, setPadEmpty] = useState(true);
  const [signing, setSigning] = useState(false);
  const [checked, setChecked] = useState<boolean[]>([]);
  const [method, setMethod] = useState<"pix" | "dinheiro" | null>(null);
  const [methodInit, setMethodInit] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [fullOpen, setFullOpen] = useState(false);
  const [dir, setDir] = useState(1);
  const signRef = useRef<HTMLDivElement>(null);

  const r = c?.reservation;
  const opened = useRef(false);
  useEffect(() => {
    if (!c || opened.current) return;
    opened.current = true;
    track("contrato_aberto", c.status, { token });
  }, [c, token]);
  useEffect(() => { if (r && !methodInit) { setMethod(r.deposit_method); setMethodInit(true); } }, [r, methodInit]);

  const rules = useMemo(
    () => (r ? venueRules({
      capacity: c?.capacity ?? 100,
      slot: r.kind === "diaria" ? timeSlotLabel(r.time_slot) : "o combinado no pacote",
      depositPercent: Number(r.deposit_percent),
      dueDate: r.remaining_due_date ? dateBR(r.remaining_due_date, { day: "numeric", month: "long", year: "numeric" }) : null,
    }) : []),
    [r, c?.capacity],
  );
  useEffect(() => { if (rules.length && checked.length !== rules.length) setChecked(rules.map(() => false)); }, [rules, checked.length]);
  const allChecked = checked.length > 0 && checked.every(Boolean);

  const due = r ? Math.max(0, (r.deposit_value ?? 0) - (r.paid_total ?? 0)) : 0;
  const countdown = useCountdown(r?.status === "pre_reserva" ? r.hold_until : null);

  // Etapa atual a partir dos dados (o link pode ser reaberto a qualquer momento).
  const signed = c?.status === "assinado";
  const confirmed = r?.payment_status === "sinal_pago" || r?.payment_status === "pago";
  const phase: Phase | null = !c || !r ? null
    : c.status === "cancelado" || r.status === "cancelada" ? "cancelado"
    : !signed ? (countdown?.expired ? "expirado" : "leitura")
    : confirmed || r.payment_status === "nao_informado" || due <= 0 || r.receipts_pending > 0 || r.deposit_method === "dinheiro" ? "concluido"
    : countdown?.expired ? "expirado"
    : "pagamento";
  const stepNum = phase === "leitura" ? (!allChecked ? 1 : padEmpty ? 2 : 3) : phase === "pagamento" ? 4 : phase === "concluido" ? 5 : 1;

  const prevPhase = useRef<Phase | null>(null);
  useEffect(() => {
    if (!phase) return;
    const order: Phase[] = ["leitura", "pagamento", "concluido"];
    if (prevPhase.current) setDir(order.indexOf(phase) >= order.indexOf(prevPhase.current) ? 1 : -1);
    if (prevPhase.current && prevPhase.current !== phase) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    prevPhase.current = phase;
  }, [phase]);

  // Todas as regras aceitas → a assinatura aparece logo abaixo e a tela desce até ela.
  const wasAll = useRef(false);
  useEffect(() => {
    if (allChecked && !wasAll.current) setTimeout(() => signRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 260);
    wasAll.current = allChecked;
  }, [allChecked]);

  async function sign() {
    if (!c) return;
    if (!allChecked) return toast("Marque todas as regras para assinar.");
    if (!pad.current || pad.current.isEmpty()) {
      signRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return toast.error("Faça sua rubrica no quadro.");
    }
    setSigning(true);
    // Quem assina é o titular do contrato (mesmo nome e CPF da reserva).
    const { error } = await supabase.rpc("public_sign_contract", { p_token: token, p_signer_name: c.client_name, p_signature_png: pad.current.toDataURL() });
    setSigning(false);
    if (error) return toast.error(error.message);
    toast.success("Contrato assinado!");
    track("contrato_assinado", undefined, { token });
    await refetch();
  }

  function choose(m: "pix" | "dinheiro") {
    setDir(1);
    setMethod(m);
    track("pagamento", m, { token });
    supabase.rpc("public_choose_payment", { p_token: token, p_method: m }).then(({ error }) => {
      if (error) console.warn(error.message);
      if (m === "dinheiro") refetch(); // dinheiro → vai direto para a área do cliente
    });
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }

  async function pdf() {
    if (!c) return;
    setPdfBusy(true);
    try {
      await downloadContractPdf({ number: c.number, body: c.body, token, signed_at: c.signed_at, signer_name: c.signer_name, signer_cpf: c.client_cpf, signature_png: c.signature_png, signer_ip: c.signer_ip }, c.client_name);
    } catch { toast.error("Não foi possível gerar o PDF."); }
    finally { setPdfBusy(false); }
  }

  if (isLoading) {
    return (
      <PublicShell subtitle="Assinatura de contrato">
        <div className="flex flex-col items-center justify-center gap-3 py-24">
          <Loader2 className="h-9 w-9 animate-spin text-gold-soft" />
          <p className="text-[14px] text-muted-foreground">Carregando contrato…</p>
        </div>
      </PublicShell>
    );
  }
  if (!c || !r || !phase) {
    return (
      <PublicShell subtitle="Assinatura de contrato">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={springSoft} className="glass mt-6 rounded-[26px] p-8 text-center">
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-destructive/10"><AlertTriangle className="h-7 w-7 text-destructive" /></div>
          <p className="font-display text-[22px] font-semibold">Contrato não encontrado</p>
          <p className="mt-1 text-[14px] text-muted-foreground">Confira o link ou fale com a gente pelo WhatsApp {VENUE.whatsappLabel}.</p>
        </motion.div>
      </PublicShell>
    );
  }

  const number = String(c.number).padStart(4, "0");
  const dateText = r.kind === "diaria" ? periodShort(r.event_date, r.event_date_end) : `${dateBR(r.event_date)} e ${dateBR(r.event_date_end ?? r.event_date)}`;
  const slotText = r.kind === "diaria" ? timeSlotLabel(r.time_slot) : r.kind === "natal" ? "Pacote de Natal" : "Pacote de Ano Novo";
  const holdNote = countdown && !countdown.expired && (
    <motion.div variants={rise} className="mb-4 flex items-center gap-3 rounded-[22px] border border-warning/30 bg-warning/[0.07] px-4 py-3">
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-warning/15 text-warning"><Hourglass className="h-5 w-5" /></div>
      <div className="min-w-0 flex-1 text-[13px]">
        <p className="font-bold text-foreground">Data separada para você</p>
        <p className="text-muted-foreground">{signed ? "Pague o sinal" : "Assine e pague o sinal"} antes do prazo para garantir.</p>
      </div>
      <p className="tabular font-display text-[20px] font-semibold text-warning">{countdown.text}</p>
    </motion.div>
  );

  return (
    <PublicShell subtitle={phase === "concluido" ? "Área do cliente" : `Contrato nº ${number}`} whatsText={`Olá! Tenho uma dúvida sobre o contrato nº ${number} (${dateBR(r.event_date)}).`}>
      {phase !== "cancelado" && phase !== "expirado" && phase !== "concluido" && <ContractStepper current={stepNum} />}

      <motion.section key={phase + (phase === "pagamento" ? method ?? "escolha" : "")} custom={dir} variants={stepVariants} initial="enter" animate="center">
          {/* ── CANCELADO / EXPIRADO ─────────────────────────────── */}
          {(phase === "cancelado" || phase === "expirado") && (
            <motion.div variants={rise} className="glass mt-2 rounded-[26px] p-8 text-center">
              <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-destructive/10">
                {phase === "expirado" ? <Hourglass className="h-7 w-7 text-destructive" /> : <X className="h-7 w-7 text-destructive" />}
              </div>
              <p className="font-display text-[24px] font-semibold">{phase === "expirado" ? "Prazo encerrado" : "Reserva cancelada"}</p>
              <p className="mx-auto mt-1.5 max-w-[32ch] text-[14px] text-muted-foreground">
                {phase === "expirado"
                  ? "O prazo para assinar e pagar o sinal terminou e a data pode ter sido liberada. Fale com a gente para ver se ainda está livre."
                  : "Esta reserva foi cancelada. Para remarcar, fale com a gente."}
              </p>
              <Button asChild size="lg" className="mt-5 w-full"><a href={whatsappLink(`Olá! Sobre o contrato nº ${number} (${dateBR(r.event_date)}).`)} target="_blank" rel="noreferrer"><MessageCircle /> Falar no WhatsApp</a></Button>
            </motion.div>
          )}

          {/* ── 1-2. LEITURA E ACEITE ────────────────────────────── */}
          {phase === "leitura" && (
            <>
              {holdNote}
              <motion.div variants={rise} className="glass mb-6 overflow-hidden rounded-[26px]">
                <div className="flex items-center gap-2 border-b border-border/70 bg-gold/[0.07] px-5 py-3">
                  <FileText className="h-4 w-4 text-gold-soft" />
                  <span className="text-[13.5px] font-bold text-gold-soft">Contrato de locação · {VENUE.name}</span>
                  <span className="ml-auto text-[12px] font-semibold text-muted-foreground">nº {number}</span>
                </div>
                <div className="space-y-2.5 p-5">
                  <DataRow label="Locatário(a)" value={c.client_name} />
                  <DataRow label="CPF" value={c.client_cpf} />
                  <DataRow label="Data" value={dateText} />
                  <DataRow label="Horário" value={slotText} />
                  {(r.addon_gas || r.addon_fliperama) && <DataRow label="Adicionais" value={[r.addon_gas && "Gás", r.addon_fliperama && "Fliperama"].filter(Boolean).join(" e ")} />}
                  <div className="hairline !my-3" />
                  <DataRow label="Valor total" value={brl(r.total_value)} strong />
                  <DataRow label={`Sinal (${Number(r.deposit_percent)}%)`} value={brl(r.deposit_value)} accent />
                  <DataRow label="Restante" value={brl(r.total_value != null && r.deposit_value != null ? r.total_value - r.deposit_value : null)} />
                  {r.remaining_due_date && <DataRow label="Pagar o restante até" value={dateBR(r.remaining_due_date)} />}
                </div>
              </motion.div>

              <motion.div variants={rise} className="mb-3 flex items-end justify-between gap-3">
                <h2 className="font-display text-[22px] font-semibold leading-tight">Como funciona o {VENUE.name}</h2>
                <span className="tabular shrink-0 rounded-full bg-gold/12 px-2.5 py-1 text-[12px] font-bold text-gold-soft">{checked.filter(Boolean).length}/{rules.length}</span>
              </motion.div>
              <div className="space-y-2.5">
                {rules.map((rule, i) => {
                  const on = !!checked[i];
                  const toggle = () => setChecked((arr) => arr.map((v, j) => (j === i ? !v : v)));
                  return (
                    <motion.div
                      key={rule.title}
                      variants={rise}
                      role="checkbox"
                      aria-checked={on}
                      tabIndex={0}
                      onClick={toggle}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }}
                      whileTap={{ scale: 0.985 }}
                      className={cn("cursor-pointer rounded-[22px] border p-4 outline-none duration-300 focus-visible:ring-2 focus-visible:ring-gold/50", on ? "border-gold/50 bg-gold/[0.07] shadow-[0_8px_24px_-16px_rgb(160_122_38/0.6)]" : "surface")}
                    >
                      <div className="flex items-start gap-3">
                        <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl duration-300", on ? "bg-gold text-ink" : "bg-gold/12 text-gold-soft")}><rule.icon className="h-[18px] w-[18px]" /></div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[14.5px] font-bold">{rule.title}</p>
                          <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{rule.text}</p>
                        </div>
                      </div>
                      <div className="ml-[52px] mt-3 flex items-center gap-2.5">
                        <span className={cn("grid h-[22px] w-[22px] place-items-center rounded-[7px] border-2 duration-200", on ? "border-gold bg-gold text-ink" : "border-border bg-background/60")}>
                          <AnimatePresence>{on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={springSnappy}><Check className="h-3.5 w-3.5" strokeWidth={3.5} /></motion.span>}</AnimatePresence>
                        </span>
                        <span className={cn("text-[12.5px] font-medium", on ? "text-gold-soft" : "text-muted-foreground")}>Li e concordo com esta regra</span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>

              <motion.button variants={rise} whileTap={tap} onClick={() => setFullOpen(true)} className="surface mt-4 flex w-full items-center gap-3.5 rounded-[22px] p-4 text-left hover:border-gold/40">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold/12 text-gold-soft"><FileText className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold">Ler o contrato completo</p>
                  <p className="text-[13px] text-muted-foreground">Todas as cláusulas, com download em PDF</p>
                </div>
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </motion.button>

              {/* ── 3. ASSINATURA (aparece logo abaixo quando todas as regras são aceitas) */}
              <AnimatePresence initial={false}>
                {allChecked && (
                  <motion.div
                    key="assinatura"
                    ref={signRef}
                    initial={{ opacity: 0, y: 24, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 12, transition: { duration: 0.15 } }}
                    transition={springSoft}
                    className="glass mt-6 scroll-mt-28 rounded-[26px] p-5"
                  >
                    <div className="mb-3 flex items-center gap-3">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/12 text-gold-soft"><PenLine className="h-[18px] w-[18px]" /></div>
                      <div className="min-w-0">
                        <p className="font-display text-[19px] font-semibold leading-tight">Assine o contrato</p>
                        <p className="truncate text-[13px] text-muted-foreground">{c.client_name} · CPF {c.client_cpf}</p>
                      </div>
                    </div>
                    <SignaturePad ref={pad} onChange={setPadEmpty} />
                    <div className="mt-4 flex items-start gap-3 rounded-2xl border border-gold/25 bg-gold/[0.06] p-3.5">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold-soft" />
                      <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                        Ao assinar, você declara que leu, entendeu e aceita todas as cláusulas do contrato de locação do {VENUE.name}. Registramos a data, a hora e o IP da assinatura.
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}

          {/* ── 4. PAGAMENTO: escolha ────────────────────────────── */}
          {phase === "pagamento" && !method && (
            <>
              <motion.div variants={rise} className="mb-4 rounded-[26px] border border-success/30 bg-success/[0.07] p-5 text-center">
                <SuccessMark />
                <p className="font-display text-[24px] font-semibold">Contrato assinado!</p>
                <p className="mt-1 text-[14px] text-muted-foreground">Agora só falta o sinal para garantir a sua data.</p>
              </motion.div>
              {holdNote}
              <motion.div variants={rise} className="glass-gold mb-6 rounded-[26px] p-5 text-center">
                <p className="text-[12.5px] font-semibold text-ink/70">Valor do sinal</p>
                <p className="mt-1 font-display text-[42px] font-semibold leading-none tabular text-ink">{brl(due)}</p>
                <p className="mt-2 text-[12.5px] text-ink/70">Total {brl(r.total_value)} · sinal de {Number(r.deposit_percent)}% · {dateBR(r.event_date)}</p>
              </motion.div>
              <StepHeading title="Como você quer pagar?" className="mb-3" />
              <div className="space-y-2.5">
                {([
                  { id: "pix", icon: QrCode, title: "Pix", text: "Na hora, pelo QR Code ou copia e cola. Depois é só enviar o comprovante." },
                  { id: "dinheiro", icon: Banknote, title: "Dinheiro", text: "Combine com a gente pelo WhatsApp a entrega do valor no espaço." },
                ] as const).map((m) => (
                  <motion.button key={m.id} variants={rise} whileTap={tap} whileHover={{ y: -2 }} onClick={() => choose(m.id)} className="surface flex w-full items-center gap-3.5 rounded-[22px] p-4 text-left hover:border-gold/45">
                    <div className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", m.id === "pix" ? "bg-success/12 text-success" : "bg-gold/14 text-gold-soft")}><m.icon className="h-6 w-6" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] font-bold">{m.title}</p>
                      <p className="text-[13px] leading-snug text-muted-foreground">{m.text}</p>
                    </div>
                    <ChevronRight className="h-5 w-5 text-muted-foreground" />
                  </motion.button>
                ))}
              </div>
            </>
          )}

          {/* ── 4. PAGAMENTO: Pix ────────────────────────────────── */}
          {phase === "pagamento" && method === "pix" && (
            <>
              <motion.button variants={rise} whileTap={tap} onClick={() => { setDir(-1); setMethod(null); }} className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-gold-soft"><ArrowLeft className="h-4 w-4" /> Trocar forma de pagamento</motion.button>
              {holdNote}
              <motion.div variants={rise}>
                <PixPanel title="Pagamento do sinal via Pix" amount={due} pix={c.pix} number={c.number} token={token} txSuffix="S" onSent={() => refetch()} />
              </motion.div>
            </>
          )}

          {/* ── 5. CONCLUÍDO ─────────────────────────────────────── */}
          {phase === "concluido" && c.google?.place_id && (r.event_date_end ?? r.event_date) < new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) && (
            <motion.a
              variants={rise}
              href={googleWriteReviewUrl(c.google.place_id)}
              target="_blank"
              rel="noreferrer"
              onClick={() => track("incluso", "google-avaliar")}
              whileTap={tap}
              className="mb-4 flex items-center gap-4 rounded-[24px] border border-gold/45 bg-gradient-to-br from-gold/[0.16] to-gold/[0.04] p-5 text-left shadow-card"
            >
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold/25 text-[#E8A317]"><Star className="h-6 w-6 fill-current" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[19px] font-semibold leading-tight">Como foi a sua festa?</span>
                <span className="mt-0.5 block text-[13.5px] text-muted-foreground">Conta pra gente no Google — leva menos de um minuto e ajuda outras famílias a conhecerem o espaço.</span>
                <span className="mt-2 inline-flex items-center gap-1 text-[14px] font-bold text-gold-soft">Avaliar no Google <ChevronRight className="h-4 w-4" /></span>
              </span>
            </motion.a>
          )}
          {phase === "concluido" && (
            <ClientArea
              c={c}
              token={token}
              onRefetch={() => refetch()}
              holdText={countdown && !countdown.expired ? countdown.text : null}
              onPdf={pdf}
              pdfBusy={pdfBusy}
              onReadContract={() => setFullOpen(true)}
            />
          )}
      </motion.section>

      {/* Barra inferior das etapas de leitura e assinatura */}
      <AnimatePresence>
        {phase === "leitura" && (
          <BottomBar key="ler">
            <div className="min-w-0 flex-1 pl-3">
              <p className="truncate text-[11.5px] font-semibold text-muted-foreground">{allChecked ? `Contrato nº ${number}` : "Regras aceitas"}</p>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.p
                  key={!allChecked ? `n${checked.filter(Boolean).length}` : padEmpty ? "rub" : "ok"}
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -10, opacity: 0 }}
                  transition={springSnappy}
                  className="tabular truncate text-[15px] font-bold"
                >
                  {!allChecked ? `${checked.filter(Boolean).length} de ${rules.length}` : padEmpty ? "Faça sua rubrica" : "Pronto para assinar"}
                </motion.p>
              </AnimatePresence>
            </div>
            <Button onClick={sign} disabled={signing} className={cn("h-12 shrink-0 px-5", (!allChecked || padEmpty) && "opacity-60")}>
              {signing ? <Loader2 className="animate-spin" /> : <Check />} Assinar contrato
            </Button>
          </BottomBar>
        )}
      </AnimatePresence>

      {/* Contrato completo */}
      <Dialog open={fullOpen} onOpenChange={setFullOpen}>
        <DialogContent className="sm:max-w-2xl" hideClose>
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className="font-display text-[22px] font-semibold">Contrato completo</DialogTitle>
              <DialogDescription className="mt-0.5">Contrato nº {number} · {dateText}</DialogDescription>
            </div>
            <button onClick={() => setFullOpen(false)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-tint/[0.06] hover:bg-tint/[0.1]" aria-label="Fechar"><X className="h-[18px] w-[18px]" /></button>
          </div>
          <div className="surface max-h-[58dvh] overflow-y-auto rounded-2xl p-4 sm:p-5">
            <ContractBody body={c.body} className="text-[14px]" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={pdf} disabled={pdfBusy} className="h-12">{pdfBusy ? <Loader2 className="animate-spin" /> : <Download />} PDF</Button>
            <Button onClick={() => setFullOpen(false)} className="h-12">Voltar às regras</Button>
          </div>
        </DialogContent>
      </Dialog>
    </PublicShell>
  );
}
