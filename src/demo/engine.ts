/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Cliente de mentira com a mesma "cara" do supabase-js: from().select()…, rpc(), functions.invoke(),
 * storage e auth. Tudo roda no navegador, com dados fictícios guardados no localStorage.
 */
import { DEMO_CONTRACT_TEMPLATE } from "./contractTemplate";
import { DEMO_BASE, demoOrigin } from "./mode";
import {
  addDays, availability, calcPrice, calcPriceRange, cpfValido, dateIsBusy, depositOf, dow, fmtCpf, fmtPhone, makeContract, notify, nowISO, overview, phoneKey, recalcPayment, renderContract, settings, todaySP, uid,
  type DemoDB, type Row,
} from "./rules";
import { buildSeed, DEMO_USER_ID, DEMO_VERSION } from "./seed";

const KEY = "maljj-demo-db";
const LATENCY = 35;

/* ── Estado ──────────────────────────────────────────────────────────── */
let db: DemoDB;
const listeners = new Set<(table: string, ev: string, row: Row) => void>();

function nomeDaUrl(): string | undefined {
  try { return new URLSearchParams(window.location.search).get("nome")?.trim() || undefined; } catch { return undefined; }
}

function load(): DemoDB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as DemoDB;
      const stale = (Date.now() - new Date(d.seededAt + "T12:00:00Z").getTime()) / 864e5 > 6;
      if (d.v === DEMO_VERSION && !stale) return d;
    }
  } catch { /* começa de novo */ }
  return buildSeed(nomeDaUrl());
}

export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* sem espaço: segue só na memória */ }
}

export function resetDemo() {
  try { localStorage.removeItem(KEY); localStorage.removeItem("demo-push-on"); } catch { /* segue */ }
  try { sessionStorage.clear(); } catch { /* segue */ }
}

export const demoDb = () => db;

/* ── Utilidades ──────────────────────────────────────────────────────── */
const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const fail = (message: string, code?: string) => Object.assign(new Error(message), { code });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const money = (v: number) => Math.round(v * 100) / 100;

type Item = { star?: boolean; col?: string; alias?: string; rel?: string; inner?: Item[] };

function splitTop(s: string): string[] {
  const out: string[] = []; let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++; if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function parseSelect(s: string): Item[] {
  return splitTop(s).map((p) => {
    const m = p.match(/^(?:(\w+):)?(\w+)\(([\s\S]*)\)$/);
    if (m) return { alias: m[1], rel: m[2], inner: parseSelect(m[3]) };
    if (p === "*") return { star: true };
    return { col: p };
  });
}

const REL: Record<string, Record<string, { one: boolean; fk: string }>> = {
  contracts: { reservations: { one: true, fk: "reservation_id" } },
  receipts: { reservations: { one: true, fk: "reservation_id" } },
  payments: { reservations: { one: true, fk: "reservation_id" } },
  reservations: { clients: { one: true, fk: "client_id" }, payments: { one: false, fk: "reservation_id" } },
};

function project(table: string, row: Row, items: Item[]): Row {
  const out: Row = {};
  for (const it of items) {
    if (it.star) Object.assign(out, row);
    else if (it.col) out[it.col] = row[it.col];
    else if (it.rel) {
      const def = REL[table]?.[it.rel];
      if (!def) { out[it.alias ?? it.rel] = null; continue; }
      const key = it.alias ?? it.rel;
      if (def.one) {
        const t = db.t[it.rel].find((x) => x.id === row[def.fk]);
        out[key] = t ? project(it.rel, t, it.inner!) : null;
      } else {
        out[key] = db.t[it.rel].filter((x) => x[def.fk] === row.id).map((x) => project(it.rel!, x, it.inner!));
      }
    }
  }
  return out;
}

/* ── Consulta (PostgREST de mentira) ─────────────────────────────────── */
type Pred = (r: Row) => boolean;
const cmp = (a: any, b: any) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : a < b ? -1 : a > b ? 1 : 0);
const norm = (v: any) => (typeof v === "string" || typeof v === "number" ? v : v);

function opPred(col: string, op: string, val: any): Pred {
  switch (op) {
    case "eq": return (r) => r[col] != null && String(r[col]) === String(val);
    case "neq": return (r) => r[col] == null || String(r[col]) !== String(val);
    case "gt": return (r) => r[col] != null && norm(r[col]) > norm(val);
    case "gte": return (r) => r[col] != null && norm(r[col]) >= norm(val);
    case "lt": return (r) => r[col] != null && norm(r[col]) < norm(val);
    case "lte": return (r) => r[col] != null && norm(r[col]) <= norm(val);
    case "is": return (r) => (val === null || val === "null" ? r[col] == null : r[col] === val);
    case "ilike": { const re = new RegExp("^" + String(val).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$", "i"); return (r) => re.test(String(r[col] ?? "")); }
    default: throw fail("Filtro não suportado na demonstração: " + op);
  }
}

class Query implements PromiseLike<{ data: any; error: any }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private items: Item[] = [{ star: true }];
  private preds: Pred[] = [];
  private orders: [string, boolean][] = [];
  private lim?: number;
  private mode: "many" | "single" | "maybe" = "many";
  private payload: any;
  private returning = false;
  constructor(private table: string) {}

  select(cols = "*") { this.items = parseSelect(cols); if (this.op !== "select") this.returning = true; return this; }
  insert(rows: any) { this.op = "insert"; this.payload = rows; return this; }
  update(row: any) { this.op = "update"; this.payload = row; return this; }
  delete() { this.op = "delete"; return this; }
  upsert(rows: any) { return this.insert(rows); }
  eq(c: string, v: any) { this.preds.push(opPred(c, "eq", v)); return this; }
  neq(c: string, v: any) { this.preds.push(opPred(c, "neq", v)); return this; }
  gt(c: string, v: any) { this.preds.push(opPred(c, "gt", v)); return this; }
  gte(c: string, v: any) { this.preds.push(opPred(c, "gte", v)); return this; }
  lt(c: string, v: any) { this.preds.push(opPred(c, "lt", v)); return this; }
  lte(c: string, v: any) { this.preds.push(opPred(c, "lte", v)); return this; }
  is(c: string, v: any) { this.preds.push(opPred(c, "is", v)); return this; }
  ilike(c: string, v: string) { this.preds.push(opPred(c, "ilike", v)); return this; }
  in(c: string, vs: any[]) { const set = new Set(vs.map(String)); this.preds.push((r) => r[c] != null && set.has(String(r[c]))); return this; }
  or(expr: string) {
    const parts = splitTop(expr).map((p) => { const [col, op, ...rest] = p.split("."); return opPred(col, op, rest.join(".")); });
    this.preds.push((r) => parts.some((f) => f(r)));
    return this;
  }
  order(col: string, o?: { ascending?: boolean }) { this.orders.push([col, o?.ascending !== false]); return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }

  private base(): Row[] { return this.table === "reservation_overview" ? overview(db) : (db.t[this.table] ?? (() => { throw fail(`Tabela desconhecida: ${this.table}`); })()); }

  private exec(): any {
    const t = this.table;
    let rows: Row[] = [];
    if (this.op === "select") {
      rows = this.base().filter((r) => this.preds.every((p) => p(r)));
    } else {
      const store = db.t[t]; if (!store) throw fail(`Tabela desconhecida: ${t}`);
      if (this.op === "insert") {
        const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r: Row) => ({ ...r }));
        for (const r of list) { rows.push(beforeInsert(t, r)); }
        for (const r of rows) { store.push(r); afterWrite(t, "insert", r, null); }
      } else {
        const hit = store.filter((r) => this.preds.every((p) => p(r)));
        if (this.op === "update") {
          for (const r of hit) {
            const before = { ...r };
            const next = { ...r, ...this.payload };
            beforeUpdate(t, before, next);
            Object.assign(r, next);
            if ("updated_at" in before) r.updated_at = nowISO();
            afterWrite(t, "update", r, before);
          }
        } else {
          for (const r of hit) { store.splice(store.indexOf(r), 1); afterWrite(t, "delete", r, null); }
        }
        rows = hit;
      }
      persist();
      if (!this.returning) return { data: null, error: null };
    }
    for (const [c, asc] of [...this.orders].reverse()) rows = [...rows].sort((a, b) => (asc ? cmp(a[c], b[c]) : -cmp(a[c], b[c]) || (a[c] == null || b[c] == null ? cmp(b[c], a[c]) : 0)));
    if (this.lim != null) rows = rows.slice(0, this.lim);
    const out = rows.map((r) => project(t === "reservation_overview" ? "reservations" : t, r, this.items));
    if (this.mode === "many") return { data: clone(out), error: null };
    if (out.length === 1 || (this.mode === "maybe" && out.length <= 1)) return { data: clone(out[0] ?? null), error: null };
    if (this.mode === "maybe") throw fail("Mais de um resultado para maybeSingle.");
    throw fail("JSON object requested, multiple (or no) rows returned", "PGRST116");
  }

  then<A = any, B = never>(ok?: ((v: { data: any; error: any }) => A | PromiseLike<A>) | null, no?: ((e: any) => B | PromiseLike<B>) | null): Promise<A | B> {
    return sleep(LATENCY)
      .then(() => { try { return this.exec(); } catch (e: any) { return { data: null, error: { message: e.message, code: e.code } }; } })
      .then(ok, no);
  }
}

/* ── Gatilhos do banco ───────────────────────────────────────────────── */
function beforeInsert(t: string, r: Row): Row {
  const base: Row = { id: uid(), created_at: nowISO() };
  switch (t) {
    case "clients":
      if (r.cpf && db.t.clients.some((c) => c.cpf === r.cpf)) throw fail('duplicate key value violates unique constraint "clients_cpf_key"', "23505");
      return { ...base, cpf: null, phone: null, email: null, cep: null, street: null, number: null, complement: null, district: null, city: null, state: null, address_raw: null, notes: null, source: "painel", lead_source: null, ...r };
    case "reservations": {
      const row = { ...base, updated_at: nowISO(), status: "reservada", payment_status: "pendente", source: "painel", event_date_end: null, hold_until: null, deposit_method: null, review_requested_at: null, remaining_due_date: null, notes: null, cancelled_at: null, cancel_reason: null, import_data: null, ...r };
      checkDates(row);
      return row;
    }
    case "payments": return { ...base, kind: "outro", method: "pix", receipt_path: null, notes: null, ...r };
    case "blocks": return { ...base, source: "painel", ...r };
    case "holidays": return { ...base, auto: false, ...r };
    case "expenses": return { ...base, updated_at: nowISO(), paid: true, method: null, attachment_path: null, source: "manual", notes: null, ai_data: null, ...r };
    case "incomes": return { ...base, updated_at: nowISO(), method: null, attachment_path: null, source: "manual", notes: null, ai_data: null, ...r };
    case "push_subscriptions": return { ...base, last_ok_at: nowISO(), label: null, ...r };
    default: return { ...base, ...r };
  }
}

/** Gatilho tg_reservation_check_date: duas reservas não ocupam o mesmo dia. */
function checkDates(row: Row, old?: Row) {
  if (row.status === "cancelada") return;
  if (!old && row.source === "importacao") return;
  if (old && row.event_date === old.event_date && (row.event_date_end ?? row.event_date) === (old.event_date_end ?? old.event_date) && old.status !== "cancelada") return;
  for (let d = row.event_date; d <= (row.event_date_end ?? row.event_date); d = addDays(d, 1)) {
    if (dateIsBusy(db, d, row.id)) throw fail(`A data ${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)} já está ocupada.`, "P0001");
  }
}

function beforeUpdate(t: string, before: Row, next: Row) {
  if (t === "reservations") checkDates(next, before);
}

function afterWrite(t: string, op: string, r: Row, before: Row | null) {
  if (t === "payments") {
    recalcPayment(db, r.reservation_id);
    if (before && before.reservation_id !== r.reservation_id) recalcPayment(db, before.reservation_id);
  }
  if (t === "settings" && op === "update") { /* nada extra */ }
  for (const l of listeners) l(t, op.toUpperCase(), r);
}

/* ── Funções (rpc) ───────────────────────────────────────────────────── */
const ctByToken = (token: string) => db.t.contracts.find((c) => c.token === token);

function publicContract(token: string) {
  const ct = ctByToken(token);
  if (!ct) return null;
  const r = db.t.reservations.find((x) => x.id === ct.reservation_id)!;
  const c = db.t.clients.find((x) => x.id === r.client_id)!;
  const s = settings(db);
  const pays = db.t.payments.filter((p) => p.reservation_id === r.id);
  const paid = pays.reduce((a, p) => a + Number(p.amount), 0);
  const recs = db.t.receipts.filter((x) => x.reservation_id === r.id && x.status !== "aprovado").sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 5);
  if (!ct.viewed_at) { ct.viewed_at = nowISO(); persist(); }
  const dep = depositOf(r);
  return {
    number: ct.number, status: ct.status, body: ct.body, signed_at: ct.signed_at, signer_name: ct.signer_name, signature_png: ct.signature_png, signer_ip: ct.signer_ip,
    client_name: c.name, client_cpf: fmtCpf(c.cpf), client_phone: fmtPhone(c.phone), client_email: c.email,
    reservation: {
      event_date: r.event_date, event_date_end: r.event_date_end, kind: r.kind, time_slot: r.time_slot, addon_gas: r.addon_gas, addon_fliperama: r.addon_fliperama,
      base_value: r.base_value, addons_value: r.addons_value, total_value: r.total_value, deposit_percent: r.deposit_percent, deposit_value: dep,
      remaining_due_date: r.remaining_due_date ?? addDays(r.event_date, -(s.remaining_due_days ?? 7)), deposit_method: r.deposit_method,
      status: r.status, payment_status: r.payment_status, hold_until: r.hold_until, paid_total: paid, receipts_pending: db.t.receipts.filter((x) => x.reservation_id === r.id && x.status === "pendente").length,
      // usado pela página de pós-festa
    },
    payments: pays.sort((a, b) => (a.paid_at < b.paid_at ? -1 : 1)).map((p) => ({ amount: p.amount, paid_at: p.paid_at, kind: p.kind, method: p.method })),
    receipts: recs.map((x) => ({ status: x.status, created_at: x.created_at, amount: x.ai_amount })),
    pix: { key: s.pix_key, holder: s.pix_holder, bank: s.pix_bank, type: s.pix_key_type },
    capacity: s.capacity,
    google: s.google_place_id ? { place_id: s.google_place_id, rating: s.google_rating, count: s.google_reviews } : null,
  };
}

function firstKey(n: string) { return (n ?? "").trim().split(/\s+/)[0].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }

function publicCreateReservation(p: any) {
  const s = settings(db);
  const d: string = p.date; const kind: string = p.kind ?? "diaria"; let slot: string | null = p.time_slot ?? null;
  const gas = !!p.addon_gas, flip = !!p.addon_fliperama;
  const cl = p.client ?? {};
  const name = String(cl.name ?? "").trim().replace(/\s+/g, " ");
  const cpf = String(cl.cpf ?? "").replace(/\D/g, ""), phone = String(cl.phone ?? "").replace(/\D/g, ""), email = String(cl.email ?? "").trim().toLowerCase();
  const cep = String(cl.cep ?? "").replace(/\D/g, "") || null;
  const today = todaySP();
  if (!d || d < addDays(today, 1)) throw fail("Escolha uma data a partir de amanhã.");
  if (d > addDays(today, 800)) throw fail("Data muito distante.");
  if (!["diaria", "natal", "ano_novo"].includes(kind)) throw fail("Tipo de reserva inválido.");
  if (kind === "natal" && d.slice(5) !== "12-24") throw fail("O pacote de Natal começa em 24/12.");
  if (kind === "ano_novo" && d.slice(5) !== "12-31") throw fail("O pacote de Ano Novo começa em 31/12.");
  if (kind === "diaria" && ["12-24", "12-25", "12-31", "01-01"].includes(d.slice(5))) throw fail("Essa data faz parte de um pacote de fim de ano.");
  if (kind === "diaria" && (!slot || !s.time_slots.includes(slot))) throw fail("Escolha um dos horários.");
  if (kind !== "diaria") slot = null;
  if (name.length < 5 || !name.includes(" ") || name.length > 120) throw fail("Informe o nome completo.");
  if (!cpfValido(cpf)) throw fail("CPF inválido.");
  if (![10, 11].includes(phone.length)) throw fail("Telefone inválido.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) throw fail("E-mail inválido.");
  if (cep && cep.length !== 8) throw fail("CEP inválido.");
  if (db.t.reservations.filter((r) => r.source === "site" && r.created_at > new Date(Date.now() - 36e5).toISOString()).length >= 30) throw fail("Recebemos muitas reservas agora. Tente de novo em alguns minutos.");
  const dEnd = kind === "diaria" ? null : addDays(d, 1);
  for (let x = d; x <= (dEnd ?? d); x = addDays(x, 1)) if (dateIsBusy(db, x)) throw fail("Essa data acabou de ser reservada. Escolha outra.");

  let client = db.t.clients.find((c) => c.cpf === cpf)
    ?? db.t.clients.find((c) => (phoneKey(c.phone) === phoneKey(phone) || (c.email ?? "").toLowerCase() === email) && (firstKey(c.name) === firstKey(name) || (phoneKey(c.phone) === phoneKey(phone) && (c.email ?? "").toLowerCase() === email)));
  let strong = false;
  if (client?.cpf && client.cpf !== cpf) client = undefined;
  else if (client?.cpf === cpf) {
    strong = phoneKey(client.phone) === phoneKey(phone) || (client.email ?? "").toLowerCase() === email;
    if (!strong) throw fail("Já existe um cadastro com esse CPF e outro telefone. Fale com a gente pelo WhatsApp para confirmar seus dados.");
  }
  if (client && db.t.reservations.filter((r) => r.client_id === client!.id && r.status === "pre_reserva").length >= 2) throw fail("Você já tem pré-reservas aguardando o sinal. Fale com a gente pelo WhatsApp.");
  const pr = calcPrice(db, d, kind, gas, flip);
  if (pr.total_value == null) throw fail("Valor do pacote ainda não definido. Fale com a gente pelo WhatsApp.");
  const addr = { cep, street: cl.street || null, number: cl.number || null, complement: cl.complement || null, district: cl.district || null, city: cl.city || null, state: cl.state ? String(cl.state).toUpperCase() : null };
  if (!client) {
    client = beforeInsert("clients", { name, cpf, phone, email, ...addr, source: "site" });
    db.t.clients.push(client);
  } else if (strong) {
    Object.assign(client, { phone, email, ...(cep ? addr : {}) });
  } else {
    client.cpf = client.cpf ?? cpf; client.phone = client.phone || phone; client.email = client.email || email;
  }
  const res = beforeInsert("reservations", {
    client_id: client.id, event_date: d, event_date_end: dEnd, kind, time_slot: slot, addon_gas: gas, addon_fliperama: flip, base_value: pr.base_value, addons_value: pr.addons_value, total_value: pr.total_value,
    deposit_percent: s.deposit_percent, status: "pre_reserva", payment_status: "pendente", source: "site", hold_until: new Date(Date.now() + s.hold_hours * 36e5).toISOString(),
  });
  db.t.reservations.push(res);
  const ct = makeContract(db, res.id);
  const hora = slot ? slot.split("-").map((x: string) => x.replace(":00", "h")).join(" às ") : "pacote";
  notify(db, "reserva_site", "Nova pré-reserva pelo site", `${name} · ${hora} · ${pr.total_value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}. Aguardando assinatura e sinal.`, res.id);
  emitNotif();
  return { token: ct.token };
}

function emitNotif() { const n = db.t.notifications[0]; for (const l of listeners) l("notifications", "INSERT", n); }

function resolveConflict(keepId: string) {
  const k = db.t.reservations.find((r) => r.id === keepId);
  if (!k) throw fail("Reserva não encontrada.");
  if (k.status === "cancelada") throw fail("Esta reserva está cancelada; reative-a antes.");
  const who = db.t.clients.find((c) => c.id === k.client_id)?.name ?? "outra cliente";
  let n = 0;
  for (const r of db.t.reservations) {
    if (r.id === k.id || r.status === "cancelada") continue;
    if (r.event_date <= (k.event_date_end ?? k.event_date) && (r.event_date_end ?? r.event_date) >= k.event_date) {
      r.status = "cancelada"; r.cancelled_at = nowISO(); r.cancel_reason = `Conflito de data: ficou a reserva de ${who}.`; n++;
    }
  }
  return n;
}

function readReceipt(receiptId: string) {
  const rc = db.t.receipts.find((x) => x.id === receiptId);
  if (!rc) throw fail("Comprovante não encontrado.");
  const r = db.t.reservations.find((x) => x.id === rc.reservation_id)!;
  const c = db.t.clients.find((x) => x.id === r.client_id)!;
  const paid = db.t.payments.filter((p) => p.reservation_id === r.id).reduce((a, p) => a + Number(p.amount), 0);
  const dep = depositOf(r) ?? 0;
  const need = money(paid + 0.005 < dep ? dep - paid : Math.max((r.total_value ?? 0) - paid, 0));
  const e2e = "E18236120" + "2026" + String(Math.floor(Math.random() * 1e12)).padStart(12, "0");
  Object.assign(rc, {
    ai_status: "confere", ai_amount: need, ai_paid_at: nowISO(), ai_e2e: e2e, ai_notes: [], ai_checked_at: nowISO(),
    ai_data: { valor: need, data: todaySP(), hora: new Date().toTimeString().slice(0, 5), status_transacao: "concluida", tipo: "pix", pagador_nome: c.name, pagador_documento: "***." + String(c.cpf).slice(3, 6) + ".***-**", pagador_banco: "Nubank", recebedor_nome: "ESPACO MALJJ (DEMONSTRACAO)", recebedor_documento: "12.345.678/0001-95", recebedor_chave: null, recebedor_banco: "Banco Demonstração", id_transacao: e2e },
  });
  let auto = false;
  if (settings(db).receipt_auto_confirm && rc.status === "pendente") {
    const pay = beforeInsert("payments", { reservation_id: r.id, amount: need, paid_at: todaySP(), kind: paid + 0.005 < dep ? "sinal" : "restante", method: "pix", created_by: DEMO_USER_ID });
    db.t.payments.push(pay); recalcPayment(db, r.id);
    Object.assign(rc, { status: "aprovado", payment_id: pay.id, reviewed_at: nowISO() });
    notify(db, "pagamento", `Pagamento confirmado: ${need.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`, `${c.name} · confirmado automaticamente pela leitura do comprovante.`, r.id);
    emitNotif(); auto = true;
  }
  persist();
  return { status: "confere", notes: [], valor: need, auto_confirmed: auto };
}

const rpcs: Record<string, (a: any) => any> = {
  public_booking_info: () => { const s = settings(db); return { price_weekday: s.price_weekday, price_weekend: s.price_weekend, addon_gas: s.addon_gas, addon_fliperama: s.addon_fliperama, package_natal: s.package_natal, package_ano_novo: s.package_ano_novo, deposit_percent: s.deposit_percent, hold_hours: s.hold_hours, capacity: s.capacity, time_slots: s.time_slots, google: s.google_place_id ? { place_id: s.google_place_id, rating: s.google_rating, count: s.google_reviews } : null }; },
  get_availability: (a) => availability(db, a.p_from, a.p_to),
  date_is_busy: (a) => dateIsBusy(db, a.p_date, a.p_ignore),
  calc_price: (a) => [calcPrice(db, a.p_date, a.p_kind, a.p_gas, a.p_fliperama)],
  calc_price_range: (a) => [calcPriceRange(db, a.p_start, a.p_end, a.p_kind, a.p_gas, a.p_fliperama)],
  create_contract: (a) => { if (!db.t.reservations.some((r) => r.id === a.p_reservation)) throw fail("Reserva não encontrada"); return makeContract(db, a.p_reservation); },
  reissue_contract: (a) => {
    const r = db.t.reservations.find((x) => x.id === a.p_reservation);
    if (!r) throw fail("Reserva não encontrada.");
    if (r.status === "cancelada") throw fail("A reserva está cancelada.");
    for (const c of db.t.contracts) if (c.reservation_id === r.id && c.status !== "cancelado") c.status = "cancelado";
    return makeContract(db, r.id).token;
  },
  resolve_conflict: (a) => resolveConflict(a.p_keep),
  delete_reservation: (a) => {
    const id = a.p_reservation;
    if (!db.t.reservations.some((r) => r.id === id)) throw fail("Reserva não encontrada.");
    const paths = [...db.t.receipts.filter((x) => x.reservation_id === id).map((x) => x.path), ...db.t.payments.filter((x) => x.reservation_id === id).map((x) => x.receipt_path)].filter(Boolean);
    const n = { contracts: 0, payments: 0, receipts: 0 };
    const del = (t: string, f: (r: Row) => boolean, k?: keyof typeof n) => { const before = db.t[t].length; db.t[t] = db.t[t].filter((r) => !f(r)); if (k) n[k] = before - db.t[t].length; };
    del("receipts", (x) => x.reservation_id === id, "receipts"); del("payments", (x) => x.reservation_id === id, "payments"); del("contracts", (x) => x.reservation_id === id, "contracts");
    del("notifications", (x) => x.reservation_id === id); del("reservations", (x) => x.id === id);
    return { paths, ...n };
  },
  public_get_contract: (a) => publicContract(a.p_token),
  public_sign_contract: (a) => {
    const ct = ctByToken(a.p_token);
    if (!ct) throw fail("Contrato não encontrado.");
    if (ct.status === "assinado") throw fail("Este contrato já foi assinado.");
    if (ct.status === "cancelado") throw fail("Este contrato foi cancelado.");
    const r = db.t.reservations.find((x) => x.id === ct.reservation_id)!;
    if (r.status === "cancelada") throw fail("Esta reserva foi cancelada.");
    if (String(a.p_signer_name ?? "").trim().length < 5) throw fail("Informe seu nome completo.");
    if (!/^data:image\/png;base64,/.test(a.p_signature_png ?? "") || a.p_signature_png.length > 400000) throw fail("Faça sua rubrica no quadro.");
    const c = db.t.clients.find((x) => x.id === r.client_id)!;
    Object.assign(ct, { status: "assinado", signed_at: nowISO(), signer_name: String(a.p_signer_name).trim(), signer_cpf: c.cpf, signature_png: a.p_signature_png, signer_ip: "187.20.31.42", signer_user_agent: navigator.userAgent.slice(0, 200) });
    notify(db, "contrato_assinado", "Contrato assinado", `${c.name} assinou o contrato.`, r.id);
    emitNotif();
    return { ok: true };
  },
  public_choose_payment: (a) => {
    if (!["pix", "dinheiro"].includes(a.p_method)) throw fail("Forma de pagamento inválida.");
    const ct = ctByToken(a.p_token);
    if (!ct || ct.status === "cancelado") throw fail("Contrato não encontrado.");
    if (ct.status !== "assinado") throw fail("Assine o contrato antes de escolher o pagamento.");
    const r = db.t.reservations.find((x) => x.id === ct.reservation_id)!;
    if (r.status === "cancelada") throw fail("Esta reserva foi cancelada.");
    if (!["sinal_pago", "pago"].includes(r.payment_status)) r.deposit_method = a.p_method;
    return { ok: true };
  },
  public_register_receipt: (a) => {
    const ct = ctByToken(a.p_token);
    if (!ct || ct.status === "cancelado") throw fail("Contrato não encontrado.");
    if (String(a.p_path).split("/")[0] !== a.p_token) throw fail("Arquivo inválido.");
    if (db.t.receipts.filter((x) => x.contract_id === ct.id).length >= 10) throw fail("Limite de envios atingido.");
    const row = { id: uid(), reservation_id: ct.reservation_id, contract_id: ct.id, path: a.p_path, mime: a.p_mime, size: a.p_size, source: "cliente", status: "pendente", ai_data: null, ai_status: "lendo", ai_amount: null, ai_paid_at: null, ai_e2e: null, ai_notes: null, ai_checked_at: null, note: null, payment_id: null, created_at: nowISO() };
    db.t.receipts.push(row);
    const r = db.t.reservations.find((x) => x.id === ct.reservation_id)!;
    const c = db.t.clients.find((x) => x.id === r.client_id)!;
    notify(db, "comprovante", "Comprovante recebido", `${c.name} enviou um comprovante. A IA está conferindo; confirme o pagamento na ficha da reserva.`, r.id);
    emitNotif();
    return { ok: true, id: row.id };
  },
  public_create_reservation: (a) => publicCreateReservation(a.p),
  notifications_mark_read: (a) => { for (const n of db.t.notifications) if ((!a.p_ids || a.p_ids.includes(n.id)) && !n.read_by.includes(DEMO_USER_ID)) n.read_by = [...n.read_by, DEMO_USER_ID]; return null; },
  google_status: () => {
    const g = db.meta.google;
    return { status: g.connected ? "conectado" : "desconectado", email: g.email, connected_at: g.connected_at, last_sync_at: g.last_sync_at, last_error: null, has_calendar: g.connected, drive: g.connected && g.drive, pending: 0, failed: 0 };
  },
  google_resync: () => { db.meta.google.last_sync_at = nowISO(); return db.t.reservations.filter((r) => r.status !== "cancelada" && (r.event_date_end ?? r.event_date) >= todaySP()).length; },
  google_disconnect: () => { db.meta.google = { connected: false, drive: false, email: null, connected_at: null, last_sync_at: null }; return null; },
  push_public_key: () => "demo",
  finish_tour: () => { const p = db.t.profiles[0]; p.tour_done_at = nowISO(); return p.tour_done_at; },
  mark_password_changed: (a) => { const p = db.t.profiles[0]; p.must_change_password = false; p.password_changed_at = nowISO(); if (a?.p_full_name) p.full_name = a.p_full_name; return null; },
  site_metrics: (a) => siteMetrics(a.p_from, a.p_to),
};

/** Números de exemplo para a tela de métricas do site. */
function siteMetrics(from: string, to: string) {
  const days = Math.max(1, Math.min(90, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 864e5)));
  const f = days / 7;
  const k = (n: number) => Math.round(n * f);
  const dias = Array.from({ length: Math.min(days, 90) }, (_, i) => {
    const d = new Date(new Date(to).getTime() - (days - i) * 864e5).toISOString().slice(0, 10);
    const w = (i * 37) % 7;
    return { dia: d, visitantes: 22 + ((i * 53) % 41) + (w === 5 ? 18 : 0), reservas: w === 3 || w === 6 ? 1 : 0 };
  });
  return {
    kpis: { visitantes: k(182), visitas: k(214), abriram_reserva: k(61), escolheram_data: k(34), viram_espaco: k(30), viram_valor: k(22), comecaram_dados: k(9), concluiram: Math.max(1, k(3)), cliques_whatsapp: k(14), pessoas_whatsapp: k(11), viram_incluso: k(13), viram_mapa: k(8), contratos_assinados: Math.max(1, k(2)), comprovantes: Math.max(1, k(2)) },
    reservas_valor: Math.max(1, k(3)) * 1250,
    canais: [
      { canal: "Instagram", visitas: k(168), visitantes: k(150), reservas: Math.max(1, k(2)), receita: Math.max(1, k(2)) * 1250, campanhas: [{ nome: "link_na_bio", visitas: k(140) }, { nome: "stories", visitas: k(28) }] },
      { canal: "Google", visitas: k(28), visitantes: k(25), reservas: Math.max(0, k(1)), receita: Math.max(0, k(1)) * 900, campanhas: [] },
      { canal: "Direto", visitas: k(18), visitantes: k(16), reservas: 0, receita: 0, campanhas: [] },
    ],
    campos: [{ campo: "nome", visitas: k(9) }, { campo: "cpf", visitas: k(7) }, { campo: "telefone", visitas: k(6) }, { campo: "email", visitas: k(5) }, { campo: "cep", visitas: k(4) }, { campo: "numero", visitas: k(3) }],
    hesitacao: [{ tela: "agenda", visitas: k(61), voltaram: k(12), media: 1.3 }, { tela: "espaco", visitas: k(30), voltaram: k(9), media: 1.4 }, { tela: "valor", visitas: k(22), voltaram: k(2), media: 1.1 }, { tela: "incluso", visitas: k(13), voltaram: 0, media: 1.0 }, { tela: "dados", visitas: k(9), voltaram: k(1), media: 1.1 }],
    dias,
    aparelhos: [{ aparelho: "celular", visitas: k(196) }, { aparelho: "computador", visitas: k(18) }],
    no_app: [{ app: "Instagram", visitas: k(150) }, { app: "WhatsApp", visitas: k(14) }],
  };
}

/* ── Edge Functions ──────────────────────────────────────────────────── */
const fns: Record<string, (b: any) => Promise<any> | any> = {
  "ler-comprovante": async (b) => { await sleep(1100); return readReceipt(b.receipt_id); },
  "importar-modelo": async () => { await sleep(900); return { body: DEMO_CONTRACT_TEMPLATE }; },
  "ler-financeiro": async () => {
    await sleep(1300);
    const today = todaySP(); const cat = (n: string) => db.t.expense_categories.find((c) => c.name === n)?.id ?? null;
    return {
      tipo_documento: "extrato", resumo: "Extrato do banco com 4 movimentações dos últimos dias (exemplo da demonstração).",
      lancamentos: [
        { tipo: "entrada", valor: 270, data: addDays(today, -2), descricao: "Pix recebido de Bruna Costa Lima", categoria: null, forma: "pix", contraparte: "Bruna Costa Lima", id_transacao: "E1", category_id: null, repetido: false, futura: false, reserva: null },
        { tipo: "despesa", valor: 89.9, data: addDays(today, -1), descricao: "Internet fibra", categoria: "Outros", forma: "boleto", contraparte: "Provedor", id_transacao: null, category_id: cat("Outros"), repetido: false, futura: false, reserva: null },
        { tipo: "despesa", valor: 214.5, data: addDays(today, -1), descricao: "Compra de material de limpeza", categoria: "Limpeza", forma: "cartao", contraparte: "Atacadista", id_transacao: null, category_id: cat("Limpeza"), repetido: false, futura: false, reserva: null },
        { tipo: "despesa", valor: 2.5, data: addDays(today, -1), descricao: "Tarifa bancária", categoria: "Outros", forma: "outro", contraparte: "Banco", id_transacao: null, category_id: cat("Outros"), repetido: false, futura: false, reserva: null },
      ],
    };
  },
  notificar: async () => ({ sent: 1, devices: 1 }),
  backup: async () => {
    await sleep(1400);
    const files = ["todas-as-reservas.pdf", "todas-as-reservas.csv", "clientes.csv", "pagamentos.csv", "despesas-e-entradas.csv", "dados-completos.json"];
    const drive = db.meta.google.connected && db.meta.google.drive;
    db.t.backups.unshift({ id: uid(), created_at: nowISO(), trigger: "manual", status: drive ? "ok" : "parcial", storage_prefix: nowISO().slice(0, 10) + "_" + new Date().toTimeString().slice(0, 5).replace(":", "h"), drive_folder_url: drive ? "https://drive.google.com/" : null, files: files.map((name) => ({ name, size: 20000, drive })), counts: { reservations: db.t.reservations.length, clients: db.t.clients.length }, error: drive ? null : "Google Drive não liberado" });
    return { ok: true, drive, drive_error: drive ? null : "Drive não liberado" };
  },
  "google-oauth-start": async (b) => {
    await sleep(600);
    db.meta.google = { connected: true, drive: true, email: "agenda.espaco@gmail.com", connected_at: nowISO(), last_sync_at: nowISO() };
    persist();
    const path = b?.to === "tour" ? "/admin?google=ok" : "/admin/configuracoes?aba=google&google=ok";
    return { url: demoOrigin() + path };
  },
};

/* ── Armazenamento de arquivos (só na memória) ───────────────────────── */
const files = new Map<string, string>();
function placeholderUrl(bucket: string, path: string, download?: string): string {
  const k = bucket + "/" + path;
  if (files.has(k)) return files.get(k)!;
  if (bucket === "backups") return URL.createObjectURL(new Blob([`Arquivo de exemplo da demonstração (${download ?? path}).\nNo sistema real, aqui estão os seus dados.`], { type: "text/plain" }));
  const label = bucket === "financeiro" ? "Nota fiscal de exemplo" : "Comprovante de Pix de exemplo";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="640" viewBox="0 0 480 640"><rect width="480" height="640" fill="#f7f4ee"/><rect x="24" y="24" width="432" height="592" rx="18" fill="#fff" stroke="#e4ddcf"/><circle cx="240" cy="110" r="38" fill="#2bb673"/><path d="M222 110l13 13 25-27" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text x="240" y="190" font-family="Arial" font-size="22" font-weight="700" text-anchor="middle" fill="#2a2420">${label}</text><text x="240" y="222" font-family="Arial" font-size="15" text-anchor="middle" fill="#7a6f63">Imagem ilustrativa — demonstração</text><g font-family="Arial" font-size="16" fill="#2a2420"><text x="56" y="300">Valor</text><text x="424" y="300" text-anchor="end" font-weight="700">R$ 270,00</text><text x="56" y="340">Tipo</text><text x="424" y="340" text-anchor="end">Pix</text><text x="56" y="380">Recebedor</text><text x="424" y="380" text-anchor="end">Espaço Maljj (demonstração)</text></g></svg>`;
  return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
}

/* ── Cliente de mentira ──────────────────────────────────────────────── */
const SESSION = {
  access_token: "demo", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 36000, refresh_token: "demo",
  user: { id: DEMO_USER_ID, aud: "authenticated", role: "authenticated", email: "demonstracao@espacomaljj.com.br", app_metadata: { provider: "demo" }, user_metadata: {}, created_at: new Date().toISOString() },
};

export function createDemoClient() {
  db = load();
  const nome = nomeDaUrl();
  if (nome && db.t.profiles[0].full_name !== nome.slice(0, 40)) db.t.profiles[0].full_name = nome.slice(0, 40);
  persist();

  // Outra aba mexeu nos dados (por exemplo, a cliente assinando o contrato): atualiza aqui também.
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY || !e.newValue) return;
    try {
      db = JSON.parse(e.newValue) as DemoDB;
      for (const l of listeners) l("notifications", "INSERT", db.t.notifications[0]);
      window.dispatchEvent(new CustomEvent("demo-db-changed"));
    } catch { /* ignora */ }
  });

  const result = (data: any, error: any = null) => ({ data, error });
  return {
    from: (t: string) => new Query(t),
    rpc: async (name: string, args: any = {}) => {
      await sleep(LATENCY);
      const fn = rpcs[name];
      if (!fn) return result(null, { message: `Função não disponível na demonstração: ${name}` });
      try { const out = clone(fn(args)); persist(); return result(out ?? null); } catch (e: any) { return result(null, { message: e.message, code: e.code }); }
    },
    functions: {
      invoke: async (name: string, opts: any = {}) => {
        const fn = fns[name];
        if (!fn) return result(null, { message: `Função não disponível na demonstração: ${name}` });
        try { const out = await fn(opts.body ?? {}); persist(); return result(out); } catch (e: any) { return result({ error: e.message }, { message: e.message }); }
      },
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, file: Blob) => { try { files.set(bucket + "/" + path, URL.createObjectURL(file)); } catch { /* segue */ } return result({ path }); },
        createSignedUrl: async (path: string, _s: number, o?: { download?: string }) => result({ signedUrl: placeholderUrl(bucket, path, o?.download) }),
        remove: async () => result([]),
      }),
    },
    auth: {
      getSession: async () => result({ session: SESSION }),
      getUser: async () => result({ user: SESSION.user }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { /* nada */ } } } }),
      signInWithPassword: async () => result({ session: SESSION, user: SESSION.user }),
      signOut: async () => ({ error: null }),
      updateUser: async () => result({ user: SESSION.user }),
    },
    channel: () => {
      const subs: ((t: string, ev: string, row: Row) => void)[] = [];
      const ch: any = {
        on(_type: string, opts: { table?: string; event?: string }, cb: (p: any) => void) {
          const l = (t: string, ev: string, row: Row) => { if ((!opts.table || opts.table === t) && (!opts.event || opts.event === "*" || opts.event === ev)) cb({ new: row, eventType: ev }); };
          subs.push(l); listeners.add(l); return ch;
        },
        subscribe(cb?: (s: string) => void) { cb?.("SUBSCRIBED"); return ch; },
        _drop() { subs.forEach((l) => listeners.delete(l)); },
      };
      return ch;
    },
    removeChannel: async (ch: any) => { ch?._drop?.(); return "ok"; },
  };
}

export { DEMO_BASE };
