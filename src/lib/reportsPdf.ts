/**
 * Relatórios em PDF com a marca (preto e dourado): contador, locações futuras e financeiro do mês.
 * As planilhas saem em .xlsx (src/lib/xlsx.ts).
 */
import type jsPDFType from "jspdf";
import { supabase } from "@/integrations/supabase/client";
import { monthRange } from "@/lib/finance";
import { monthLabel } from "@/lib/format";

const GOLD: [number, number, number] = [198, 156, 56];
const INK: [number, number, number] = [28, 25, 21];
const MUTED: [number, number, number] = [110, 102, 92];
const ZEBRA: [number, number, number] = [249, 246, 239];

const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const d2 = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const cpf = (c?: string | null) => {
  const d = (c || "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : c || "—";
};
const phone = (p?: string | null) => {
  const d = (p || "").replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return p || "—";
};
const KIND: Record<string, string> = { sinal: "Sinal", restante: "Restante", parcial: "Parcial", outro: "Pagamento" };
const METHOD: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", boleto: "Boleto", transferencia: "Transf.", outro: "Outro" };

type Addr = { street: string | null; number: string | null; complement: string | null; district: string | null; city: string | null; state: string | null; cep: string | null; address_raw: string | null };
function address(c: Addr | null) {
  if (!c) return "—";
  if (!c.street) return c.address_raw || "—";
  const cep = (c.cep || "").replace(/\D/g, "");
  return [
    [c.street, c.number].filter(Boolean).join(", "),
    c.complement, c.district, [c.city, c.state].filter(Boolean).join("/"),
    cep.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : null,
  ].filter(Boolean).join(" · ");
}

async function logoData(): Promise<string | null> {
  try {
    const blob = await (await fetch("/brand/logo-maljj-pdf.png")).blob();
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => res(null); r.readAsDataURL(blob); });
  } catch { return null; }
}

type Col = { h: string; w: number; align?: "left" | "right"; bold?: boolean };

/** Documento com cabeçalho da marca, tabela que quebra página e rodapé numerado. */
export async function newDoc(title: string, subtitle: string, landscape: boolean) {
  const { jsPDF } = await import("jspdf");
  const doc: jsPDFType = new jsPDF({ unit: "mm", format: "a4", orientation: landscape ? "landscape" : "portrait" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 12;
  const logo = await logoData();
  let y = M;

  const head = (first: boolean) => {
    y = M;
    if (logo) { const lw = first ? 46 : 30; doc.addImage(logo, "PNG", M, y - 2, lw, lw / 3.047); }
    doc.setFont("helvetica", "bold"); doc.setFontSize(first ? 14 : 11); doc.setTextColor(...INK);
    doc.text(title, W - M, y + 3, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...MUTED);
    doc.text(subtitle, W - M, y + 8, { align: "right" });
    y += first ? 18 : 14;
    doc.setDrawColor(...GOLD); doc.setLineWidth(0.5); doc.line(M, y - 3, W - M, y - 3);
  };
  head(true);

  const ensure = (h: number, onBreak?: () => void) => {
    if (y + h > H - 14) { doc.addPage(); head(false); onBreak?.(); }
  };

  function table(cols: Col[], rows: string[][], opts: { total?: string[] } = {}) {
    const totalW = cols.reduce((t, c) => t + c.w, 0);
    const scale = (W - 2 * M) / totalW;
    const ws = cols.map((c) => c.w * scale);
    const drawHead = () => {
      doc.setFillColor(...INK); doc.rect(M, y, W - 2 * M, 7, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(255, 255, 255);
      let x = M;
      cols.forEach((c, i) => { doc.text(c.h, c.align === "right" ? x + ws[i] - 1.8 : x + 1.8, y + 4.7, { align: c.align === "right" ? "right" : "left" }); x += ws[i]; });
      y += 7;
    };
    drawHead();
    doc.setFontSize(8.2);
    rows.forEach((r, ri) => {
      const cells = r.map((v, i) => doc.splitTextToSize(v ?? "", ws[i] - 3.6) as string[]);
      const h = Math.max(...cells.map((c) => c.length)) * 3.6 + 2.6;
      ensure(h + (ri === rows.length - 1 && opts.total ? 11 : 0), drawHead); // o total não fica sozinho na página
      if (ri % 2 === 1) { doc.setFillColor(...ZEBRA); doc.rect(M, y, W - 2 * M, h, "F"); }
      let x = M;
      cells.forEach((lines, i) => {
        doc.setFont("helvetica", cols[i].bold ? "bold" : "normal"); doc.setTextColor(...INK);
        lines.forEach((l, li) => doc.text(l, cols[i].align === "right" ? x + ws[i] - 1.8 : x + 1.8, y + 3.9 + li * 3.6, { align: cols[i].align === "right" ? "right" : "left" }));
        x += ws[i];
      });
      y += h;
    });
    if (opts.total) {
      ensure(9);
      doc.setDrawColor(...GOLD); doc.setLineWidth(0.4); doc.line(M, y, W - M, y);
      doc.setFillColor(248, 241, 222); doc.rect(M, y, W - 2 * M, 8, "F");
      let x = M;
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...INK);
      opts.total.forEach((v, i) => { if (v) doc.text(v, cols[i].align === "right" ? x + ws[i] - 1.8 : x + 1.8, y + 5.4, { align: cols[i].align === "right" ? "right" : "left" }); x += ws[i]; });
      y += 11;
    }
    y += 3;
  }

  function heading(t: string) {
    ensure(12);
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...INK);
    doc.text(t, M, y + 4); y += 8;
  }

  function kpis(items: { label: string; value: string; tone?: "red" | "green" }[]) {
    ensure(20);
    const gap = 4, w = (W - 2 * M - gap * (items.length - 1)) / items.length;
    items.forEach((it, i) => {
      const x = M + i * (w + gap);
      doc.setDrawColor(...GOLD); doc.setLineWidth(0.3); doc.setFillColor(252, 250, 245);
      doc.roundedRect(x, y, w, 16, 2, 2, "FD");
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED);
      doc.text(it.label.toUpperCase(), x + 3.5, y + 5.5);
      doc.setFont("helvetica", "bold"); doc.setFontSize(12.5);
      doc.setTextColor(...(it.tone === "red" ? [176, 48, 48] as [number, number, number] : it.tone === "green" ? [46, 125, 80] as [number, number, number] : INK));
      doc.text(it.value, x + 3.5, y + 12.3);
    });
    y += 21;
  }

  function note(t: string) {
    ensure(8);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
    const lines = doc.splitTextToSize(t, W - 2 * M) as string[];
    doc.text(lines, M, y + 3); y += lines.length * 4 + 2;
  }

  function finish(fileName: string) {
    const n = doc.getNumberOfPages();
    const stamp = new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
      doc.text(`Espaço MALJJ LTDA · CNPJ 46.941.905/0001-67 · gerado em ${stamp}`, M, H - 6);
      doc.text(`Página ${i} de ${n}`, W - M, H - 6, { align: "right" });
    }
    const blob = doc.output("blob");
    download(blob, fileName);
  }

  return { table, heading, kpis, note, finish };
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  // Sem acentos: o Chrome troca nomes com "ç"/"ã" por "download".
  a.href = url; a.download = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []) as T;
}

/* ── 1. Relatório para o contador ───────────────────────────────────── */
// Feito para o fechamento mensal do Simples Nacional: traz a receita pelos dois
// critérios (caixa = o que entrou no mês; competência = festas realizadas no mês),
// os dados de cada cliente para a nota fiscal de serviço, as outras entradas e as
// despesas. Mostra todas as festas do mês, mesmo as que ainda não têm valor ou
// pagamento registrado (reservas do sistema antigo).

type CClient = Addr & { id: string; name: string; cpf: string | null; phone: string | null; email: string | null };
type CEvent = {
  id: string; event_date: string; event_date_end: string | null; kind: string; time_slot: string | null; status: string; payment_status: string;
  source: string; total_value: number | null; paid_total: number; remaining: number | null; client_id: string; stage: string | null;
};
type CPay = { amount: number; paid_at: string; kind: string; method: string; reservation_id: string };

const STAGE_TXT: Record<string, string> = {
  quitado: "Quitado", sinal_pago: "Sinal pago", assinado: "Contrato assinado, sem pagamento", aguardando_assinatura: "Aguardando assinatura",
  sem_contrato: "Sem contrato", pre_reserva: "Pré-reserva", cancelada: "Cancelada",
  nao_informado: "Sistema antigo: pagamento não informado",
};
const evSlot = (e: { kind: string; time_slot: string | null }) =>
  e.kind === "natal" ? "Pacote Natal" : e.kind === "ano_novo" ? "Pacote Ano Novo" : e.time_slot ? e.time_slot.replace(/:00/g, "h").replace("-", " às ") : "";

async function accountantData(ym: string) {
  const { from, to } = monthRange(ym);
  // Festas que começam no mês (competência) — inclusive as sem valor.
  const events = must(await supabase
    .from("reservation_overview")
    .select("id, event_date, event_date_end, kind, time_slot, status, payment_status, source, total_value, paid_total, remaining, client_id, stage")
    .gte("event_date", from).lte("event_date", to)
    .order("event_date")) as CEvent[];
  // Pagamentos recebidos no mês (caixa), de qualquer festa.
  const pays = must(await supabase
    .from("payments").select("amount, paid_at, kind, method, reservation_id")
    .gte("paid_at", from).lte("paid_at", to).order("paid_at").order("created_at")) as CPay[];
  const [incomes, expenses, cats] = await Promise.all([
    supabase.from("incomes").select("description, amount, date, method").gte("date", from).lte("date", to).order("date"),
    supabase.from("expenses").select("description, amount, date, paid, method, category_id, attachment_path").gte("date", from).lte("date", to).order("date"),
    supabase.from("expense_categories").select("id, name"),
  ]);

  // Festas citadas nos pagamentos que não são do mês (sinais de festas futuras, restos de festas passadas).
  const known = new Set(events.map((e) => e.id));
  const extraIds = [...new Set(pays.map((p) => p.reservation_id))].filter((id) => !known.has(id));
  const extra: CEvent[] = [];
  for (let i = 0; i < extraIds.length; i += 150) {
    extra.push(...(must(await supabase.from("reservation_overview")
      .select("id, event_date, event_date_end, kind, time_slot, status, payment_status, source, total_value, paid_total, remaining, client_id, stage")
      .in("id", extraIds.slice(i, i + 150))) as CEvent[]));
  }
  const resById = new Map([...events, ...extra].map((e) => [e.id, e]));

  const clientIds = [...new Set([...resById.values()].map((e) => e.client_id))];
  const clients = new Map<string, CClient>();
  for (let i = 0; i < clientIds.length; i += 150) {
    for (const c of must(await supabase.from("clients")
      .select("id, name, cpf, phone, email, street, number, complement, district, city, state, cep, address_raw")
      .in("id", clientIds.slice(i, i + 150))) as CClient[]) clients.set(c.id, c);
  }
  const resIds = [...resById.keys()];
  const contractNo = new Map<string, number>();
  for (let i = 0; i < resIds.length; i += 150) {
    for (const k of must(await supabase.from("contracts").select("reservation_id, number, status")
      .in("reservation_id", resIds.slice(i, i + 150)).neq("status", "cancelado")) as { reservation_id: string; number: number }[]) contractNo.set(k.reservation_id, k.number);
  }

  const cat = new Map((must(cats) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
  const exps = must(expenses) as { description: string; amount: number; date: string; paid: boolean; method: string | null; category_id: string; attachment_path: string | null }[];
  const incs = must(incomes) as { description: string; amount: number; date: string; method: string | null }[];

  // Festas canceladas só entram se tiverem algum valor recebido.
  const evs = events.filter((e) => e.status !== "cancelada" || Number(e.paid_total) > 0);
  const known2 = (e: CEvent) => e.payment_status !== "nao_informado";

  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const totals = {
    caixa: sum(pays.map((p) => Number(p.amount))),
    adiant: sum(pays.filter((p) => (resById.get(p.reservation_id)?.event_date ?? "") > to).map((p) => Number(p.amount))),
    competencia: sum(evs.filter((e) => e.status !== "cancelada").map((e) => Number(e.total_value ?? 0))),
    semValor: evs.filter((e) => e.total_value == null).length,
    semInfo: evs.filter((e) => !known2(e)).length,
    outras: sum(incs.map((x) => Number(x.amount))),
    despPagas: sum(exps.filter((x) => x.paid).map((x) => Number(x.amount))),
    despAPagar: sum(exps.filter((x) => !x.paid).map((x) => Number(x.amount))),
    pix: sum(pays.filter((p) => p.method === "pix").map((p) => Number(p.amount))),
    dinheiro: sum(pays.filter((p) => p.method === "dinheiro").map((p) => Number(p.amount))),
  };
  return { from, to, evs, pays, resById, clients, contractNo, exps, incs, cat, totals, known2 };
}

const NOTES = (t: Awaited<ReturnType<typeof accountantData>>["totals"]) => [
  "Regime de caixa: a receita do mês é o “Recebido no mês” (pagamentos com data neste mês). Regime de competência: é o valor das festas realizadas no mês. O PGDAS-D pede a receita pelos dois critérios.",
  "Atividade: exploração de salão de festas para eventos (item 3.03 da lista de serviços da LC 116/2003 — ISS). Os dados de cada cliente estão na lista de festas para a emissão da nota fiscal de serviço.",
  t.adiant > 0 ? `Do recebido no mês, ${brl(t.adiant)} são sinais de festas de meses seguintes (adiantamento de clientes).` : "",
  t.semInfo > 0 ? `${t.semInfo} festa(s) vieram do sistema antigo sem os pagamentos registrados: aparecem como “pagamento não informado”; os recebimentos delas podem não estar em “Recebimentos do mês”.` : "",
  t.semValor > 0 ? `${t.semValor} festa(s) ainda sem valor definido no sistema.` : "",
].filter(Boolean);

export async function accountantPdf(ym: string) {
  const d = await accountantData(ym);
  const { totals: t } = d;
  const label = monthLabel(ym);
  const r = await newDoc("Relatório para o contador", `${d2(d.from)} a ${d2(d.to)} · ${label}`, true);
  r.kpis([
    { label: "Recebido no mês (caixa)", value: brl(t.caixa), tone: "green" },
    { label: "Festas do mês (competência)", value: brl(t.competencia) },
    { label: "Outras entradas", value: brl(t.outras) },
    { label: "Despesas pagas", value: brl(t.despPagas), tone: "red" },
  ]);

  r.heading(`Festas realizadas no mês (${d.evs.length})`);
  if (!d.evs.length) r.note("Nenhuma festa neste mês.");
  else r.table(
    [
      { h: "Data", w: 22 }, { h: "Contrato", w: 15 }, { h: "Cliente", w: 36, bold: true }, { h: "CPF", w: 25 }, { h: "Endereço", w: 52 },
      { h: "Telefone · e-mail", w: 40 }, { h: "Valor", w: 21, align: "right" }, { h: "Recebido", w: 21, align: "right" }, { h: "Situação", w: 30 },
    ],
    d.evs.map((e) => {
      const c = d.clients.get(e.client_id) ?? null;
      return [
        [d2(e.event_date), e.event_date_end ? `a ${d2(e.event_date_end)}` : "", evSlot(e)].filter(Boolean).join("\n"),
        d.contractNo.has(e.id) ? `nº ${d.contractNo.get(e.id)}` : "—",
        c?.name ?? "—", cpf(c?.cpf), address(c),
        [phone(c?.phone), c?.email].filter((x) => x && x !== "—").join("\n") || "—",
        e.total_value == null ? "a definir" : brl(e.total_value),
        d.known2(e) ? brl(e.paid_total) : "não informado",
        STAGE_TXT[e.status === "cancelada" ? "cancelada" : e.stage ?? ""] ?? "—",
      ];
    }),
    { total: ["Total", "", "", "", "", "", brl(t.competencia), brl(d.evs.filter(d.known2).reduce((a, e) => a + Number(e.paid_total), 0)), ""] },
  );

  r.heading(`Recebimentos do mês (${d.pays.length})`);
  if (!d.pays.length) r.note("Nenhum pagamento registrado com data neste mês.");
  else r.table(
    [
      { h: "Pago em", w: 20 }, { h: "Cliente", w: 46, bold: true }, { h: "CPF", w: 26 }, { h: "Referente à festa", w: 30 },
      { h: "Contrato", w: 16 }, { h: "Tipo", w: 20 }, { h: "Forma", w: 18 }, { h: "Valor", w: 24, align: "right" },
    ],
    d.pays.map((p) => {
      const e = d.resById.get(p.reservation_id);
      const c = e ? d.clients.get(e.client_id) : undefined;
      return [d2(p.paid_at), c?.name ?? "—", cpf(c?.cpf), e ? d2(e.event_date) + (e.event_date > d.to ? " (futura)" : "") : "—",
        d.contractNo.has(p.reservation_id) ? `nº ${d.contractNo.get(p.reservation_id)}` : "—", KIND[p.kind] ?? p.kind, METHOD[p.method] ?? p.method, brl(p.amount)];
    }),
    { total: ["Total", `Pix ${brl(t.pix)} · Dinheiro ${brl(t.dinheiro)}`, "", "", "", "", "", brl(t.caixa)] },
  );

  r.heading("Outras entradas");
  if (!d.incs.length) r.note("Nenhuma outra entrada no mês.");
  else r.table([{ h: "Data", w: 18 }, { h: "Descrição", w: 150 }, { h: "Forma", w: 24 }, { h: "Valor", w: 26, align: "right" }],
    d.incs.map((x) => [d2(x.date), x.description, METHOD[x.method ?? ""] ?? "—", brl(x.amount)]), { total: ["Total", "", "", brl(t.outras)] });

  r.heading("Despesas do mês");
  if (!d.exps.length) r.note("Nenhuma despesa lançada no mês.");
  else r.table([{ h: "Data", w: 18 }, { h: "Descrição", w: 100 }, { h: "Categoria", w: 40 }, { h: "Forma", w: 20 }, { h: "Situação", w: 18 }, { h: "Nota", w: 14 }, { h: "Valor", w: 26, align: "right" }],
    d.exps.map((x) => [d2(x.date), x.description, d.cat.get(x.category_id) ?? "Outros", METHOD[x.method ?? ""] ?? "—", x.paid ? "Paga" : "A pagar", x.attachment_path ? "Anexada" : "—", brl(x.amount)]),
    { total: ["Total pago", "", "", "", "", "", brl(t.despPagas)] });
  if (t.despAPagar > 0) r.note(`Despesas lançadas no mês e ainda não pagas: ${brl(t.despAPagar)}.`);

  r.heading("Observações para a contabilidade");
  NOTES(t).forEach((n) => r.note(`• ${n}`));
  r.finish(`Contador ${ym} - Espaço Maljj.pdf`);
}

export async function accountantXlsx(ym: string) {
  const d = await accountantData(ym);
  const { totals: t } = d;
  const { buildXlsx } = await import("@/lib/xlsx");
  const period = `${d2(d.from)} a ${d2(d.to)} · ${monthLabel(ym)}`;
  const title = "Espaço MALJJ LTDA · CNPJ 46.941.905/0001-67";
  const money = (v: number | null | undefined) => ({ money: v == null ? null : Number(v) });

  const blob = await buildXlsx([
    {
      name: "Resumo", title: "Relatório para o contador", subtitle: `${title} · ${period}`,
      cols: [{ h: "Item", w: 46 }, { h: "Valor", w: 18, kind: "money" }, { h: "Detalhe", w: 70 }],
      rows: [
        ["Recebido no mês (regime de caixa)", money(t.caixa), `${d.pays.length} pagamento(s) · Pix ${brl(t.pix)} · Dinheiro ${brl(t.dinheiro)}`],
        ["  dos quais: sinais de festas futuras", money(t.adiant), "Adiantamento de clientes"],
        ["Festas realizadas no mês (regime de competência)", money(t.competencia), `${d.evs.length} festa(s)` + (t.semValor ? ` · ${t.semValor} sem valor definido` : "")],
        ["Outras entradas", money(t.outras), `${d.incs.length} lançamento(s)`],
        ["Despesas pagas", money(t.despPagas), `${d.exps.filter((x) => x.paid).length} despesa(s)`],
        ["Despesas a pagar (lançadas no mês)", money(t.despAPagar), ""],
        ["Resultado de caixa (recebido + outras − despesas pagas)", money(t.caixa + t.outras - t.despPagas), ""],
      ],
      notes: NOTES(t),
    },
    {
      name: "Festas do mês", title: "Festas realizadas no mês (competência)", subtitle: period,
      cols: [
        { h: "Data", w: 11, kind: "date" }, { h: "Até", w: 11, kind: "date" }, { h: "Horário", w: 14 }, { h: "Contrato nº", w: 11, kind: "int" },
        { h: "Cliente", w: 32 }, { h: "CPF", w: 15 }, { h: "Endereço", w: 48 }, { h: "Telefone", w: 16 }, { h: "E-mail", w: 28 },
        { h: "Valor do contrato", w: 15, kind: "money" }, { h: "Recebido até hoje", w: 15, kind: "money" }, { h: "A receber", w: 13, kind: "money" }, { h: "Situação", w: 34 },
      ],
      rows: d.evs.map((e) => {
        const c = d.clients.get(e.client_id) ?? null;
        return [
          { date: e.event_date }, e.event_date_end ? { date: e.event_date_end } : null, evSlot(e), d.contractNo.get(e.id) ?? null,
          c?.name ?? "", c?.cpf ? cpf(c.cpf) : "", address(c) === "—" ? "" : address(c), c?.phone ? phone(c.phone) : "", c?.email ?? "",
          money(e.total_value), d.known2(e) ? money(e.paid_total) : null, d.known2(e) ? money(e.remaining) : null,
          STAGE_TXT[e.status === "cancelada" ? "cancelada" : e.stage ?? ""] ?? "",
        ];
      }),
      total: ["Total", null, null, null, `${d.evs.length} festa(s)`, null, null, null, null, money(t.competencia), money(d.evs.filter(d.known2).reduce((a, e) => a + Number(e.paid_total), 0)), null, null],
    },
    {
      name: "Recebimentos", title: "Recebimentos do mês (caixa)", subtitle: period,
      cols: [
        { h: "Pago em", w: 11, kind: "date" }, { h: "Cliente", w: 32 }, { h: "CPF", w: 15 }, { h: "Festa em", w: 11, kind: "date" },
        { h: "Contrato nº", w: 11, kind: "int" }, { h: "Tipo", w: 11 }, { h: "Forma", w: 11 }, { h: "Valor", w: 14, kind: "money" }, { h: "Observação", w: 26 },
      ],
      rows: d.pays.map((p) => {
        const e = d.resById.get(p.reservation_id);
        const c = e ? d.clients.get(e.client_id) : undefined;
        return [{ date: p.paid_at }, c?.name ?? "", c?.cpf ? cpf(c.cpf) : "", e ? { date: e.event_date } : null, d.contractNo.get(p.reservation_id) ?? null,
          KIND[p.kind] ?? p.kind, METHOD[p.method] ?? p.method, money(p.amount), e && e.event_date > d.to ? "Sinal de festa futura" : ""];
      }),
      total: ["Total", `${d.pays.length} pagamento(s)`, null, null, null, null, null, money(t.caixa), null],
    },
    {
      name: "Outras entradas", title: "Outras entradas do mês", subtitle: period,
      cols: [{ h: "Data", w: 11, kind: "date" }, { h: "Descrição", w: 60 }, { h: "Forma", w: 12 }, { h: "Valor", w: 14, kind: "money" }],
      rows: d.incs.map((x) => [{ date: x.date }, x.description, METHOD[x.method ?? ""] ?? "", money(x.amount)]),
      total: ["Total", null, null, money(t.outras)],
    },
    {
      name: "Despesas", title: "Despesas do mês", subtitle: period,
      cols: [{ h: "Data", w: 11, kind: "date" }, { h: "Descrição", w: 48 }, { h: "Categoria", w: 22 }, { h: "Forma", w: 12 }, { h: "Situação", w: 10 }, { h: "Nota anexada", w: 12 }, { h: "Valor", w: 14, kind: "money" }],
      rows: d.exps.map((x) => [{ date: x.date }, x.description, d.cat.get(x.category_id) ?? "Outros", METHOD[x.method ?? ""] ?? "", x.paid ? "Paga" : "A pagar", x.attachment_path ? "Sim" : "Não", money(x.amount)]),
      total: ["Total pago", null, null, null, null, null, money(t.despPagas)],
    },
  ]);
  download(blob, `Contador ${ym} - Espaço Maljj.xlsx`);
}

/* ── 2. Locações futuras ────────────────────────────────────────────── */
type FRes = {
  id: string; event_date: string; event_date_end: string | null; kind: string; time_slot: string | null; status: string; payment_status: string;
  total_value: number | null; paid_total: number; remaining: number | null; client_name: string; client_phone: string | null;
};

async function futureData() {
  const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const res = must(await supabase
    .from("reservation_overview")
    .select("id, event_date, event_date_end, kind, time_slot, status, payment_status, total_value, paid_total, remaining, client_name, client_phone")
    .neq("status", "cancelada").gte("event_date", iso).order("event_date")) as FRes[];
  const ids = res.map((r) => r.id);
  const pays: { reservation_id: string; amount: number; paid_at: string; kind: string }[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    pays.push(...(must(await supabase.from("payments").select("reservation_id, amount, paid_at, kind").in("reservation_id", ids.slice(i, i + 150)).order("paid_at")) as typeof pays));
  }
  const byRes = new Map<string, typeof pays>();
  for (const p of pays) byRes.set(p.reservation_id, [...(byRes.get(p.reservation_id) ?? []), p]);
  return { res, byRes };
}

const slot = (r: FRes) => r.kind === "natal" ? "Pacote Natal" : r.kind === "ano_novo" ? "Pacote Ano Novo" : r.time_slot ? r.time_slot.replace(/:00/g, "h").replace("-", " às ") : "—";
const situ = (r: FRes) => r.status === "pre_reserva" ? "Pré-reserva" : ({ pago: "Pago", sinal_pago: "Sinal pago", pendente: "Pendente", nao_informado: "Não informado" } as Record<string, string>)[r.payment_status] ?? r.payment_status;

export async function futurePdf() {
  const { res, byRes } = await futureData();
  const tot = res.reduce((t, r) => ({ v: t.v + Number(r.total_value ?? 0), p: t.p + Number(r.paid_total), f: t.f + Number(r.remaining ?? 0) }), { v: 0, p: 0, f: 0 });
  const r = await newDoc("Locações futuras", `Todas as datas reservadas a partir de hoje · ${res.length} reservas`, true);
  r.kpis([
    { label: "Reservas", value: String(res.length) },
    { label: "Valor total", value: brl(tot.v) },
    { label: "Já recebido", value: brl(tot.p), tone: "green" },
    { label: "Falta receber", value: brl(tot.f), tone: tot.f > 0 ? "red" : undefined },
  ]);
  r.table(
    [
      { h: "Data", w: 18 }, { h: "Horário", w: 22 }, { h: "Cliente", w: 46, bold: true }, { h: "Telefone", w: 26 }, { h: "Situação", w: 22 },
      { h: "Sinais e pagamentos", w: 62 }, { h: "Total", w: 22, align: "right" }, { h: "Pago", w: 22, align: "right" }, { h: "Falta", w: 22, align: "right" },
    ],
    res.map((x) => [
      d2(x.event_date) + (x.event_date_end ? `\na ${d2(x.event_date_end)}` : ""), slot(x), x.client_name, phone(x.client_phone), situ(x),
      (byRes.get(x.id) ?? []).map((p) => `${d2(p.paid_at)} ${KIND[p.kind] ?? p.kind} ${brl(p.amount)}`).join("\n") || "—",
      brl(x.total_value), brl(x.paid_total), brl(x.remaining),
    ]),
    { total: ["Total", "", "", "", "", "", brl(tot.v), brl(tot.p), brl(tot.f)] },
  );
  if (res.some((x) => x.payment_status === "nao_informado")) r.note("“Não informado”: reservas que vieram do sistema antigo sem os pagamentos registrados; o valor que falta pode já ter sido pago em parte.");
  r.finish(`Locações futuras - Espaço Maljj.pdf`);
}

export async function futureXlsx() {
  const { res, byRes } = await futureData();
  const { buildXlsx } = await import("@/lib/xlsx");
  const money = (v: number | null | undefined) => ({ money: v == null ? null : Number(v) });
  const tot = res.reduce((t, r) => ({ v: t.v + Number(r.total_value ?? 0), p: t.p + Number(r.paid_total), f: t.f + Number(r.remaining ?? 0) }), { v: 0, p: 0, f: 0 });
  const blob = await buildXlsx([{
    name: "Locações futuras", title: "Locações futuras", subtitle: `Espaço Maljj · ${res.length} reservas a partir de hoje`,
    cols: [
      { h: "Data", w: 11, kind: "date" }, { h: "Até", w: 11, kind: "date" }, { h: "Horário", w: 14 }, { h: "Cliente", w: 32 }, { h: "Telefone", w: 16 },
      { h: "Situação", w: 16 }, { h: "Pagamentos", w: 44 }, { h: "Total", w: 13, kind: "money" }, { h: "Pago", w: 13, kind: "money" }, { h: "Falta", w: 13, kind: "money" },
    ],
    rows: res.map((x) => [{ date: x.event_date }, x.event_date_end ? { date: x.event_date_end } : null, slot(x), x.client_name, phone(x.client_phone), situ(x),
      (byRes.get(x.id) ?? []).map((p) => `${d2(p.paid_at)} ${KIND[p.kind] ?? p.kind} ${brl(p.amount)}`).join("\n"),
      money(x.total_value), money(x.paid_total), money(x.remaining)]),
    total: ["Total", null, null, `${res.length} reservas`, null, null, null, money(tot.v), money(tot.p), money(tot.f)],
  }]);
  download(blob, "Locações futuras - Espaço Maljj.xlsx");
}

/* ── 3. Financeiro do mês ──────────────────────────────────────────── */
export async function financePdf(ym: string) {
  const { from, to } = monthRange(ym);
  const [p, e, i, c] = await Promise.all([
    supabase.from("payments").select("amount, paid_at, kind, method, reservation:reservations(event_date, client:clients(name))").gte("paid_at", from).lte("paid_at", to).order("paid_at"),
    supabase.from("expenses").select("description, amount, date, paid, method, category_id").gte("date", from).lte("date", to).order("date"),
    supabase.from("incomes").select("description, amount, date, method").gte("date", from).lte("date", to).order("date"),
    supabase.from("expense_categories").select("id, name"),
  ]);
  const pays = must(p) as unknown as { amount: number; paid_at: string; kind: string; method: string; reservation: { event_date: string; client: { name: string } | null } | null }[];
  const exps = must(e) as { description: string; amount: number; date: string; paid: boolean; method: string | null; category_id: string }[];
  const incs = must(i) as { description: string; amount: number; date: string; method: string | null }[];
  const cat = new Map((must(c) as { id: string; name: string }[]).map((x) => [x.id, x.name]));

  const inTotal = pays.reduce((t, x) => t + Number(x.amount), 0) + incs.reduce((t, x) => t + Number(x.amount), 0);
  const paidExp = exps.filter((x) => x.paid);
  const outTotal = paidExp.reduce((t, x) => t + Number(x.amount), 0);
  const toPay = exps.filter((x) => !x.paid).reduce((t, x) => t + Number(x.amount), 0);

  const r = await newDoc("Financeiro do mês", monthLabel(ym), false);
  r.kpis([
    { label: "Entradas", value: brl(inTotal), tone: "green" },
    { label: "Despesas pagas", value: brl(outTotal), tone: "red" },
    { label: "Saldo", value: brl(inTotal - outTotal), tone: inTotal - outTotal < 0 ? "red" : "green" },
  ]);
  if (toPay > 0) r.note(`Contas a pagar lançadas no mês (ainda não pagas): ${brl(toPay)}.`);

  const byCat = new Map<string, number>();
  for (const x of exps) byCat.set(cat.get(x.category_id) ?? "Outros", (byCat.get(cat.get(x.category_id) ?? "Outros") ?? 0) + Number(x.amount));
  if (byCat.size) {
    r.heading("Despesas por categoria");
    const all = [...byCat.values()].reduce((a, b) => a + b, 0);
    r.table([{ h: "Categoria", w: 60, bold: true }, { h: "%", w: 20, align: "right" }, { h: "Valor", w: 30, align: "right" }],
      [...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, `${Math.round((v / all) * 100)}%`, brl(v)]),
      { total: ["Total", "", brl(all)] });
  }

  r.heading("Entradas");
  const inRows = [
    ...pays.map((x) => ({ d: x.paid_at, t: `${KIND[x.kind] ?? "Pagamento"} · ${x.reservation?.client?.name ?? "Reserva"} (festa ${d2(x.reservation?.event_date)})`, m: x.method, v: Number(x.amount) })),
    ...incs.map((x) => ({ d: x.date, t: x.description, m: x.method, v: Number(x.amount) })),
  ].sort((a, b) => a.d.localeCompare(b.d));
  if (!inRows.length) r.note("Nenhuma entrada no mês.");
  else r.table([{ h: "Data", w: 18 }, { h: "Descrição", w: 100 }, { h: "Forma", w: 22 }, { h: "Valor", w: 26, align: "right" }],
    inRows.map((x) => [d2(x.d), x.t, METHOD[x.m ?? ""] ?? "—", brl(x.v)]), { total: ["Total", "", "", brl(inTotal)] });

  r.heading("Despesas");
  if (!exps.length) r.note("Nenhuma despesa no mês.");
  else r.table([{ h: "Data", w: 18 }, { h: "Descrição", w: 70 }, { h: "Categoria", w: 34 }, { h: "Situação", w: 18 }, { h: "Valor", w: 26, align: "right" }],
    exps.map((x) => [d2(x.date), x.description, cat.get(x.category_id) ?? "Outros", x.paid ? "Paga" : "A pagar", brl(x.amount)]),
    { total: ["Total", "", "", "", brl(exps.reduce((t, x) => t + Number(x.amount), 0))] });

  r.finish(`Financeiro ${ym} - Espaço Maljj.pdf`);
}
