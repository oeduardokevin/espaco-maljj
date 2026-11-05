/** Tipos de chave Pix: como mostrar, guardar e validar cada um. */
import { cpfValid, onlyDigits } from "@/lib/masks";

export type PixKeyType = "cnpj" | "cpf" | "telefone" | "email" | "aleatoria";

export const PIX_TYPE_LABEL: Record<PixKeyType, string> = {
  cnpj: "CNPJ", cpf: "CPF", telefone: "Telefone", email: "E-mail", aleatoria: "Chave aleatória",
};

/** Para frases como "chave Pix CPF 123…" / "chave Pix e-mail fulano@…". */
export const PIX_TYPE_SHORT: Record<PixKeyType, string> = {
  cnpj: "CNPJ", cpf: "CPF", telefone: "telefone", email: "e-mail", aleatoria: "aleatória",
};

export const PIX_PLACEHOLDER: Record<PixKeyType, string> = {
  cnpj: "00.000.000/0000-00", cpf: "000.000.000-00", telefone: "(31) 90000-0000", email: "nome@email.com", aleatoria: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
};

export function guessPixType(key: string | null | undefined): PixKeyType {
  const s = (key || "").trim();
  if (s.includes("@")) return "email";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return "aleatoria";
  if (s.startsWith("+")) return "telefone";
  const d = onlyDigits(s);
  if (d.length === 14) return "cnpj";
  return "cpf";
}

function cnpjValid(v: string) {
  const d = onlyDigits(v);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = w.reduce((t, x, i) => t + Number(d[i]) * x, 0) % 11;
    return s < 2 ? 0 : 11 - s;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

/** Valor que vai para o banco (e para o QR Code): CPF/CNPJ só números, telefone +55…, e-mail minúsculo. */
export function normalizePixKey(type: PixKeyType, input: string): string {
  const s = input.trim();
  if (type === "cnpj" || type === "cpf") return onlyDigits(s);
  if (type === "telefone") {
    let d = onlyDigits(s);
    if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
    return d ? `+55${d}` : "";
  }
  return s.toLowerCase();
}

/** Mensagem de erro, ou null se a chave está certa. */
export function pixKeyError(type: PixKeyType, stored: string): string | null {
  if (!stored) return "Informe a chave Pix.";
  if (type === "cpf" && !cpfValid(stored)) return "CPF inválido. Confira os números.";
  if (type === "cnpj" && !cnpjValid(stored)) return "CNPJ inválido. Confira os números.";
  if (type === "telefone" && !/^\+55\d{10,11}$/.test(stored)) return "Telefone incompleto: use DDD + número.";
  if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(stored)) return "E-mail inválido.";
  if (type === "aleatoria" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(stored)) return "Chave aleatória inválida (formato xxxxxxxx-xxxx-…).";
  return null;
}

/** Chave legível para mostrar ao cliente. */
export function displayPixKey(type: PixKeyType | string | null | undefined, key: string | null | undefined): string {
  const s = (key || "").trim();
  const t = (type as PixKeyType) || guessPixType(s);
  const d = onlyDigits(s);
  if (t === "cnpj" && d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  if (t === "cpf" && d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  if (t === "telefone") {
    const n = d.startsWith("55") && d.length > 11 ? d.slice(2) : d;
    if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
    if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  }
  return s;
}

/** Máscara enquanto digita. */
export function maskPixInput(type: PixKeyType, v: string): string {
  const d = onlyDigits(v);
  if (type === "cpf") {
    const x = d.slice(0, 11);
    return x.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  if (type === "cnpj") {
    const x = d.slice(0, 14);
    return x.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
  }
  if (type === "telefone") {
    const x = (d.startsWith("55") && d.length > 11 ? d.slice(2) : d).slice(0, 11);
    if (x.length <= 2) return x ? `(${x}` : "";
    if (x.length <= 6) return `(${x.slice(0, 2)}) ${x.slice(2)}`;
    if (x.length <= 10) return `(${x.slice(0, 2)}) ${x.slice(2, 6)}-${x.slice(6)}`;
    return `(${x.slice(0, 2)}) ${x.slice(2, 7)}-${x.slice(7)}`;
  }
  return v;
}
