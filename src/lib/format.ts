import type { LeadSource, PaymentStatus, ReservationKind } from "./types";

export const brl = (v: number | null | undefined) =>
  v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const brlShort = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(v);

export function formatPhone(p?: string | null): string {
  const d = (p || "").replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return p || "—";
}

export function formatCpf(c?: string | null): string {
  const d = (c || "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : c || "—";
}

/** Link de WhatsApp (assume Brasil quando vier só com DDD). */
export function waLink(phone?: string | null, text?: string): string | null {
  let d = (phone || "").replace(/\D/g, "");
  if (d.length < 10) return null;
  if (!d.startsWith("55") || d.length <= 11) d = "55" + d;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function dateBR(iso: string, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric" }) {
  return new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", opts);
}

export function dateLong(iso: string) {
  const s = new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  nao_informado: "Pagamento não informado",
  pendente: "Pagamento pendente",
  sinal_pago: "Sinal pago",
  pago: "Pago",
};

export const PAYMENT_SHORT: Record<PaymentStatus, string> = {
  nao_informado: "Não informado",
  pendente: "Pendente",
  sinal_pago: "Sinal pago",
  pago: "Pago",
};

/** Classes de cor por situação do pagamento (funcionam nos dois temas). */
export const PAYMENT_TONE: Record<PaymentStatus, { chip: string; dot: string }> = {
  nao_informado: { chip: "bg-tint/[0.06] text-foreground/75 border-tint/15", dot: "bg-foreground/35" },
  pendente: { chip: "bg-warning/12 text-warning border-warning/30", dot: "bg-warning" },
  sinal_pago: { chip: "bg-gold/15 text-gold-soft border-gold/40", dot: "bg-gold" },
  pago: { chip: "bg-success/12 text-success border-success/30", dot: "bg-success" },
};

export const KIND_LABEL: Record<ReservationKind, string> = {
  diaria: "Diária",
  natal: "Pacote de Natal",
  ano_novo: "Pacote de Ano Novo",
};

export function timeSlotLabel(slot?: string | null): string {
  if (!slot) return "Horário não informado";
  const [a, b] = slot.split("-");
  return `${a.replace(":00", "h")} às ${b.replace(":00", "h")}`;
}

export function firstWord(name: string) {
  return (name || "").trim().split(/\s+/)[0] || name;
}

export const LEAD_LABEL: Record<LeadSource, string> = {
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  indicacao: "Indicação",
  google: "Google",
  facebook: "Facebook",
  cliente_antigo: "Já foi cliente",
  passou_na_frente: "Passou na frente",
  outro: "Outro",
};

export const SOURCE_LABEL: Record<string, string> = {
  importacao: "Importado do PDF",
  site: "Reservou pelo site",
  painel: "Cadastrado no painel",
};

export function initials(name: string) {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

export const METHOD_LABEL: Record<string, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  cartao: "Cartão",
  boleto: "Boleto",
  transferencia: "Transferência",
  outro: "Outro",
};

export const PAY_KIND_LABEL: Record<string, string> = {
  sinal: "Sinal",
  restante: "Restante",
  parcial: "Parcial",
  outro: "Pagamento",
};

/** "novembro de 2026" a partir de "2026-11". */
export function monthLabel(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const s = new Date(y, m - 1, 15).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Quantas diárias a reserva ocupa (1 = só um dia). */
export function spanDays(start: string, end?: string | null): number {
  if (!end) return 1;
  return Math.round((new Date(end + "T12:00:00").getTime() - new Date(start + "T12:00:00").getTime()) / 86400000) + 1;
}

/** "12/06/2027" ou "12 a 14/06/2027" ou "30/06 a 01/07/2027". */
export function periodShort(start: string, end?: string | null): string {
  if (!end) return dateBR(start);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const a = sameMonth ? start.slice(8) : sameYear ? dateBR(start, { day: "2-digit", month: "2-digit" }) : dateBR(start);
  return `${a} ${spanDays(start, end) === 2 ? "e" : "a"} ${dateBR(end)}`;
}

/** "Sábado, 12 de junho de 2027" ou "Sábado e domingo, 12 e 13 de junho de 2027 · 2 diárias". */
export function periodLong(start: string, end?: string | null): string {
  if (!end) return dateLong(start);
  const n = spanDays(start, end);
  const f = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", o);
  const wd = `${f(start, { weekday: "long" })} ${n === 2 ? "e" : "a"} ${f(end, { weekday: "long" })}`;
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const dates = sameMonth
    ? `${Number(start.slice(8))} ${n === 2 ? "e" : "a"} ${f(end, { day: "numeric", month: "long", year: "numeric" })}`
    : `${f(start, { day: "numeric", month: "long" })} ${n === 2 ? "e" : "a"} ${f(end, { day: "numeric", month: "long", year: "numeric" })}`;
  const s = `${wd}, ${dates}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
