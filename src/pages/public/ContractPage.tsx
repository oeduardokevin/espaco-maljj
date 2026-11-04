import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertTriangle, CalendarDays, Check, CheckCircle2, Copy, Download, FileText, Hourglass, Loader2, PenLine, Upload,
} from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PublicShell } from "@/components/public/PublicShell";
import { ContractBody } from "@/components/contract/ContractBody";
import { SignaturePad, type SignaturePadHandle } from "@/components/SignaturePad";
import { Button } from "@/components/ui/button";
import { downloadContractPdf } from "@/lib/contractPdf";
import { pixPayload } from "@/lib/pix";
import { brl, dateLong, timeSlotLabel } from "@/lib/format";
import { VENUE } from "@/lib/venue";
import { cn } from "@/lib/utils";

interface PublicContract {
  number: number;
  status: "aguardando_assinatura" | "assinado" | "cancelado";
  body: string;
  signed_at: string | null;
  signer_name: string | null;
  signature_png: string | null;
  signer_ip: string | null;
  client_name: string;
  client_cpf: string;
  reservation: {
    event_date: string; event_date_end: string | null; kind: string; time_slot: string | null;
    total_value: number | null; deposit_percent: number; deposit_value: number | null;
    status: string; payment_status: string; hold_until: string | null; paid_total: number; receipts_pending: number;
  };
  pix: { key: string; holder: string; bank: string };
}

function useCountdown(until: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!until) return; const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, [until]);
  if (!until) return null;
  const ms = new Date(until).getTime() - now;
  if (ms <= 0) return "prazo encerrado";
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}min` : `${m} min`;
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
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [padEmpty, setPadEmpty] = useState(true);
  const [signing, setSigning] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  useEffect(() => { if (c && !name) setName(c.client_name); }, [c, name]);

  const r = c?.reservation;
  const due = r ? Math.max(0, (r.deposit_value ?? 0) - (r.paid_total ?? 0)) : 0;
  const needsDeposit = !!r && r.status !== "cancelada" && (r.payment_status === "pendente") && due > 0;
  const pix = useMemo(
    () => (c && needsDeposit ? pixPayload({ key: c.pix.key, name: c.pix.holder, city: "Ribeirao das Neves", amount: due, txid: `MALJJ${c.number}` }) : null),
    [c, needsDeposit, due],
  );
  useEffect(() => {
    if (!pix) { setQr(null); return; }
    QRCode.toDataURL(pix, { margin: 1, width: 360, color: { dark: "#141210", light: "#FFFFFF" } }).then(setQr).catch(() => setQr(null));
  }, [pix]);
  const countdown = useCountdown(r?.status === "pre_reserva" ? r.hold_until : null);

  async function sign() {
    if (!agree) return toast.error("Confirme que leu e concorda com o contrato.");
    if (name.trim().split(/\s+/).length < 2) return toast.error("Escreva seu nome completo.");
    if (!pad.current || pad.current.isEmpty()) return toast.error("Faça sua rubrica no quadro.");
    setSigning(true);
    const { error } = await supabase.rpc("public_sign_contract", { p_token: token, p_signer_name: name.trim(), p_signature_png: pad.current.toDataURL() });
    setSigning(false);
    if (error) return toast.error(error.message);
    toast.success("Contrato assinado!");
    await refetch();
    setTimeout(() => document.getElementById("pagamento")?.scrollIntoView({ behavior: "smooth" }), 300);
  }

  async function upload(file: File) {
    if (file.size > 10 * 1024 * 1024) return toast.error("Arquivo muito grande (máximo 10 MB).");
    setUploading(true);
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${token}/${Date.now()}.${ext}`;
    const up = await supabase.storage.from("comprovantes").upload(path, file, { contentType: file.type || undefined });
    if (up.error) { setUploading(false); return toast.error("Não foi possível enviar. Tente uma foto ou PDF."); }
    const { error } = await supabase.rpc("public_register_receipt", { p_token: token, p_path: path, p_mime: file.type, p_size: file.size });
    setUploading(false);
    if (error) return toast.error(error.message);
    toast.success("Comprovante enviado! Vamos conferir e confirmar pelo WhatsApp.");
    refetch();
  }

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copiado.`); } catch { toast.error("Não foi possível copiar."); }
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
    return <PublicShell><div className="mt-6 space-y-3"><div className="skeleton h-10 w-2/3" /><div className="skeleton h-40" /><div className="skeleton h-96" /></div></PublicShell>;
  }
  if (!c || !r) {
    return (
      <PublicShell>
        <div className="glass mt-10 rounded-[26px] p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-warning" />
          <p className="mt-3 text-xl font-bold">Contrato não encontrado</p>
          <p className="mt-1 text-muted-foreground">Confira o link ou fale com a gente pelo WhatsApp {VENUE.whatsappLabel}.</p>
        </div>
      </PublicShell>
    );
  }

  const signed = c.status === "assinado";
  const cancelled = c.status === "cancelado" || r.status === "cancelada";
  const confirmed = r.payment_status === "sinal_pago" || r.payment_status === "pago";

  return (
    <PublicShell>
      <div className="mb-5 mt-2">
        <p className="label">Contrato nº {String(c.number).padStart(4, "0")}</p>
        <h1 className="mt-1 font-display text-[32px] leading-tight tracking-wide sm:text-[38px]">
          {cancelled ? "Reserva cancelada" : signed ? (confirmed ? "Reserva confirmada" : "Contrato assinado") : "Seu contrato"}
        </h1>
      </div>

      {/* Resumo */}
      <section className="glass mb-4 rounded-[26px] p-5">
        <p className="flex items-center gap-2 text-lg font-bold"><CalendarDays className="h-5 w-5 text-gold-soft" />{dateLong(r.event_date)}</p>
        <p className="mt-0.5 text-[15px] text-muted-foreground">
          {r.kind === "diaria" ? timeSlotLabel(r.time_slot) : r.kind === "natal" ? "Pacote de Natal (24 e 25/12)" : "Pacote de Ano Novo (31/12 e 01/01)"} · {c.client_name}
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2 text-[14px]">
          <div><p className="text-muted-foreground">Total</p><p className="tabular font-bold">{brl(r.total_value)}</p></div>
          <div><p className="text-muted-foreground">Sinal ({Number(r.deposit_percent)}%)</p><p className="tabular font-bold">{brl(r.deposit_value)}</p></div>
          <div><p className="text-muted-foreground">Pago</p><p className="tabular font-bold">{brl(r.paid_total)}</p></div>
        </div>
        {countdown && !cancelled && (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-warning/10 px-3 py-2 text-[13px] font-medium text-warning">
            <Hourglass className="h-4 w-4" /> Data reservada para você por mais {countdown}. Assine e pague o sinal para confirmar.
          </p>
        )}
        {confirmed && !cancelled && (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-success/10 px-3 py-2 text-[13px] font-semibold text-success">
            <CheckCircle2 className="h-4 w-4" /> Sinal recebido. Sua data está garantida!
          </p>
        )}
      </section>

      {cancelled && (
        <div className="glass rounded-[26px] p-6 text-center text-muted-foreground">
          Esta reserva foi cancelada. Para remarcar, fale com a gente pelo WhatsApp {VENUE.whatsappLabel}.
        </div>
      )}

      {!cancelled && (
        <>
          {/* Contrato */}
          <section className="glass mb-4 rounded-[26px] p-5">
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-2 font-bold"><FileText className="h-4 w-4 text-gold-soft" /> Leia o contrato</p>
              <button onClick={pdf} disabled={pdfBusy} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-gold-soft">
                {pdfBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} PDF
              </button>
            </div>
            <div className="surface max-h-[55dvh] overflow-y-auto rounded-2xl p-4 sm:p-5">
              <ContractBody body={c.body} className="text-[14px]" />
            </div>
          </section>

          {/* Assinatura */}
          {!signed ? (
            <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass mb-4 rounded-[26px] p-5">
              <p className="mb-4 flex items-center gap-2 font-bold"><PenLine className="h-4 w-4 text-gold-soft" /> Assinatura</p>
              <label className="mb-4 block">
                <span className="label mb-2 block">Seu nome completo</span>
                <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </label>
              <SignaturePad ref={pad} onChange={setPadEmpty} />
              <label className="mt-4 flex cursor-pointer items-start gap-3 text-[14px]">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[hsl(var(--gold))]" />
                <span>Li e concordo com o contrato, as regras de uso do espaço e a política de cancelamento.</span>
              </label>
              <Button onClick={sign} disabled={signing || !agree || padEmpty} size="lg" className="mt-5 w-full">
                {signing ? <Loader2 className="animate-spin" /> : <Check />} Assinar contrato
              </Button>
              <p className="mt-3 text-center text-[12px] text-muted-foreground">Registramos a data, a hora e o IP da assinatura.</p>
            </motion.section>
          ) : (
            <section className="mb-4 flex items-center gap-4 rounded-[26px] border border-success/30 bg-success/[0.07] p-5">
              {c.signature_png && <img src={c.signature_png} alt="Sua rubrica" className="h-14 w-auto rounded-lg bg-white p-1" />}
              <div className="min-w-0 text-[14px]">
                <p className="font-bold text-success">Assinado por {c.signer_name}</p>
                <p className="text-muted-foreground">
                  {new Date(c.signed_at!).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long", timeStyle: "short" })}
                </p>
              </div>
            </section>
          )}

          {/* Pagamento do sinal */}
          {signed && needsDeposit && (
            <section id="pagamento" className="glass rounded-[26px] p-5">
              <p className="font-bold">Pague o sinal pelo Pix</p>
              <p className="mt-1 text-[14px] text-muted-foreground">
                Valor: <b className="tabular text-foreground">{brl(due)}</b> para {c.pix.holder} ({c.pix.bank}).
              </p>

              {r.receipts_pending > 0 ? (
                <div className="mt-4 flex items-center gap-3 rounded-2xl bg-gold/10 p-4 text-[14px]">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-gold-soft" />
                  <p>Recebemos seu comprovante. Assim que conferirmos, a confirmação chega pelo WhatsApp.</p>
                </div>
              ) : (
                <>
                  <div className="mt-4 grid items-center gap-4 sm:grid-cols-[180px_1fr]">
                    {qr && <img src={qr} alt="QR code do Pix" className="mx-auto w-[180px] rounded-2xl bg-white p-2" />}
                    <div className="space-y-2">
                      <Button onClick={() => copy(pix!, "Código Pix")} className="w-full"><Copy /> Copiar Pix copia e cola</Button>
                      <Button variant="outline" onClick={() => copy(c.pix.key, "Chave Pix")} className="w-full"><Copy /> Copiar chave (CNPJ)</Button>
                      <p className="text-center text-[12px] text-muted-foreground">Chave CNPJ {c.pix.key}</p>
                    </div>
                  </div>
                  <div className="hairline my-5" />
                  <p className="font-semibold">Já pagou? Envie o comprovante</p>
                  <label className={cn("mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gold/50 px-4 py-5 text-[15px] font-semibold text-gold-soft transition-colors hover:bg-gold/[0.06]", uploading && "pointer-events-none opacity-60")}>
                    {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
                    {uploading ? "Enviando…" : "Enviar foto ou PDF do comprovante"}
                    <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
                  </label>
                </>
              )}
            </section>
          )}
        </>
      )}
    </PublicShell>
  );
}
