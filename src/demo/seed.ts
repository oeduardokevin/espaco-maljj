/* eslint-disable @typescript-eslint/no-explicit-any */
import { DEMO_CONTRACT_TEMPLATE } from "./contractTemplate";
import { addDays, calcPriceRange, depositOf, dow, newToken, notify, nowISO, recalcPayment, renderContract, todaySP, uid, type DemoDB, type Row } from "./rules";

export const DEMO_VERSION = 3;
export const DEMO_USER_ID = "demo-user";
/** Links fixos dos contratos de exemplo (aparecem na barra da demonstração). */
export const TOKENS = { assinar: "demo-para-assinar", acompanhar: "demo-em-andamento", posFesta: "demo-pos-festa" };

function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function cpfFrom(base9: string): string {
  const d = base9.split("").map(Number);
  let s = 0; for (let i = 0; i < 9; i++) s += d[i] * (10 - i);
  const a = ((s * 10) % 11) % 10; d.push(a);
  s = 0; for (let i = 0; i < 10; i++) s += d[i] * (11 - i);
  const b = ((s * 10) % 11) % 10; d.push(b);
  return d.join("");
}

function easter(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function signaturePng(name: string): string {
  try {
    const cv = document.createElement("canvas"); cv.width = 420; cv.height = 160;
    const g = cv.getContext("2d")!;
    g.strokeStyle = "#1f1a17"; g.lineWidth = 3; g.lineCap = "round"; g.lineJoin = "round";
    const seed = [...name].reduce((s, ch) => s + ch.charCodeAt(0), 0);
    g.beginPath(); g.moveTo(30, 110);
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      g.lineTo(30 + t * 340, 95 - Math.sin(t * (7 + (seed % 4))) * (26 - t * 8) + Math.cos(t * 13 + seed) * 6);
    }
    g.stroke(); g.beginPath(); g.moveTo(60, 128); g.quadraticCurveTo(200, 138, 360, 118); g.stroke();
    return cv.toDataURL("image/png");
  } catch {
    return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==";
  }
}

const NOMES = [
  "Camila Rocha Ferreira", "Bruna Costa Lima", "Daniela Souza Alves", "Fernanda Lima Duarte", "Gabriela Martins Reis", "Helena Duarte Campos",
  "Isabela Nunes Prado", "Juliana Prado Teixeira", "Karen Dias Moreira", "Larissa Gomes Pires", "Marina Teixeira Lopes", "Natália Reis Barbosa",
  "Olívia Campos Faria", "Patrícia Nunes Melo", "Renata Faria Cardoso", "Sabrina Melo Araújo", "Tatiane Lopes Ribeiro", "Vanessa Pires Cunha",
  "Ana Paula Ribeiro", "Elaine Rocha Santos", "Mariana Azevedo", "Luciana Barros Dias", "Priscila Mendes Rocha", "Débora Castro Lima",
  "Rafaela Monteiro", "Aline Freitas Costa", "Simone Cavalcanti", "Viviane Carvalho",
];
const BAIRROS = ["Centro", "Jardim Alterosa", "Vila Maria", "Santa Cruz", "Industrial", "Vale Verde", "Novo Horizonte", "Palmeiras"];
const CIDADES = ["Ribeirão das Neves", "Belo Horizonte", "Contagem", "Betim", "Santa Luzia"];
const RUAS = ["Rua das Acácias", "Rua Minas Gerais", "Av. Brasil", "Rua das Flores", "Rua São Paulo", "Rua Tiradentes", "Rua Bahia", "Rua dos Ipês"];
const LEADS = ["instagram", "whatsapp", "indicacao", "google", "instagram", "passou_na_frente", "indicacao", "facebook"];

export function buildSeed(nome?: string): DemoDB {
  const R = rng(20261109);
  const today = todaySP();
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const ago = (days: number, h = 10) => iso(now - days * 864e5 - (10 - h) * 36e5);

  const db: DemoDB = {
    v: DEMO_VERSION, seededAt: today,
    meta: { contractSeq: 0, google: { connected: false, drive: false, email: null, connected_at: null, last_sync_at: null } },
    t: { profiles: [], settings: [], clients: [], reservations: [], payments: [], receipts: [], contracts: [], contract_templates: [], blocks: [], holidays: [], expenses: [], incomes: [], expense_categories: [], notifications: [], push_subscriptions: [], backups: [] },
  };
  const T = db.t;

  T.profiles.push({ id: DEMO_USER_ID, email: "demonstracao@espacomaljj.com.br", full_name: (nome || "Visitante").trim().slice(0, 40) || "Visitante", role: "owner", must_change_password: false, password_changed_at: nowISO(), tour_done_at: null, created_at: nowISO() });

  T.settings.push({
    id: 1, price_weekday: 500, price_weekend: 900, addon_gas: 40, addon_fliperama: 30, package_natal: 2200, package_ano_novo: 2500,
    deposit_percent: 30, hold_hours: 24, remaining_due_days: 7, capacity: 100, time_slots: ["09:00-21:00", "10:00-22:00", "11:00-23:00"],
    pix_key: "12345678000195", pix_key_type: "cnpj", pix_holder: "Espaço MALJJ (demonstração)", pix_bank: "Banco Demonstração",
    receipt_auto_confirm: false, backup_email: null,
    google_place_id: "ChIJnQkogsmPpgARQ6GuoWhajww", google_rating: 5, google_reviews: 83, google_reviews_at: today,
  });

  T.contract_templates.push({ id: "tpl-demo", name: "Contrato 2027", body: DEMO_CONTRACT_TEMPLATE, active: true, updated_at: ago(30) });

  /* Feriados do ano atual e do próximo */
  const y0 = Number(today.slice(0, 4));
  for (const y of [y0, y0 + 1]) {
    const e = easter(y);
    const list: [string, string, string, boolean][] = [
      [`${y}-01-01`, "Confraternização Universal", "nacional", true], [addDays(e, -48), "Carnaval (segunda)", "facultativo", false], [addDays(e, -47), "Carnaval (terça)", "facultativo", false],
      [addDays(e, -2), "Sexta-feira Santa", "nacional", true], [`${y}-04-21`, "Tiradentes", "nacional", true], [`${y}-05-01`, "Dia do Trabalho", "nacional", true],
      [addDays(e, 60), "Corpus Christi", "facultativo", false], [`${y}-09-07`, "Independência do Brasil", "nacional", true], [`${y}-10-12`, "Nossa Senhora Aparecida", "nacional", true],
      [`${y}-11-02`, "Finados", "nacional", true], [`${y}-11-15`, "Proclamação da República", "nacional", true], [`${y}-11-20`, "Dia Nacional de Zumbi e da Consciência Negra", "nacional", true],
      [`${y}-12-25`, "Natal", "nacional", true],
    ];
    for (const [date, name, scope, active] of list) T.holidays.push({ id: uid(), date, name, scope, active, auto: true });
  }

  /* Clientes */
  NOMES.forEach((name, i) => {
    const first = name.split(" ")[0].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const cidade = CIDADES[i % CIDADES.length];
    T.clients.push({
      id: `cli-${i + 1}`, name, cpf: cpfFrom(String(100000000 + i * 7919123).slice(0, 9)),
      phone: `3190000${String(i + 1).padStart(4, "0")}`, email: `${first}${i + 1}@exemplo.com.br`,
      cep: "33900000", street: RUAS[i % RUAS.length], number: String(20 + ((i * 37) % 480)), complement: i % 5 === 0 ? "Apto 201" : null,
      district: BAIRROS[i % BAIRROS.length], city: cidade, state: "MG", address_raw: null, notes: null,
      source: i % 3 === 0 ? "site" : "painel", lead_source: LEADS[i % LEADS.length], created_at: ago(120 - i * 3),
    });
  });
  let cli = 0;
  const nextClient = () => T.clients[(cli++ * 7 + 3) % T.clients.length];

  /* ── Reservas ───────────────────────────────────────────────────────── */
  const used = new Set<string>();
  const slots = ["09:00-21:00", "10:00-22:00", "11:00-23:00"];
  const pending: { res: Row; sign: boolean; signedAt: string | null; token?: string }[] = [];

  type Stage = "quitado" | "sinal_pago" | "assinado" | "aguardando" | "sem_contrato" | "pre_reserva" | "nao_informado";
  function add(o: { date: string; end?: string | null; kind?: string; client?: Row; stage: Stage; source?: string; slot?: string | null; gas?: boolean; flip?: boolean; token?: string; holdHours?: number; createdDaysAgo?: number; notes?: string | null }) {
    const kind = o.kind ?? "diaria";
    const client = o.client ?? nextClient();
    const slot = kind === "diaria" ? (o.slot ?? slots[Math.floor(R() * 3)]) : null;
    const gas = o.gas ?? R() < 0.45, flip = o.flip ?? R() < 0.25;
    const pr = calcPriceRange(db, o.date, o.end ?? null, kind, gas, flip);
    const created = Math.min(now - 3600e3, new Date(o.date + "T12:00:00Z").getTime() - (o.createdDaysAgo ?? 25 + Math.floor(R() * 60)) * 864e5);
    const res: Row = {
      id: uid(), client_id: client.id, event_date: o.date, event_date_end: kind !== "diaria" ? addDays(o.date, 1) : o.end ?? null, kind, time_slot: slot,
      addon_gas: gas, addon_fliperama: flip, base_value: pr.base_value, addons_value: pr.addons_value, total_value: pr.total_value, deposit_percent: 30,
      status: o.stage === "pre_reserva" ? "pre_reserva" : "reservada",
      payment_status: o.stage === "nao_informado" ? "nao_informado" : "pendente",
      remaining_due_date: null, source: o.source ?? (o.stage === "nao_informado" ? "importacao" : o.stage === "pre_reserva" ? "site" : "painel"),
      import_data: null, notes: o.notes ?? null, cancelled_at: null, cancel_reason: null, created_by: DEMO_USER_ID,
      created_at: iso(created), updated_at: iso(created), hold_until: o.stage === "pre_reserva" ? iso(now + (o.holdHours ?? 20) * 36e5) : null,
      deposit_method: null, review_requested_at: null,
    };
    T.reservations.push(res);
    for (let d = o.date; d <= (res.event_date_end ?? o.date); d = addDays(d, 1)) used.add(d);
    const dep = depositOf(res) ?? 0;
    const pay = (amount: number, daysAfter: number, kindP: string, method: string) => {
      const at = Math.min(created + daysAfter * 864e5, now - 3600e3);
      T.payments.push({ id: uid(), reservation_id: res.id, amount, paid_at: iso(at).slice(0, 10), kind: kindP, method, receipt_path: null, notes: null, created_by: DEMO_USER_ID, created_at: iso(at) });
    };
    if (o.stage === "quitado") { pay(dep, 1, "sinal", "pix"); pay((res.total_value ?? 0) - dep, Math.max(2, Math.floor((new Date(o.date).getTime() - created) / 864e5) - 9), "restante", R() < 0.7 ? "pix" : "dinheiro"); }
    if (o.stage === "sinal_pago") { pay(dep, 1, "sinal", R() < 0.85 ? "pix" : "dinheiro"); }
    if (["quitado", "sinal_pago", "assinado"].includes(o.stage)) res.deposit_method = "pix";
    const wantsContract = o.stage !== "sem_contrato" && o.stage !== "nao_informado";
    if (wantsContract) pending.push({ res, sign: !["aguardando", "pre_reserva"].includes(o.stage), signedAt: iso(Math.min(created + 0.6 * 864e5, now - 7200e3)), token: o.token });
    recalcPayment(db, res.id);
    res.updated_at = iso(created);
    return res;
  }

  const nextDow = (from: string, d: number, n = 1) => { let x = addDays(from, 1); let seen = 0; for (let i = 0; i < 400; i++) { if (dow(x) === d && ++seen === n) return x; x = addDays(x, 1); } return x; };
  const sat = (n: number) => nextDow(today, 6, n), sun = (n: number) => nextDow(today, 0, n), fri = (n: number) => nextDow(today, 5, n);
  const free = (d: string) => !used.has(d);

  // Hoje, amanhã e a festa que acabou de acontecer
  add({ date: today, stage: "quitado", client: T.clients[2], slot: "10:00-22:00", gas: true, createdDaysAgo: 40 });
  add({ date: addDays(today, 1), stage: "sinal_pago", client: T.clients[5], slot: "11:00-23:00", createdDaysAgo: 33 });
  const pos = add({ date: addDays(today, -3), stage: "quitado", client: T.clients[0], slot: "10:00-22:00", token: TOKENS.posFesta, createdDaysAgo: 50 });
  // Contratos de exemplo para o visitante abrir (links públicos)
  const emAndamento = add({ date: sat(1), stage: "sinal_pago", client: T.clients[1], slot: "10:00-22:00", gas: true, flip: true, token: TOKENS.acompanhar, createdDaysAgo: 22 });
  const paraAssinar = add({ date: sat(3), stage: "pre_reserva", client: T.clients[17], slot: "10:00-22:00", gas: false, flip: false, token: TOKENS.assinar, holdHours: 21, createdDaysAgo: 0 });
  paraAssinar.created_at = iso(now - 3 * 36e5);
  void pos; void emAndamento;

  // Para o painel mostrar cada etapa e cada tarefa
  add({ date: fri(1), stage: "aguardando", client: T.clients[10], slot: "09:00-21:00" });
  add({ date: sun(1), stage: "sinal_pago", client: T.clients[3] });
  add({ date: fri(2), stage: "assinado", client: T.clients[6], slot: "10:00-22:00", token: "demo-receb-divergente" });
  add({ date: sun(2), stage: "assinado", client: T.clients[8], slot: "11:00-23:00", token: "demo-receb-confere" });
  add({ date: sat(2), stage: "sem_contrato", client: T.clients[12] });
  add({ date: sat(4), stage: "nao_informado", client: T.clients[19], source: "importacao" });
  add({ date: sun(3), stage: "sinal_pago", client: T.clients[7] });
  add({ date: fri(4), stage: "aguardando", client: T.clients[13] });
  add({ date: sat(6), stage: "sinal_pago", client: T.clients[14] });
  add({ date: sun(6), stage: "sem_contrato", client: T.clients[15] });
  // Duas diárias seguidas
  add({ date: sat(8), end: addDays(sat(8), 1), stage: "sinal_pago", client: T.clients[9], gas: true, flip: false });
  // Conflito de data (duas reservas no mesmo dia)
  const dConf = sat(5);
  add({ date: dConf, stage: "sinal_pago", client: T.clients[4], slot: "10:00-22:00" });
  add({ date: dConf, stage: "assinado", client: T.clients[11], slot: "11:00-23:00", source: "importacao", createdDaysAgo: 70 });
  used.add(dConf);
  // Natal (e Ano Novo livre para o site)
  const natal = `${Number(addDays(today, 0).slice(5, 7)) <= 12 && `${y0}-12-24` >= today ? y0 : y0 + 1}-12-24`;
  if (free(natal)) add({ date: natal, kind: "natal", stage: "sinal_pago", client: T.clients[16], gas: false, flip: false });

  // Bloqueios
  for (const [off, why] of [[18, "Manutenção da piscina"], [19, "Manutenção da piscina"], [41, "Dedetização"]] as [number, string][]) {
    const d = addDays(today, off); if (free(d)) { T.blocks.push({ id: uid(), date: d, reason: why, source: "painel", created_by: DEMO_USER_ID, created_at: ago(5) }); used.add(d); }
  }

  // Preenche o calendário (passado recente e próximos meses)
  const isPkg = (d: string) => ["12-24", "12-25", "12-31", "01-01"].includes(d.slice(5));
  for (let d = addDays(today, -50); d <= addDays(today, 160); d = addDays(d, 1)) {
    if (!free(d) || isPkg(d) || d === today) continue;
    const w = dow(d);
    const p = w === 6 ? 0.78 : w === 0 ? 0.5 : w === 5 ? 0.3 : 0.1;
    if (R() > p) continue;
    const ahead = (new Date(d).getTime() - new Date(today).getTime()) / 864e5;
    const r = R();
    const stage: Stage = ahead < 0 ? "quitado" : ahead < 25 ? (r < 0.5 ? "sinal_pago" : r < 0.72 ? "assinado" : r < 0.9 ? "quitado" : "aguardando") : (r < 0.62 ? "sinal_pago" : r < 0.88 ? "assinado" : r < 0.96 ? "aguardando" : "sem_contrato");
    add({ date: d, stage });
  }

  // Canceladas
  for (const [off, why] of [[-9, "Cliente desistiu da festa."], [27, "Mudou a data para o mês seguinte."]] as [number, string][]) {
    let d = addDays(today, off); for (let i = 0; i < 20 && !free(d); i++) d = addDays(d, 1);
    const r = add({ date: d, stage: "assinado", client: nextClient() });
    r.status = "cancelada"; r.cancelled_at = ago(4); r.cancel_reason = why; used.delete(d);
  }
  // Cancelamento não deve contar como ocupado
  const ordered = [...pending].sort((a, b) => (a.res.created_at < b.res.created_at ? -1 : 1));

  /* Contratos (numerados na ordem de criação) */
  for (const p of ordered) {
    const n = ++db.meta.contractSeq;
    const c = T.clients.find((x) => x.id === p.res.client_id)!;
    const signed = p.sign && p.res.status !== "cancelada";
    const ct: Row = {
      id: uid(), number: n, reservation_id: p.res.id, template_id: "tpl-demo", token: p.token ?? newToken(), body: "",
      status: p.res.status === "cancelada" ? "cancelado" : signed ? "assinado" : "aguardando_assinatura",
      signed_at: signed ? p.signedAt : null, signer_name: signed ? c.name : null, signer_cpf: signed ? c.cpf : null,
      signature_png: signed ? signaturePng(c.name) : null, signer_ip: signed ? "187.20.31." + (10 + (n % 200)) : null, signer_user_agent: signed ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" : null,
      viewed_at: signed ? p.signedAt : p.res.status === "pre_reserva" ? null : ago(1), created_by: DEMO_USER_ID, created_at: p.res.created_at,
    };
    T.contracts.push(ct);
    ct.body = renderContract(db, p.res.id, n);
  }
  // O contrato "para assinar" começa sem ter sido aberto
  const ctAssinar = T.contracts.find((c) => c.token === TOKENS.assinar); if (ctAssinar) ctAssinar.viewed_at = null;

  /* Comprovantes */
  const receipts: [string, number, string, string[], Row][] = [
    ["demo-receb-divergente", 150, "divergente", ["Valor R$ 150,00 menor que o sinal que falta (R$ 270,00)."], {}],
    ["demo-receb-confere", 270, "confere", [], {}],
  ];
  for (const [tok, amount, ai, notes] of receipts) {
    const ct = T.contracts.find((c) => c.token === tok); if (!ct) continue;
    const res = T.reservations.find((r) => r.id === ct.reservation_id)!;
    const cl = T.clients.find((c) => c.id === res.client_id)!;
    T.receipts.push({
      id: uid(), reservation_id: res.id, contract_id: ct.id, path: `${tok}/comprovante.jpg`, mime: "image/jpeg", size: 184000, source: "cliente", status: "pendente",
      ai_status: ai, ai_amount: amount, ai_paid_at: iso(now - 2 * 36e5), ai_e2e: "E18236120" + "2026" + String(Math.floor(R() * 1e12)).padStart(12, "0"), ai_notes: notes, ai_checked_at: iso(now - 2 * 36e5), note: null, payment_id: null, created_at: iso(now - 2 * 36e5),
      ai_data: { valor: amount, data: today, hora: "20:41", status_transacao: "concluida", tipo: "pix", pagador_nome: cl.name, pagador_documento: "***." + cl.cpf.slice(3, 6) + ".***-**", pagador_banco: "Nubank", recebedor_nome: "ESPACO MALJJ (DEMONSTRACAO)", recebedor_documento: "12.345.678/0001-95", recebedor_chave: null, recebedor_banco: "Banco Demonstração", id_transacao: "E182361202026110420" + String(Math.floor(R() * 1e10)) },
    });
  }

  /* Financeiro */
  const cats = [["cat-func", "Funcionários", 1], ["cat-limp", "Limpeza", 2], ["cat-manu", "Manutenção", 3], ["cat-pisc", "Piscina", 4], ["cat-luz", "Energia", 5], ["cat-comp", "Compras", 10], ["cat-out", "Outros", 99]] as const;
  for (const [id, name, sort] of cats) T.expense_categories.push({ id, name, sort, created_at: ago(100) });
  const exp: [string, string, number, number, string, boolean, string][] = [
    ["cat-func", "Diária faxineira", 150, -3, "pix", true, "manual"], ["cat-limp", "Produtos de limpeza — Atacadão", 186.4, -4, "cartao", true, "ia"], ["cat-pisc", "Cloro e algicida", 96, -6, "pix", true, "manual"],
    ["cat-luz", "Conta de luz", 412.77, 5, "boleto", false, "manual"], ["cat-manu", "Conserto do portão", 320, -11, "pix", true, "manual"], ["cat-func", "Diária faxineira", 150, -10, "pix", true, "manual"],
    ["cat-comp", "Copos e talheres descartáveis", 143.9, -14, "cartao", true, "manual"], ["cat-limp", "Detergente e sacos de lixo", 88.5, -17, "pix", true, "manual"], ["cat-pisc", "Manutenção da bomba da piscina", 260, -21, "pix", true, "manual"],
    ["cat-func", "Diária faxineira", 150, -17, "pix", true, "manual"], ["cat-out", "Internet", 99.9, -22, "boleto", true, "manual"], ["cat-luz", "Conta de luz (mês anterior)", 389.12, -26, "boleto", true, "manual"],
    ["cat-manu", "Pintura do muro", 540, -33, "pix", true, "manual"], ["cat-comp", "Cadeiras novas", 690, -40, "cartao", true, "manual"],
  ];
  exp.forEach(([category_id, description, amount, off, method, paid, source], i) => T.expenses.push({ id: uid(), category_id, description, amount, date: addDays(today, off), paid, method, attachment_path: source === "ia" ? "demo/nota.jpg" : null, source, notes: null, created_at: ago(Math.abs(off)) , ai_data: null, updated_at: ago(Math.abs(off)), _i: i }));
  T.incomes.push({ id: uid(), description: "Venda de cadeiras usadas", amount: 120, date: addDays(today, -8), method: "pix", attachment_path: null, source: "manual", notes: null, created_at: ago(8), updated_at: ago(8), ai_data: null });
  T.incomes.push({ id: uid(), description: "Aluguel de som (parceiro)", amount: 250, date: addDays(today, -19), method: "pix", attachment_path: null, source: "manual", notes: null, created_at: ago(19), updated_at: ago(19), ai_data: null });

  /* Avisos (sino) */
  const nameOf = (r: Row) => T.clients.find((c) => c.id === r.client_id)?.name ?? "";
  const lastNotif: Row[] = [
    { k: "reserva_site", t: "Nova pré-reserva pelo site", b: `${nameOf(paraAssinar)} · ${slotText(paraAssinar)} · R$ ${paraAssinar.total_value}. Aguardando assinatura e sinal.`, r: paraAssinar.id, min: 3 },
    { k: "comprovante", t: "Comprovante recebido", b: "Um comprovante de Pix foi enviado. A IA já conferiu; confirme o pagamento na ficha da reserva.", r: T.contracts.find((c) => c.token === "demo-receb-confere")?.reservation_id ?? null, min: 118 },
    { k: "contrato_assinado", t: "Contrato assinado", b: `${nameOf(emAndamento)} assinou o contrato.`, r: emAndamento.id, min: 60 * 20 },
    { k: "pagamento", t: "Sinal confirmado: R$ 270,00", b: `${nameOf(T.reservations.find((r) => r.event_date === sun(1)) ?? emAndamento)} · falta o restante.`, r: null, min: 60 * 30 },
    { k: "vespera", t: "Amanhã tem festa", b: `${nameOf(T.reservations.find((r) => r.event_date === addDays(today, 1)) ?? emAndamento)} · 11h às 23h.`, r: null, min: 60 * 31 },
  ];
  for (const n of lastNotif) T.notifications.push({ id: uid(), created_at: iso(now - n.min * 60e3), kind: n.k, title: n.t, body: n.b, url: n.r ? `/admin?reserva=${n.r}` : "/admin", reservation_id: n.r, read_by: n.min > 600 ? [DEMO_USER_ID] : [] });

  /* Backups */
  const files = ["todas-as-reservas.pdf", "todas-as-reservas.csv", "clientes.csv", "pagamentos.csv", "despesas-e-entradas.csv", "dados-completos.json"];
  for (const [d, trig] of [[2, "auto"], [9, "auto"], [16, "manual"]] as [number, string][]) {
    T.backups.push({ id: uid(), created_at: ago(d, 3), trigger: trig, status: "ok", storage_prefix: iso(now - d * 864e5).slice(0, 10) + "_03h00", drive_folder_url: null, files: files.map((name) => ({ name, size: 20000, drive: false })), counts: { reservations: T.reservations.length, clients: T.clients.length }, error: null });
  }
  return db;
}

function slotText(r: Row) { return r.time_slot ? r.time_slot.split("-").map((x: string) => x.replace(":00", "h")).join(" às ") : ""; }
