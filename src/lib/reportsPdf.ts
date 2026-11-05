/**
 * Relatórios em PDF com a marca (preto e dourado): contador, locações futuras e financeiro do mês.
 * Também gera os CSVs (abrem no Excel com acentos e vírgula decimal).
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
async function newDoc(title: string, subtitle: string, landscape: boolean) {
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
      ensure(h, drawHead);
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

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  // Sem acentos: o Chrome troca nomes com "ç"/"ã" por "download".
  a.href = url; a.download = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** CSV no padrão do Excel brasileiro (ponto e vírgula, BOM para acentos). */
function csv(name: string, header: string[], rows: (string | number | null)[][]) {
  const esc = (v: string | number | null) => {
    if (v == null) return "";
    const s = typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [header, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
  download(new Blob(["﻿" + body], { type: "text/csv;charset=utf-8" }), name);
}

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []) as T;
}

/* ── 1. Relatório para o contador ───────────────────────────────────── */
type CPay = {
  amount: number; paid_at: string; kind: string; method: string;
  reservation: { event_date: string; client: (Addr & { name: string; cpf: string | null; phone: string | null; email: string | null }) | null } | null;
};

async function accountantData(ym: string) {
  const { from, to } = monthRange(ym);
  return must(await supabase
    .from("payments")
    .select("amount, paid_at, kind, method, reservation:reservations(event_date, client:clients(name, cpf, phone, email, street, number, complement, district, city, state, cep, address_raw))")
    .gte("paid_at", from).lte("paid_at", to)
    .order("paid_at").order("created_at")) as unknown as CPay[];
}

export async function accountantPdf(ym: string) {
  const rows = await accountantData(ym);
  const total = rows.reduce((t, r) => t + Number(r.amount), 0);
  const label = monthLabel(ym);
  const { from, to } = monthRange(ym);
  const r = await newDoc("Relatório para o contador", `${d2(from)} a ${d2(to)} · ${label}`, true);
  r.kpis([
    { label: "Recebido no mês", value: brl(total), tone: "green" },
    { label: "Pagamentos", value: String(rows.length) },
    { label: "Clientes", value: String(new Set(rows.map((x) => x.reservation?.client?.cpf ?? x.reservation?.client?.name)).size) },
  ]);
  if (!rows.length) r.note("Nenhum pagamento registrado neste mês.");
  else r.table(
    [
      { h: "Pago em", w: 17 }, { h: "Cliente", w: 38, bold: true }, { h: "CPF", w: 24 }, { h: "Endereço", w: 70 },
      { h: "E-mail", w: 40 }, { h: "Telefone", w: 25 }, { h: "Locação", w: 17 }, { h: "Tipo", w: 22 }, { h: "Valor", w: 22, align: "right" },
    ],
    rows.map((x) => {
      const c = x.reservation?.client ?? null;
      return [d2(x.paid_at), c?.name ?? "—", cpf(c?.cpf), address(c), c?.email ?? "—", phone(c?.phone), d2(x.reservation?.event_date), `${KIND[x.kind] ?? x.kind} · ${METHOD[x.method] ?? x.method}`, brl(x.amount)];
    }),
    { total: ["Total", "", "", "", "", "", "", "", brl(total)] },
  );
  r.finish(`Contador ${ym} - Espaço Maljj.pdf`);
}

export async function accountantCsv(ym: string) {
  const rows = await accountantData(ym);
  csv(`Contador ${ym} - Espaço Maljj.csv`,
    ["Pago em", "Cliente", "CPF", "Endereço", "E-mail", "Telefone", "Data da locação", "Tipo", "Forma", "Valor"],
    rows.map((x) => {
      const c = x.reservation?.client ?? null;
      return [d2(x.paid_at), c?.name ?? "", cpf(c?.cpf), address(c), c?.email ?? "", phone(c?.phone), d2(x.reservation?.event_date), KIND[x.kind] ?? x.kind, METHOD[x.method] ?? x.method, Number(x.amount)];
    }));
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

export async function futureCsv() {
  const { res, byRes } = await futureData();
  csv("Locações futuras - Espaço Maljj.csv",
    ["Data", "Até", "Horário", "Cliente", "Telefone", "Situação", "Pagamentos", "Total", "Pago", "Falta"],
    res.map((x) => [d2(x.event_date), x.event_date_end ? d2(x.event_date_end) : "", slot(x), x.client_name, phone(x.client_phone), situ(x),
      (byRes.get(x.id) ?? []).map((p) => `${d2(p.paid_at)} ${KIND[p.kind] ?? p.kind} ${brl(p.amount)}`).join(" | "),
      Number(x.total_value ?? 0), Number(x.paid_total), Number(x.remaining ?? 0)]));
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
