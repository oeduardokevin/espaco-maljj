import { onlyDigits } from "@/lib/masks";
import type { Client } from "@/lib/types";

/** Telefone comparável: DDD + 8 últimos dígitos (ignora +55 e o 9 a mais). */
export function phoneKey(p: string | null | undefined) {
  let d = onlyDigits(p ?? "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  if (d.length < 10) return null;
  return d.slice(0, 2) + d.slice(-8);
}

export type DupMatch = { client: Client; by: ("CPF" | "telefone" | "e-mail")[] };

/** Procura um cliente já cadastrado com o mesmo CPF, telefone ou e-mail. */
export function findDuplicate(
  clients: Client[] | undefined,
  draft: { cpf: string; phone: string; email: string },
  excludeId?: string | null,
): DupMatch | null {
  if (!clients?.length) return null;
  const cpf = onlyDigits(draft.cpf);
  const pk = phoneKey(draft.phone);
  const email = draft.email.trim().toLowerCase();
  let best: DupMatch | null = null;
  for (const c of clients) {
    if (c.id === excludeId) continue;
    const by: DupMatch["by"] = [];
    if (cpf.length === 11 && c.cpf === cpf) by.push("CPF");
    if (pk && phoneKey(c.phone) === pk) by.push("telefone");
    if (email.includes("@") && email.includes(".") && c.email?.toLowerCase() === email) by.push("e-mail");
    if (!by.length) continue;
    // CPF pesa mais; depois quantos dados batem
    const score = (m: DupMatch["by"]) => (m.includes("CPF") ? 10 : 0) + m.length;
    if (!best || score(by) > score(best.by)) best = { client: c, by };
  }
  return best;
}
