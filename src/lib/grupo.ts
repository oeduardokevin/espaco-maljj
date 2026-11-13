/**
 * Grupo Maljj: Espaço (festas) + Arena (quadra) — mesmo dono, mesmo CNPJ.
 * Junta o dinheiro dos dois para a visão do dono e para o extrato do contador.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { daysBetween, dueDate, monthRange, shiftMonth } from "@/lib/finance";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const N = (v: unknown) => Number(v ?? 0);
const must = <T,>(r: { data: T | null; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return (r.data ?? []) as T; };

export type Biz = "espaco" | "arena";
export const BIZ_LABEL: Record<Biz, string> = { espaco: "Espaço Maljj", arena: "Arena Maljj" };

export interface Entry { biz: Biz; date: string; who: string; what: string; method: string | null; amount: number }
export interface Spend { biz: Biz; date: string; description: string; category: string; method: string | null; paid: boolean; amount: number }
export interface Late { biz: Biz; id: string; who: string; phone: string | null; what: string; due: string; days: number; amount: number }

export interface GroupMonth {
  ym: string; from: string; to: string;
  entries: Entry[]; spends: Spend[];
  sum: Record<Biz, { recebido: number; despesas: number; aPagar: number; resultado: number; pix: number; dinheiro: number; cartao: number }>;
}

/** Tudo o que entrou e saiu no mês, nos dois negócios (regime de caixa). */
export async function fetchGroupMonth(ym: string): Promise<GroupMonth> {
  const { from, to } = monthRange(ym);
  const [pays, incs, exps, cats, ab, af, ax] = await Promise.all([
    db.from("payments").select("amount, paid_at, kind, method, reservation:reservations(event_date, client:clients(name))").gte("paid_at", from).lte("paid_at", to),
    db.from("incomes").select("description, amount, date, method").gte("date", from).lte("date", to),
    db.from("expenses").select("description, amount, date, paid, method, category_id").gte("date", from).lte("date", to),
    db.from("expense_categories").select("id, name"),
    db.from("arena_bookings").select("price, paid_amount, payment_status, payment_method, paid_at, kind, date, title, client:arena_clients(name)")
      .in("payment_status", ["pago", "parcial"]).gte("paid_at", from).lte("paid_at", to),
    db.from("arena_fees").select("amount, paid_at, payment_method, student:arena_students(name), class:arena_classes(name)").eq("status", "pago").gte("paid_at", from).lte("paid_at", to),
    db.from("arena_expenses").select("description, amount, date, category, payment_method").gte("date", from).lte("date", to),
  ]);
  const cat = new Map((must(cats) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const KIND: Record<string, string> = { sinal: "Sinal da festa", restante: "Restante da festa", parcial: "Parcela da festa", outro: "Pagamento da festa" };
  const AK: Record<string, string> = { avulso: "Jogo avulso", mensalista: "Mensalista", evento: "Evento na quadra", aula: "Aula" };
  const d2 = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

  const entries: Entry[] = [
    ...(must(pays) as { amount: number; paid_at: string; kind: string; method: string; reservation?: { event_date: string; client?: { name: string } } }[]).map((p) => ({
      biz: "espaco" as const, date: p.paid_at, who: p.reservation?.client?.name ?? "—",
      what: `${KIND[p.kind] ?? "Pagamento"}${p.reservation?.event_date ? ` de ${d2(p.reservation.event_date)}` : ""}`, method: p.method, amount: N(p.amount),
    })),
    ...(must(incs) as { description: string; amount: number; date: string; method: string | null }[]).map((i) => ({
      biz: "espaco" as const, date: i.date, who: "—", what: i.description, method: i.method, amount: N(i.amount),
    })),
    ...(must(ab) as { price: number; paid_amount: number; payment_status: string; payment_method: string | null; paid_at: string; kind: string; date: string; title: string | null; client?: { name: string } | null }[]).map((b) => ({
      biz: "arena" as const, date: b.paid_at, who: b.title || b.client?.name || "—", what: `${AK[b.kind] ?? "Reserva"} de ${d2(b.date)}`,
      method: b.payment_method, amount: b.payment_status === "pago" ? N(b.price) : N(b.paid_amount),
    })),
    ...(must(af) as { amount: number; paid_at: string; payment_method: string | null; student?: { name: string }; class?: { name: string } }[]).map((f) => ({
      biz: "arena" as const, date: f.paid_at, who: f.student?.name ?? "—", what: `Mensalidade · ${f.class?.name ?? "escolinha"}`, method: f.payment_method, amount: N(f.amount),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.biz.localeCompare(b.biz));

  const spends: Spend[] = [
    ...(must(exps) as { description: string; amount: number; date: string; paid: boolean; method: string | null; category_id: string }[]).map((e) => ({
      biz: "espaco" as const, date: e.date, description: e.description, category: cat.get(e.category_id) ?? "Outros", method: e.method, paid: e.paid, amount: N(e.amount),
    })),
    ...(must(ax) as { description: string; amount: number; date: string; category: string; payment_method: string | null }[]).map((e) => ({
      biz: "arena" as const, date: e.date, description: e.description, category: e.category, method: e.payment_method, paid: true, amount: N(e.amount),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.biz.localeCompare(b.biz));

  const blank = () => ({ recebido: 0, despesas: 0, aPagar: 0, resultado: 0, pix: 0, dinheiro: 0, cartao: 0 });
  const sum: GroupMonth["sum"] = { espaco: blank(), arena: blank() };
  for (const e of entries) {
    const s = sum[e.biz]; s.recebido += e.amount;
    if (e.method === "pix") s.pix += e.amount; else if (e.method === "dinheiro") s.dinheiro += e.amount; else if (e.method === "cartao") s.cartao += e.amount;
  }
  for (const x of spends) { if (x.paid) sum[x.biz].despesas += x.amount; else sum[x.biz].aPagar += x.amount; }
  for (const b of ["espaco", "arena"] as Biz[]) sum[b].resultado = sum[b].recebido - sum[b].despesas;
  return { ym, from, to, entries, spends, sum };
}

export const useGroupMonth = (ym: string) => useQuery({ queryKey: ["grupo", "mes", ym], queryFn: () => fetchGroupMonth(ym), staleTime: 60_000 });

/** Recebido e despesas dos últimos 6 meses, por negócio. */
export function useGroupHistory(ym: string) {
  return useQuery({
    queryKey: ["grupo", "hist", ym],
    queryFn: async () => {
      const months = Array.from({ length: 6 }, (_, i) => shiftMonth(ym, i - 5));
      const all = await Promise.all(months.map((m) => fetchGroupMonth(m)));
      return all.map((g) => ({ ym: g.ym, espaco: g.sum.espaco.recebido, arena: g.sum.arena.recebido, despesas: g.sum.espaco.despesas + g.sum.arena.despesas }));
    },
    staleTime: 5 * 60_000,
  });
}

/** Quem está devendo hoje, nos dois negócios. */
export function useGroupLate() {
  return useQuery({
    queryKey: ["grupo", "atrasados"],
    queryFn: async (): Promise<{ list: Late[]; unknown: number }> => {
      const today = new Date().toLocaleDateString("en-CA");
      const [res, st, ab, af] = await Promise.all([
        db.from("reservation_overview").select("id, event_date, remaining_due_date, remaining, status, payment_status, client_name, client_phone")
          .eq("status", "reservada").gt("remaining", 0),
        db.from("settings").select("remaining_due_days").limit(1).maybeSingle(),
        db.from("arena_bookings").select("id, date, start_time, price, paid_amount, kind, title, client:arena_clients(name, phone)")
          .eq("status", "ativa").in("payment_status", ["pendente", "parcial"]).lt("date", today),
        db.from("arena_fees").select("id, due_date, amount, student:arena_students(name, phone, guardian_phone), class:arena_classes(name)")
          .eq("status", "pendente").lt("due_date", today),
      ]);
      const settings = st.data as { remaining_due_days: number | null } | null;
      const list: Late[] = [];
      let unknown = 0;
      for (const r of must(res) as { id: string; event_date: string; remaining_due_date: string | null; remaining: number; payment_status: string; client_name: string; client_phone: string | null }[]) {
        if (r.payment_status === "nao_informado") { unknown++; continue; }
        const due = dueDate(r, settings);
        if (due >= today) continue;
        list.push({ biz: "espaco", id: r.id, who: r.client_name, phone: r.client_phone, what: `Festa de ${r.event_date.split("-").reverse().join("/")}`, due, days: daysBetween(due, today), amount: N(r.remaining) });
      }
      for (const b of must(ab) as { id: string; date: string; start_time: string; price: number; paid_amount: number; kind: string; title: string | null; client?: { name: string; phone: string | null } | null }[]) {
        list.push({ biz: "arena", id: b.id, who: b.title || b.client?.name || "—", phone: b.client?.phone ?? null, what: `Jogo de ${b.date.split("-").reverse().slice(0, 2).join("/")} às ${b.start_time.slice(0, 2)}h`, due: b.date, days: daysBetween(b.date, today), amount: N(b.price) - N(b.paid_amount) });
      }
      for (const f of must(af) as { id: string; due_date: string; amount: number; student?: { name: string; phone: string | null; guardian_phone: string | null }; class?: { name: string } }[]) {
        list.push({ biz: "arena", id: f.id, who: f.student?.name ?? "—", phone: f.student?.guardian_phone || f.student?.phone || null, what: `Mensalidade · ${f.class?.name ?? ""}`, due: f.due_date, days: daysBetween(f.due_date, today), amount: N(f.amount) });
      }
      return { list: list.sort((a, b) => b.days - a.days), unknown };
    },
    staleTime: 60_000,
  });
}

// ─── Extrato para o contador (PDF e planilha) ────────────────────────────────
const METHOD: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", boleto: "Boleto", transferencia: "Transferência", outro: "Outro" };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const d2 = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

function notes(g: GroupMonth) {
  return [
    "Espaço Maljj e Arena Maljj são atividades da mesma empresa (mesmo CNPJ). Os valores estão separados por atividade e somados no total.",
    "Regime de caixa: entra no mês o que foi efetivamente recebido no mês (pela data do pagamento).",
    "Espaço: locação de salão para festas e eventos. Arena: locação de quadra de areia por hora e mensalidades da escolinha de esportes.",
    g.sum.espaco.aPagar > 0 ? `Despesas do Espaço lançadas no mês e ainda não pagas: ${brl(g.sum.espaco.aPagar)} (fora do total pago).` : "",
    "Os relatórios detalhados de cada atividade (com dados dos clientes para nota fiscal) continuam disponíveis em Relatórios, no Espaço.",
  ].filter(Boolean);
}

export async function groupPdf(ym: string, monthName: string) {
  const g = await fetchGroupMonth(ym);
  const { newDoc } = await import("@/lib/reportsPdf");
  const r = await newDoc("Extrato do Grupo Maljj", `${d2(g.from)} a ${d2(g.to)} · ${monthName}`, true);
  const tot = { rec: g.sum.espaco.recebido + g.sum.arena.recebido, desp: g.sum.espaco.despesas + g.sum.arena.despesas };
  r.kpis([
    { label: "Recebido no mês", value: brl(tot.rec), tone: "green" },
    { label: "Espaço · Arena", value: `${brl(g.sum.espaco.recebido)} · ${brl(g.sum.arena.recebido)}` },
    { label: "Despesas pagas", value: brl(tot.desp), tone: "red" },
    { label: "Resultado de caixa", value: brl(tot.rec - tot.desp), tone: tot.rec - tot.desp >= 0 ? "green" : "red" },
  ]);
  r.heading("Resumo por atividade");
  r.table(
    [{ h: "Atividade", w: 50, bold: true }, { h: "Recebido", w: 30, align: "right" }, { h: "Pix", w: 28, align: "right" }, { h: "Dinheiro", w: 28, align: "right" }, { h: "Cartão", w: 28, align: "right" }, { h: "Despesas pagas", w: 32, align: "right" }, { h: "Resultado", w: 30, align: "right" }],
    (["espaco", "arena"] as Biz[]).map((b) => [BIZ_LABEL[b], brl(g.sum[b].recebido), brl(g.sum[b].pix), brl(g.sum[b].dinheiro), brl(g.sum[b].cartao), brl(g.sum[b].despesas), brl(g.sum[b].resultado)]),
    { total: ["Total do grupo", brl(tot.rec), brl(g.sum.espaco.pix + g.sum.arena.pix), brl(g.sum.espaco.dinheiro + g.sum.arena.dinheiro), brl(g.sum.espaco.cartao + g.sum.arena.cartao), brl(tot.desp), brl(tot.rec - tot.desp)] },
  );
  r.heading(`Entradas do mês (${g.entries.length})`);
  if (!g.entries.length) r.note("Nenhuma entrada no mês.");
  else r.table(
    [{ h: "Data", w: 20 }, { h: "Atividade", w: 26 }, { h: "Cliente / aluno", w: 52, bold: true }, { h: "Referente a", w: 70 }, { h: "Forma", w: 22 }, { h: "Valor", w: 26, align: "right" }],
    g.entries.map((e) => [d2(e.date), e.biz === "espaco" ? "Espaço" : "Arena", e.who, e.what, METHOD[e.method ?? ""] ?? "—", brl(e.amount)]),
    { total: ["Total", "", "", "", "", brl(tot.rec)] },
  );
  r.heading(`Despesas do mês (${g.spends.length})`);
  if (!g.spends.length) r.note("Nenhuma despesa no mês.");
  else r.table(
    [{ h: "Data", w: 20 }, { h: "Atividade", w: 26 }, { h: "Descrição", w: 80 }, { h: "Categoria", w: 34 }, { h: "Forma", w: 22 }, { h: "Situação", w: 18 }, { h: "Valor", w: 26, align: "right" }],
    g.spends.map((x) => [d2(x.date), x.biz === "espaco" ? "Espaço" : "Arena", x.description, x.category, METHOD[x.method ?? ""] ?? "—", x.paid ? "Paga" : "A pagar", brl(x.amount)]),
    { total: ["Total pago", "", "", "", "", "", brl(tot.desp)] },
  );
  r.heading("Observações para a contabilidade");
  notes(g).forEach((n) => r.note(`• ${n}`));
  r.finish(`Extrato ${ym} - Grupo Maljj.pdf`);
}

export async function groupXlsx(ym: string, monthName: string) {
  const g = await fetchGroupMonth(ym);
  const [{ buildXlsx }, { download }] = await Promise.all([import("@/lib/xlsx"), import("@/lib/reportsPdf")]);
  const period = `${d2(g.from)} a ${d2(g.to)} · ${monthName}`;
  const money = (v: number) => ({ money: v });
  const tot = { rec: g.sum.espaco.recebido + g.sum.arena.recebido, desp: g.sum.espaco.despesas + g.sum.arena.despesas };
  const blob = await buildXlsx([
    {
      name: "Resumo", title: "Extrato do Grupo Maljj", subtitle: `Espaço MALJJ LTDA · CNPJ 46.941.905/0001-67 · ${period}`,
      cols: [{ h: "Atividade", w: 26 }, { h: "Recebido", w: 15, kind: "money" }, { h: "Pix", w: 14, kind: "money" }, { h: "Dinheiro", w: 14, kind: "money" }, { h: "Cartão", w: 14, kind: "money" }, { h: "Despesas pagas", w: 16, kind: "money" }, { h: "Resultado", w: 15, kind: "money" }],
      rows: (["espaco", "arena"] as Biz[]).map((b) => [BIZ_LABEL[b], money(g.sum[b].recebido), money(g.sum[b].pix), money(g.sum[b].dinheiro), money(g.sum[b].cartao), money(g.sum[b].despesas), money(g.sum[b].resultado)]),
      total: ["Total do grupo", money(tot.rec), money(g.sum.espaco.pix + g.sum.arena.pix), money(g.sum.espaco.dinheiro + g.sum.arena.dinheiro), money(g.sum.espaco.cartao + g.sum.arena.cartao), money(tot.desp), money(tot.rec - tot.desp)],
      notes: notes(g),
    },
    {
      name: "Entradas", title: "Entradas do mês (caixa)", subtitle: period,
      cols: [{ h: "Data", w: 11, kind: "date" }, { h: "Atividade", w: 13 }, { h: "Cliente / aluno", w: 30 }, { h: "Referente a", w: 36 }, { h: "Forma", w: 11 }, { h: "Valor", w: 14, kind: "money" }],
      rows: g.entries.map((e) => [{ date: e.date }, BIZ_LABEL[e.biz], e.who, e.what, METHOD[e.method ?? ""] ?? "", money(e.amount)]),
      total: ["Total", `${g.entries.length} entrada(s)`, null, null, null, money(tot.rec)],
    },
    {
      name: "Despesas", title: "Despesas do mês", subtitle: period,
      cols: [{ h: "Data", w: 11, kind: "date" }, { h: "Atividade", w: 13 }, { h: "Descrição", w: 40 }, { h: "Categoria", w: 20 }, { h: "Forma", w: 11 }, { h: "Situação", w: 10 }, { h: "Valor", w: 14, kind: "money" }],
      rows: g.spends.map((x) => [{ date: x.date }, BIZ_LABEL[x.biz], x.description, x.category, METHOD[x.method ?? ""] ?? "", x.paid ? "Paga" : "A pagar", money(x.amount)]),
      total: ["Total pago", null, null, null, null, null, money(tot.desp)],
    },
  ]);
  download(blob, `Extrato ${ym} - Grupo Maljj.xlsx`);
}
