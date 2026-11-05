export const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

export function maskCpf(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

export function maskPhone(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function maskCep(v: string) {
  const d = onlyDigits(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export function cpfValid(v: string) {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const len of [9, 10]) {
    let s = 0;
    for (let i = 0; i < len; i++) s += Number(d[i]) * (len + 1 - i);
    if (((s * 10) % 11) % 10 !== Number(d[len])) return false;
  }
  return true;
}

export interface CepResult { street: string; district: string; city: string; state: string }

/** Endereço pelo CEP (ViaCEP). */
export async function lookupCep(cep: string): Promise<CepResult | null> {
  const d = onlyDigits(cep);
  if (d.length !== 8) return null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
    const j = await r.json();
    if (j.erro) return null;
    return { street: j.logradouro || "", district: j.bairro || "", city: j.localidade || "", state: j.uf || "" };
  } catch {
    return null;
  }
}

/* ── Dinheiro: o campo mostra "1.234,56" enquanto digita (centavos da direita para a esquerda) ── */
export function maskMoney(v: string) {
  const d = onlyDigits(v).replace(/^0+(?=\d)/, "").slice(0, 11);
  if (!d) return "";
  const cents = d.padStart(3, "0");
  const int = cents.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${int},${cents.slice(-2)}`;
}
/** "1.234,56" → 1234.56 (vazio → null). */
export function parseMoney(v: string): number | null {
  const d = onlyDigits(v);
  return d ? Number(d) / 100 : null;
}
/** 1234.56 → "1.234,56" para preencher o campo. */
export function moneyInput(n: number | null | undefined) {
  return n == null || Number.isNaN(Number(n)) ? "" : maskMoney(Math.round(Number(n) * 100).toString());
}

export function formatCnpj(v: string | null | undefined) {
  const d = onlyDigits(v || "");
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : v || "";
}
/** Chave Pix legível: CNPJ, CPF ou telefone formatados; e-mail e chave aleatória como vieram. */
export function formatPixKey(v: string | null | undefined) {
  const s = (v || "").trim();
  if (/@/.test(s) || /[a-f0-9-]{32,}/i.test(s)) return s;
  const d = onlyDigits(s);
  if (d.length === 14) return formatCnpj(d);
  if (d.length === 11 && !s.startsWith("+")) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  return s;
}
