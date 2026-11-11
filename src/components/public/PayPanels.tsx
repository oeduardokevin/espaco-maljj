import { useEffect, useMemo, useState } from "react";
import { track } from "@/lib/track";
import { motion } from "framer-motion";
import { Banknote, Copy, Loader2, MessageCircle, QrCode, Upload } from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { readReceipt } from "@/data/actions";
import { brl } from "@/lib/format";
import { pixPayload } from "@/lib/pix";
import { PIX_TYPE_SHORT, displayPixKey, guessPixType, type PixKeyType } from "@/lib/pixKey";
import { whatsappLink } from "@/lib/venue";
import { springSoft, tap } from "@/lib/motionPresets";
import { cn } from "@/lib/utils";

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast.success(`${what} copiado.`); } catch { toast.error("Não foi possível copiar."); }
}

/**
 * Pix com QR Code e copia e cola para um valor qualquer + envio do comprovante
 * (que a IA lê na hora). Usado no sinal e no pagamento do restante.
 */
export function PixPanel({
  amount, pix, number, token, title, txSuffix = "", onSent, framed = true,
}: {
  amount: number;
  pix: { key: string; holder: string; bank: string; type?: string | null };
  number: number;
  token: string;
  title: string;
  txSuffix?: string;
  onSent: () => void;
  framed?: boolean;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [checking, setChecking] = useState(false);

  const payload = useMemo(
    () => (amount > 0 ? pixPayload({ key: pix.key, name: pix.holder, city: "Ribeirao Neves", amount, txid: `MALJJ${number}${txSuffix}` }) : null),
    [amount, pix.key, pix.holder, number, txSuffix],
  );
  useEffect(() => {
    if (!payload) { setQr(null); return; }
    let alive = true;
    QRCode.toDataURL(payload, { margin: 2, width: 480, errorCorrectionLevel: "M", color: { dark: "#141210", light: "#FFFFFF" } })
      .then((u) => alive && setQr(u))
      .catch(() => alive && setQr(null));
    return () => { alive = false; };
  }, [payload]);

  async function upload(file: File) {
    if (file.size > 10 * 1024 * 1024) return toast.error("Arquivo muito grande (máximo 10 MB).");
    setUploading(true);
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${token}/${Date.now()}.${ext}`;
    const up = await supabase.storage.from("comprovantes").upload(path, file, { contentType: file.type || undefined });
    if (up.error) { setUploading(false); return toast.error("Não foi possível enviar. Tente uma foto ou PDF."); }
    const { data: reg, error } = await supabase.rpc("public_register_receipt", { p_token: token, p_path: path, p_mime: file.type, p_size: file.size });
    if (error) { setUploading(false); return toast.error(error.message); }
    track("comprovante", undefined, { token });
    // Leitura automática do comprovante (IA). Se falhar, o espaço confere manualmente.
    setChecking(true);
    try {
      const id = (reg as { id?: string } | null)?.id;
      const res = id ? await readReceipt(id, token) : null;
      if (res?.auto_confirmed) toast.success("Pagamento conferido e confirmado!");
      else if (res?.status === "confere") toast.success("Comprovante conferido! O espaço confirma em instantes.");
      else toast.success("Comprovante enviado! Vamos conferir e confirmar.");
    } catch {
      toast.success("Comprovante enviado! Vamos conferir e confirmar.");
    } finally {
      setChecking(false);
      setUploading(false);
    }
    onSent();
  }

  const inner = (
    <div className="space-y-5 p-5">
      <div className="text-center">
        <p className="text-[12.5px] text-muted-foreground">Valor a pagar</p>
        <motion.p key={amount} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={springSoft} className="font-display text-[36px] font-semibold leading-tight tabular">
          {brl(amount)}
        </motion.p>
        <p className="text-[12.5px] text-muted-foreground">para {pix.holder} · {pix.bank}</p>
      </div>
      <div className="flex justify-center">
        <motion.div initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...springSoft, delay: 0.08 }} className="rounded-[22px] bg-white p-4 shadow-[0_16px_40px_-22px_rgb(0_0_0/0.45)]">
          {qr ? <img src={qr} alt="QR Code do Pix" className="h-[232px] w-[232px]" /> : <div className="skeleton h-[232px] w-[232px]" />}
        </motion.div>
      </div>
      <Button onClick={() => payload && copy(payload, "Código Pix")} size="lg" className="w-full"><Copy /> Copiar código Pix copia e cola</Button>
      <div className="rounded-2xl bg-tint/[0.04] p-4">
        <p className="text-[12px] text-muted-foreground">Chave Pix ({PIX_TYPE_SHORT[(pix.type as PixKeyType) || guessPixType(pix.key)]})</p>
        <div className="mt-1 flex items-center gap-2">
          <p className="tabular flex-1 text-[16px] font-bold">{displayPixKey(pix.type, pix.key)}</p>
          <motion.button whileTap={tap} onClick={() => copy(pix.key, "Chave Pix")} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold hover:border-gold/50"><Copy className="h-3.5 w-3.5" /> Copiar</motion.button>
        </div>
      </div>
      <div className="hairline" />
      <div>
        <p className="mb-3 text-center text-[14px] font-semibold text-foreground">Último passo: depois de pagar, anexe o comprovante para concluir a sua reserva.</p>
        <label className={cn("flex min-h-[76px] cursor-pointer items-center justify-center gap-3 text-center leading-tight rounded-2xl glass-gold px-4 py-5 text-[17px] font-extrabold shadow-[0_14px_34px_-12px_hsl(var(--gold)/0.7)] ring-2 ring-gold/40 ring-offset-2 ring-offset-background duration-200 hover:brightness-110 active:scale-[0.98]", uploading && "pointer-events-none opacity-60")}>
          {uploading ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
          <span>{checking ? "Conferindo o comprovante…" : uploading ? "Enviando…" : "Já paguei · enviar comprovante"}</span>
          <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        </label>
      </div>
    </div>
  );

  if (!framed) return inner;
  return (
    <div className="glass overflow-hidden rounded-[26px]">
      <div className="flex items-center gap-2 border-b border-border/70 bg-success/[0.07] px-5 py-3">
        <QrCode className="h-4 w-4 text-success" /><span className="text-[13.5px] font-bold">{title}</span>
      </div>
      {inner}
    </div>
  );
}

/** Pagamento em dinheiro: mensagem pronta no WhatsApp com a data e o valor. */
export function CashPanel({
  amount, message, title, note, framed = true,
}: { amount: number; message: string; title: string; note?: string; framed?: boolean }) {
  const inner = (
    <div className="p-5">
      <div className="text-center">
        <p className="text-[12.5px] text-muted-foreground">Valor em dinheiro</p>
        <motion.p key={amount} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={springSoft} className="font-display text-[36px] font-semibold leading-tight tabular">
          {brl(amount)}
        </motion.p>
      </div>
      <ol className="mt-5 space-y-3">
        {[
          "Toque no botão abaixo: a mensagem já vai pronta com a sua data e o valor.",
          "Combine com a gente o dia e o horário para entregar o valor no espaço.",
          "Assim que recebermos, o pagamento aparece aqui no seu contrato.",
        ].map((t, i) => (
          <li key={t} className="flex gap-3 text-[13.5px]">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gold/15 text-[12px] font-bold text-gold-soft">{i + 1}</span>
            <span className="pt-0.5">{t}</span>
          </li>
        ))}
      </ol>
      <motion.a
        whileTap={tap}
        href={whatsappLink(message)}
        target="_blank"
        rel="noreferrer"
        className="mt-5 flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[#1f9d55] text-[15px] font-bold text-white shadow-[0_14px_30px_-14px_rgb(31_157_85/0.7)] hover:brightness-105"
      >
        <MessageCircle className="h-5 w-5" /> Combinar pelo WhatsApp
      </motion.a>
      {note && <p className="mt-3 text-center text-[12px] text-muted-foreground">{note}</p>}
    </div>
  );
  if (!framed) return inner;
  return (
    <div className="glass overflow-hidden rounded-[26px]">
      <div className="flex items-center gap-2 border-b border-border/70 bg-gold/[0.08] px-5 py-3">
        <Banknote className="h-4 w-4 text-gold-soft" /><span className="text-[13.5px] font-bold">{title}</span>
      </div>
      {inner}
    </div>
  );
}
