/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Regras do banco (funções e gatilhos do Supabase) reproduzidas em TypeScript para a demonstração.
 * Mantêm o mesmo comportamento: preço, disponibilidade, estágios, pagamento, contrato.
 */
export type Row = Record<string, any>;
export interface DemoDB {
  v: number;
  seededAt: string;
  meta: { contractSeq: number; google: { connected: boolean; drive: boolean; email: string | null; connected_at: string | null; last_sync_at: string | null } };
  t: Record<string, Row[]>;
}

export const uid = () => crypto.randomUUID();
export const nowISO = () => new Date().toISOString();

/** Data de hoje no fuso de São Paulo (AAAA-MM-DD). */
export function todaySP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
export function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const dow = (iso: string) => new Date(iso + "T12:00:00Z").getUTCDay(); // 0 = domingo

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const fmtDataExtenso = (iso: string) => `${Number(iso.slice(8, 10))} de ${MESES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;
export const fmtBRL = (v: number | null | undefined) =>
  v == null ? "a definir" : "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtHorario = (slot: string | null) =>
  !slot ? "a definir" : slot.split("-").map((x) => x.replace(":00", "h")).join(" às ");
export const fmtCpf = (c: string | null) => (c && /^\d{11}$/.test(c) ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c ?? "");
export const fmtPhone = (p: string | null) =>
  !p ? "" : /^\d{11}$/.test(p) ? `(${p.slice(0, 2)}) ${p.slice(2, 7)}-${p.slice(7)}` : /^\d{10}$/.test(p) ? `(${p.slice(0, 2)}) ${p.slice(2, 6)}-${p.slice(6)}` : p;
const fmtPix = (type: string, key: string) => {
  const d = (key || "").replace(/\D/g, "");
  if (type === "cnpj" && d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  if (type === "cpf" && d.length === 11) return fmtCpf(d);
  if (type === "telefone") return fmtPhone(d.length > 11 && d.startsWith("55") ? d.slice(2) : d);
  return key ?? "";
};
const pixTipo = (t: string) => ({ cnpj: "CNPJ", cpf: "CPF", telefone: "telefone", email: "e-mail", aleatoria: "aleatória" } as Record<string, string>)[t] ?? "Pix";

export function cpfValido(c: string): boolean {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  const d = c.split("").map(Number);
  let s = 0; for (let i = 0; i < 9; i++) s += d[i] * (10 - i);
  if (((s * 10) % 11) % 10 !== d[9]) return false;
  s = 0; for (let i = 0; i < 10; i++) s += d[i] * (11 - i);
  return ((s * 10) % 11) % 10 === d[10];
}

export const phoneKey = (p: string | null) => {
  let x = (p ?? "").replace(/\D/g, "");
  if (x.length > 11 && x.startsWith("55")) x = x.slice(2);
  return x.length >= 10 ? x.slice(0, 2) + x.slice(-8) : "";
};

export const settings = (db: DemoDB): Row => db.t.settings[0];

/* ── Datas ─────────────────────────────────────────────────────────────── */
export function dateIsBusy(db: DemoDB, date: string, ignore?: string | null): boolean {
  return (
    db.t.reservations.some((r) => r.status !== "cancelada" && (!ignore || r.id !== ignore) && date >= r.event_date && date <= (r.event_date_end ?? r.event_date)) ||
    db.t.blocks.some((b) => b.date === date)
  );
}

export function availability(db: DemoDB, from: string, to: string) {
  const out: { date: string; state: string }[] = [];
  const last = addDays(from, 800) < to ? addDays(from, 800) : to;
  for (let d = from; d <= last; d = addDays(d, 1)) {
    const state = db.t.blocks.some((b) => b.date === d)
      ? "indisponivel"
      : db.t.reservations.some((r) => r.status !== "cancelada" && d >= r.event_date && d <= (r.event_date_end ?? r.event_date))
        ? "ocupado"
        : "livre";
    out.push({ date: d, state });
  }
  return out;
}

/* ── Preço ─────────────────────────────────────────────────────────────── */
const isWeekendOrHoliday = (db: DemoDB, d: string) =>
  [0, 6].includes(dow(d)) || db.t.holidays.some((h) => h.date === d && h.active);

export function calcPrice(db: DemoDB, date: string, kind: string, gas: boolean, flip: boolean) {
  const s = settings(db);
  const base = kind === "natal" ? s.package_natal : kind === "ano_novo" ? s.package_ano_novo : isWeekendOrHoliday(db, date) ? s.price_weekend : s.price_weekday;
  const addons = (gas ? s.addon_gas : 0) + (flip ? s.addon_fliperama : 0);
  return { base_value: base ?? null, addons_value: addons, total_value: base == null ? null : base + addons };
}

export function calcPriceRange(db: DemoDB, start: string, end: string | null, kind: string, gas: boolean, flip: boolean) {
  const s = settings(db);
  if (kind === "natal" || kind === "ano_novo") return { ...calcPrice(db, start, kind, gas, flip), days: 2 };
  let e = end ?? start;
  if (e < start) e = start;
  if (new Date(e).getTime() - new Date(start).getTime() > 13 * 864e5) throw new Error("Período longo demais (máximo de 14 diárias).");
  let b = 0, n = 0;
  for (let d = start; d <= e; d = addDays(d, 1)) { b += isWeekendOrHoliday(db, d) ? s.price_weekend : s.price_weekday; n++; }
  const a = ((gas ? s.addon_gas : 0) + (flip ? s.addon_fliperama : 0)) * n;
  return { base_value: b, addons_value: a, total_value: b + a, days: n };
}

/* ── Pagamento ─────────────────────────────────────────────────────────── */
export const depositOf = (r: Row) => (r.total_value == null ? null : Math.round(r.total_value * r.deposit_percent) / 100);

export function recalcPayment(db: DemoDB, resId: string) {
  const r = db.t.reservations.find((x) => x.id === resId);
  if (!r) return;
  const paid = db.t.payments.filter((p) => p.reservation_id === resId).reduce((s, p) => s + Number(p.amount), 0);
  const dep = depositOf(r);
  const ok = paid > 0 && (dep == null || paid >= dep);
  r.payment_status =
    paid === 0 ? (r.source === "importacao" && r.payment_status === "nao_informado" ? "nao_informado" : "pendente")
    : r.total_value != null && paid >= r.total_value ? "pago"
    : dep != null && paid >= dep ? "sinal_pago"
    : r.total_value == null ? "sinal_pago" : "pendente";
  if (r.status === "pre_reserva" && ok) { r.status = "reservada"; r.hold_until = null; }
  r.updated_at = nowISO();
}

/* ── Visão geral das reservas (view reservation_overview) ──────────────── */
export function overview(db: DemoDB): Row[] {
  return db.t.reservations.map((r) => {
    const c = db.t.clients.find((x) => x.id === r.client_id) ?? {};
    const paid = db.t.payments.filter((p) => p.reservation_id === r.id).reduce((s, p) => s + Number(p.amount), 0);
    const k = db.t.contracts
      .filter((x) => x.reservation_id === r.id && x.status !== "cancelado")
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
    const conflicts = db.t.reservations.filter(
      (o) => o.id !== r.id && o.status !== "cancelada" && r.status !== "cancelada" && o.event_date <= (r.event_date_end ?? r.event_date) && (o.event_date_end ?? o.event_date) >= r.event_date,
    ).length;
    const stage =
      r.status === "cancelada" ? "cancelada"
      : r.status === "pre_reserva" ? "pre_reserva"
      : r.payment_status === "pago" ? "quitado"
      : r.payment_status === "sinal_pago" ? "sinal_pago"
      : k?.status === "assinado" ? "assinado"
      : k?.status === "aguardando_assinatura" ? "aguardando_assinatura"
      : r.payment_status === "nao_informado" ? "nao_informado"
      : "sem_contrato";
    return {
      ...r,
      client_name: c.name, client_phone: c.phone, client_email: c.email, client_cpf: c.cpf,
      paid_total: Math.round(paid * 100) / 100,
      remaining: r.total_value == null ? null : Math.max(Math.round((r.total_value - paid) * 100) / 100, 0),
      conflicts, contract_status: k?.status ?? null, stage,
    };
  });
}

/* ── Contrato ──────────────────────────────────────────────────────────── */
export function renderContract(db: DemoDB, resId: string, number: number | null): string {
  const r = db.t.reservations.find((x) => x.id === resId);
  if (!r) throw new Error("Reserva não encontrada");
  const c = db.t.clients.find((x) => x.id === r.client_id) ?? {};
  const s = settings(db);
  const tpl = db.t.contract_templates.find((t) => t.active);
  if (!tpl) throw new Error("Nenhum modelo de contrato ativo");
  const dep = depositOf(r);
  const rest = r.total_value == null || dep == null ? null : r.total_value - dep;
  const cepFmt = c.cep ? `CEP ${String(c.cep).slice(0, 5)}-${String(c.cep).slice(5)}` : "";
  const addr = [[c.street, c.number].filter(Boolean).join(" "), c.complement, c.district, [c.city, c.state].filter(Boolean).join("/"), cepFmt].filter(Boolean).join(", ") || c.address_raw || "não informado";
  const datas = r.event_date_end
    ? `${Number(r.event_date.slice(8, 10))} e ${fmtDataExtenso(r.event_date_end)}${r.kind === "natal" ? " (Pacote de Natal)" : r.kind === "ano_novo" ? " (Pacote de Ano Novo)" : ""}`
    : fmtDataExtenso(r.event_date);
  const prazo = r.remaining_due_date ? fmtDataExtenso(r.remaining_due_date) : s.remaining_due_days != null ? fmtDataExtenso(addDays(r.event_date, -s.remaining_due_days)) : "a data combinada com a LOCADORA";
  const pct = String(r.deposit_percent).replace(".", ",") + "%";
  const v: Record<string, string> = {
    NUMERO_CONTRATO: number == null ? "—" : String(number).padStart(4, "0"),
    NOME_CLIENTE: c.name, CPF_CLIENTE: fmtCpf(c.cpf), TELEFONE_CLIENTE: fmtPhone(c.phone), EMAIL_CLIENTE: c.email || "não informado",
    ENDERECO_CLIENTE: addr, DATA_EVENTO: datas, HORARIO_EVENTO: fmtHorario(r.time_slot), CAPACIDADE: String(s.capacity),
    PRECO_SEMANA: fmtBRL(s.price_weekday), PRECO_FIM_DE_SEMANA: fmtBRL(s.price_weekend), PRECO_GAS: fmtBRL(s.addon_gas), PRECO_FLIPERAMA: fmtBRL(s.addon_fliperama),
    GAS: r.addon_gas ? "Sim" : "Não", FLIPERAMA: r.addon_fliperama ? "Sim" : "Não",
    VALOR_LOCACAO: fmtBRL(r.base_value), VALOR_ADICIONAIS: fmtBRL(r.addons_value), VALOR_TOTAL: fmtBRL(r.total_value),
    PERCENTUAL_SINAL: pct, VALOR_SINAL: fmtBRL(dep), VALOR_RESTANTE: fmtBRL(rest), PRAZO_RESTANTE: prazo,
    PIX_TIPO: pixTipo(s.pix_key_type), PIX_CHAVE: fmtPix(s.pix_key_type, s.pix_key), PIX_TITULAR: s.pix_holder, PIX_BANCO: s.pix_bank,
    DATA_ASSINATURA: fmtDataExtenso(todaySP()),
  };
  let t: string = tpl.body;
  for (const k of Object.keys(v)) t = t.split(`{{${k}}}`).join(v[k]);
  return t;
}

export function newToken(): string {
  const a = new Uint8Array(18); crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

/** Cria (ou atualiza, se ainda não foi assinado) o contrato da reserva. */
export function makeContract(db: DemoDB, resId: string): Row {
  let ct = db.t.contracts.find((x) => x.reservation_id === resId && x.status !== "cancelado");
  const tpl = db.t.contract_templates.find((t) => t.active);
  if (!tpl) throw new Error("Nenhum modelo de contrato ativo.");
  if (ct) {
    if (ct.status === "aguardando_assinatura") { ct.body = renderContract(db, resId, ct.number); ct.template_id = tpl.id; }
    return ct;
  }
  const n = ++db.meta.contractSeq;
  ct = {
    id: uid(), number: n, reservation_id: resId, template_id: tpl.id, token: newToken(), body: renderContract(db, resId, n),
    status: "aguardando_assinatura", signed_at: null, signer_name: null, signer_cpf: null, signature_png: null, signer_ip: null, signer_user_agent: null,
    viewed_at: null, created_by: "demo-user", created_at: nowISO(),
  };
  db.t.contracts.push(ct);
  return ct;
}

export function notify(db: DemoDB, kind: string, title: string, body: string | null, reservationId: string | null) {
  db.t.notifications.unshift({
    id: uid(), created_at: nowISO(), kind, title, body, url: reservationId ? `/admin?reserva=${reservationId}` : "/admin", reservation_id: reservationId, read_by: [],
  });
  if (db.t.notifications.length > 60) db.t.notifications.length = 60;
}
