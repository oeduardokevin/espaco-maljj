import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Link, useNavigate } from "react-router-dom";
import { motion, type Variants } from "framer-motion";
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, Ban, CalendarCheck, CalendarDays, CalendarHeart, CalendarPlus, CheckCircle2,
  CircleDollarSign, Clock, FileSignature, Gift, Hourglass, PartyPopper, Receipt, Sparkles, Star, Sun, Wallet,
} from "lucide-react";
import { useAllReservations, useCalendarData, useContracts, useFinanceMonth, usePendingReceipts, useSettings } from "@/data/queries";
import { useAuth, firstName } from "@/hooks/useAuth";
import { greeting, longToday, todayISO } from "@/lib/dates";
import { KIND_LABEL, PAYMENT_SHORT, brl, dateBR, periodShort, spanDays, timeSlotLabel } from "@/lib/format";
import { receivables, thisMonth } from "@/lib/finance";
import { openNewReservation } from "@/lib/uiEvents";
import { Chip, KpiCard, Panel, PanelLink, QuickAction, RowButton, ToneIcon, type Tone } from "@/components/kit";
import { cn } from "@/lib/utils";
import type { PaymentStatus } from "@/lib/types";

const item: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.05 * i, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } }),
};
const PAY_TONE: Record<PaymentStatus, Tone> = { nao_informado: "muted", pendente: "warning", sinal_pago: "gold", pago: "success" };

function daysUntil(dateIso: string, today: string) {
  return Math.round((new Date(dateIso + "T12:00:00").getTime() - new Date(today + "T12:00:00").getTime()) / 86400000);
}
const when = (d: number) => (d <= 0 ? "Hoje" : d === 1 ? "Amanhã" : `Em ${d} dias`);

export default function Dashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const name = firstName(profile);
  const today = todayISO();
  const ym = thisMonth();
  const monthStart = `${ym}-01`;
  const monthEnd = (() => { const [y, m] = ym.split("-").map(Number); return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; })();

  const { data: all, isLoading } = useAllReservations();
  const { data: month } = useCalendarData(monthStart, monthEnd);
  const { data: contracts } = useContracts();
  const { data: receipts } = usePendingReceipts();
  const { data: settings } = useSettings();
  const { data: fin } = useFinanceMonth(ym);
  // Festas dos últimos 10 dias sem pedido de avaliação no Google.
  const { data: toReview } = useQuery({
    queryKey: ["reservations", "to-review", today],
    enabled: !!settings?.google_place_id,
    queryFn: async () => {
      const d = new Date(today + "T12:00:00"); d.setDate(d.getDate() - 10);
      const since = d.toISOString().slice(0, 10);
      const { data, error } = await supabase.from("reservations")
        .select("id, event_date, event_date_end, status, review_requested_at" as never)
        .neq("status", "cancelada").gte("event_date", since).lt("event_date", today)
        .is("review_requested_at" as never, null).order("event_date", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as unknown as { id: string; event_date: string; event_date_end: string | null }[]).filter((x) => (x.event_date_end ?? x.event_date) < today);
    },
  });

  const s = useMemo(() => {
    const list = all ?? [];
    const future = list.filter((r) => (r.event_date_end ?? r.event_date) >= today && r.status !== "cancelada");
    const thisMonthRes = list.filter((r) => r.event_date >= monthStart && r.event_date <= monthEnd && r.status !== "cancelada");
    const soon = future.filter((r) => daysUntil(r.event_date, today) <= 1);
    const pre = future.filter((r) => r.status === "pre_reserva");
    const conflictDates = new Set(future.filter((r) => r.conflicts > 0).map((r) => r.event_date));
    const rec = receivables(list, settings, today);
    const late = rec.list.filter((x) => x.group === "atrasado");
    const week = rec.list.filter((x) => x.group === "semana");
    const toReceive = rec.list.reduce((t, x) => t + (x.r.remaining ?? 0), 0);

    const busy = new Set<string>();
    const inMonth = (d: string | null) => !!d && d >= monthStart && d <= monthEnd;
    for (const r of month?.reservations ?? []) {
      if (r.status === "cancelada") continue;
      for (let i = 0; i < spanDays(r.event_date, r.event_date_end); i++) {
        const d = new Date(r.event_date + "T12:00:00"); d.setDate(d.getDate() + i);
        const iso = d.toISOString().slice(0, 10);
        if (inMonth(iso)) busy.add(iso);
      }
    }
    for (const b of month?.blocks ?? []) if (inMonth(b.date)) busy.add(b.date);
    let freeDays = 0;
    for (let d = Math.max(Number(today.slice(8)), 1); today.slice(0, 7) === ym && d <= Number(monthEnd.slice(8)); d++) {
      const iso = `${ym}-${String(d).padStart(2, "0")}`;
      if (!busy.has(iso)) freeDays++;
    }
    return {
      future, upcoming: future.slice(0, 6), monthCount: thisMonthRes.length, soon, pre, late, week, toReceive,
      conflicts: conflictDates.size, freeDays,
    };
  }, [all, month, settings, today, ym, monthStart, monthEnd]);

  const c = useMemo(() => {
    const active = (contracts ?? []).filter((x) => x.status !== "cancelado" && x.reservation?.status !== "cancelada");
    const toSign = active.filter((x) => x.status === "aguardando_assinatura");
    const confirmed = active.filter((x) => x.status === "assinado" && (x.reservation?.payment_status === "sinal_pago" || x.reservation?.payment_status === "pago"));
    return { active: active.length, toSign: toSign.length, confirmed: confirmed.length };
  }, [contracts]);

  const money = useMemo(() => {
    const received = (fin?.payments ?? []).reduce((t, p) => t + Number(p.amount), 0) + (fin?.incomes ?? []).reduce((t, p) => t + Number(p.amount), 0);
    const spent = (fin?.expenses ?? []).filter((e) => e.paid).reduce((t, e) => t + Number(e.amount), 0);
    const toPay = (fin?.expenses ?? []).filter((e) => !e.paid).reduce((t, e) => t + Number(e.amount), 0);
    return { received, spent, toPay, balance: received - spent };
  }, [fin]);

  const tasks: { key: string; icon: typeof Clock; tone: Tone; title: string; sub: string; go: () => void }[] = [];
  for (const r of s.soon) tasks.push({ key: "soon" + r.id, icon: PartyPopper, tone: "gold", title: `${when(daysUntil(r.event_date, today))}: festa de ${r.client_name}`, sub: `${r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)} · ${PAYMENT_SHORT[r.payment_status]}`, go: () => navigate(`?reserva=${r.id}`) });
  if ((receipts?.length ?? 0) > 0) tasks.push({ key: "rec", icon: Receipt, tone: "warning", title: `${receipts!.length} ${receipts!.length === 1 ? "comprovante para conferir" : "comprovantes para conferir"}`, sub: "A IA já leu; falta só você confirmar", go: () => (receipts!.length === 1 && receipts![0].reservation ? navigate(`?reserva=${receipts![0].reservation.id}`) : navigate("/admin/contratos")) });
  if (s.late.length) tasks.push({ key: "late", icon: AlertTriangle, tone: "danger", title: `${s.late.length} ${s.late.length === 1 ? "restante atrasado" : "restantes atrasados"}`, sub: brl(s.late.reduce((t, x) => t + (x.r.remaining ?? 0), 0)) + " para cobrar", go: () => navigate("/admin/financeiro?aba=receber") });
  if (c.toSign) tasks.push({ key: "sign", icon: FileSignature, tone: "info", title: `${c.toSign} ${c.toSign === 1 ? "contrato aguardando assinatura" : "contratos aguardando assinatura"}`, sub: "Envie o link pelo WhatsApp", go: () => navigate("/admin/contratos?filtro=aguardando_assinatura") });
  if (s.pre.length) tasks.push({ key: "pre", icon: Hourglass, tone: "warning", title: `${s.pre.length} ${s.pre.length === 1 ? "pré-reserva esperando o sinal" : "pré-reservas esperando o sinal"}`, sub: "A data se libera sozinha se o prazo vencer", go: () => navigate("/admin/contratos") });
  if (s.week.length) tasks.push({ key: "week", icon: Clock, tone: "gold", title: `${s.week.length} ${s.week.length === 1 ? "restante vence" : "restantes vencem"} nos próximos 7 dias`, sub: brl(s.week.reduce((t, x) => t + (x.r.remaining ?? 0), 0)), go: () => navigate("/admin/financeiro?aba=receber") });
  if (toReview?.length) tasks.push({ key: "review", icon: Star, tone: "gold", title: `${toReview.length} ${toReview.length === 1 ? "festa recente: peça a avaliação" : "festas recentes: peça a avaliação"}`, sub: "Um toque abre o WhatsApp com o link do Google", go: () => navigate(`?reserva=${toReview[0].id}`) });
  if (s.conflicts) tasks.push({ key: "conf", icon: Ban, tone: "danger", title: `${s.conflicts} ${s.conflicts === 1 ? "data com duas reservas" : "datas com duas reservas"}`, sub: "Abra a agenda e decida qual vale", go: () => navigate("/admin/agenda") });

  const chips = [
    { icon: CalendarDays, text: `${s.monthCount} ${s.monthCount === 1 ? "evento" : "eventos"} no mês` },
    { icon: FileSignature, text: `${c.toSign} a assinar` },
    { icon: Wallet, text: `${brl(s.toReceive)} a receber` },
    { icon: Sparkles, text: `${s.freeDays} ${s.freeDays === 1 ? "data livre" : "datas livres"} no mês` },
  ];

  const maxBar = Math.max(money.received, money.spent, 1);

  return (
    <div className="space-y-5">
      {/* ── Faixa de boas-vindas ─────────────────────────────────────── */}
      <motion.section initial="hidden" animate="show" custom={0} variants={item} className="hero-espresso rounded-[28px] px-6 py-7 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.16em] text-gold-bright/90"><Sun className="h-3.5 w-3.5" /> {longToday()}</p>
            <h1 className="mt-2 font-display text-[34px] leading-[1.05] text-espresso-fg sm:text-[42px]">{greeting()}{name ? `, ${name}` : ""}.</h1>
            <p className="mt-1.5 text-[14.5px] text-espresso-muted">Espaço Maljj · o que está acontecendo hoje</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {chips.map((x) => (
                <span key={x.text} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.07] px-3 py-1.5 text-[12.5px] font-semibold text-espresso-fg">
                  <x.icon className="h-3.5 w-3.5 text-gold-bright" /> {isLoading ? "…" : x.text}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => openNewReservation()} className="glass-gold inline-flex h-11 items-center gap-2 rounded-full px-5 text-[14px] font-semibold active:scale-95"><CalendarPlus className="h-[18px] w-[18px]" /> Nova reserva</button>
            <Link to="/admin/financeiro?aba=receber" className="inline-flex h-11 items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-4 text-[14px] font-semibold text-espresso-fg transition-colors hover:bg-white/[0.12]"><CircleDollarSign className="h-[18px] w-[18px] text-gold-bright" /> A receber</Link>
            <Link to="/admin/agenda" className="inline-flex h-11 items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-4 text-[14px] font-semibold text-espresso-fg transition-colors hover:bg-white/[0.12]"><CalendarDays className="h-[18px] w-[18px] text-gold-bright" /> Agenda</Link>
          </div>
        </div>
      </motion.section>

      {/* ── Para hoje ────────────────────────────────────────────────── */}
      <motion.div initial="hidden" animate="show" custom={1} variants={item}>
        <Panel icon={Sun} title="Para fazer hoje" subtitle={tasks.length ? `${tasks.length} ${tasks.length === 1 ? "item precisa" : "itens precisam"} da sua atenção` : undefined} bodyClassName="-mx-2">
          {isLoading ? (
            <div className="space-y-2 px-2">{Array.from({ length: 3 }, (_, i) => <div key={i} className="skeleton h-14" />)}</div>
          ) : tasks.length === 0 ? (
            <div className="flex items-center gap-3 px-2 py-2">
              <ToneIcon icon={CheckCircle2} tone="success" />
              <div><p className="font-semibold">Tudo em dia</p><p className="text-[13px] text-muted-foreground">Nenhum comprovante, assinatura ou cobrança pendente.</p></div>
            </div>
          ) : (
            <div className="space-y-0.5">
              {tasks.map((t) => (
                <RowButton key={t.key} onClick={t.go}>
                  <ToneIcon icon={t.icon} tone={t.tone} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-semibold">{t.title}</span>
                    <span className="block truncate text-[12.5px] text-muted-foreground">{t.sub}</span>
                  </span>
                </RowButton>
              ))}
            </div>
          )}
        </Panel>
      </motion.div>

      {/* ── Ações rápidas ─────────────────────────────────────────────── */}
      <motion.div initial="hidden" animate="show" custom={2} variants={item}>
        <p className="mb-2.5 px-1 text-[13px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Ações rápidas</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <QuickAction icon={CalendarPlus} tone="gold" label="Nova reserva" hint="Uma ou várias diárias" onClick={() => openNewReservation()} />
          <QuickAction icon={CircleDollarSign} tone="success" label="Registrar pagamento" hint="Sinal ou restante" to="/admin/financeiro?aba=receber" />
          <QuickAction icon={ArrowDownRight} tone="danger" label="Lançar despesa" hint="Ou foto da nota com IA" to="/admin/financeiro?novo=despesa" />
          <QuickAction icon={Ban} tone="info" label="Bloquear data" hint="Manutenção ou uso próprio" to="/admin/agenda?bloquear=1" />
        </div>
      </motion.div>

      {/* ── Números ───────────────────────────────────────────────────── */}
      <motion.div initial="hidden" animate="show" custom={3} variants={item} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard icon={FileSignature} tone="info" label="Contratos ativos" value={c.active} hint={`${c.toSign} aguardando assinatura`} to="/admin/contratos" loading={!contracts} />
        <KpiCard icon={CheckCircle2} tone="success" label="Confirmados" value={c.confirmed} hint="Assinados e com sinal" to="/admin/contratos?filtro=confirmados" loading={!contracts} />
        <KpiCard icon={Hourglass} tone="warning" label="A receber" value={brl(s.toReceive)} hint={s.late.length ? `${s.late.length} em atraso` : "Nenhum atraso"} to="/admin/financeiro?aba=receber" loading={isLoading} />
        <KpiCard icon={CalendarHeart} tone="gold" label="Eventos futuros" value={s.future.length} hint={`${s.freeDays} datas livres neste mês`} to="/admin/agenda" loading={isLoading} />
      </motion.div>

      {/* ── Próximos eventos + financeiro do mês ──────────────────────── */}
      <motion.div initial="hidden" animate="show" custom={4} variants={item} className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel icon={CalendarCheck} title="Próximos eventos" subtitle="Toque para abrir a ficha" action={<PanelLink to="/admin/agenda">Agenda</PanelLink>} bodyClassName="-mx-2">
          {isLoading && <div className="space-y-2 px-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-16" />)}</div>}
          {!isLoading && s.upcoming.length === 0 && <p className="px-2 py-6 text-center text-[14px] text-muted-foreground">Nenhum evento marcado.</p>}
          <div className="space-y-1">
            {s.upcoming.map((r) => {
              const d = daysUntil(r.event_date, today);
              const n = spanDays(r.event_date, r.event_date_end);
              return (
                <RowButton key={r.id} onClick={() => navigate(`?reserva=${r.id}`)} className={cn(r.conflicts > 0 && "bg-destructive/[0.04]")}>
                  <div className={cn("w-[58px] shrink-0 rounded-xl py-1.5 text-center", d <= 1 ? "bg-espresso text-espresso-fg dark:bg-gold dark:text-ink" : "bg-tint/[0.05]")}>
                    <p className="tabular text-[19px] font-bold leading-none">{r.event_date.slice(8)}</p>
                    <p className={cn("mt-0.5 text-[10.5px] font-bold uppercase", d <= 1 ? "text-gold-bright dark:text-ink/70" : "text-muted-foreground")}>
                      {new Date(r.event_date + "T12:00:00").toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}
                    </p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-[14.5px] font-semibold">
                      {r.kind !== "diaria" && <Gift className="h-4 w-4 shrink-0 text-gold-soft" />}
                      {r.conflicts > 0 && <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />}
                      <span className="truncate">{r.client_name}</span>
                    </p>
                    <p className="truncate text-[12.5px] text-muted-foreground">
                      {when(d)} · {n > 1 ? `${n} diárias (${periodShort(r.event_date, r.event_date_end)})` : r.kind !== "diaria" ? KIND_LABEL[r.kind] : timeSlotLabel(r.time_slot)}
                    </p>
                  </div>
                  <span className="hidden sm:block"><Chip tone={r.status === "pre_reserva" ? "warning" : PAY_TONE[r.payment_status]} dot>{r.status === "pre_reserva" ? "Pré-reserva" : PAYMENT_SHORT[r.payment_status]}</Chip></span>
                </RowButton>
              );
            })}
          </div>
        </Panel>

        <Panel icon={Wallet} tone="success" title="Financeiro do mês" subtitle={new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric" })} action={<PanelLink to="/admin/financeiro">Abrir</PanelLink>}>
          <p className="text-[12.5px] font-semibold text-muted-foreground">Saldo do mês</p>
          <p className={cn("tabular font-display text-[34px] leading-tight", money.balance < 0 ? "text-destructive" : "text-success")}>{fin ? brl(money.balance) : "…"}</p>
          <div className="mt-4 space-y-3">
            {[
              { label: "Entrou", value: money.received, icon: ArrowUpRight, tone: "success" as Tone },
              { label: "Saiu", value: money.spent, icon: ArrowDownRight, tone: "danger" as Tone },
            ].map((x) => (
              <div key={x.label}>
                <div className="mb-1 flex items-center justify-between text-[13px]">
                  <span className="flex items-center gap-1.5 font-semibold"><x.icon className={cn("h-4 w-4", x.tone === "success" ? "text-success" : "text-destructive")} /> {x.label}</span>
                  <span className="tabular font-bold">{brl(x.value)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-tint/[0.07]">
                  <motion.div className={cn("h-full rounded-full", x.tone === "success" ? "bg-success" : "bg-destructive/80")} initial={{ width: 0 }} animate={{ width: `${(x.value / maxBar) * 100}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
                </div>
              </div>
            ))}
          </div>
          {money.toPay > 0 && (
            <Link to="/admin/financeiro" className="mt-4 flex items-center justify-between rounded-xl border border-warning/30 bg-warning/[0.07] px-3 py-2 text-[13px] font-semibold text-warning">
              <span>Contas a pagar no mês</span><span className="tabular">{brl(money.toPay)}</span>
            </Link>
          )}
          <p className="mt-3 text-[12px] text-muted-foreground">Entradas: pagamentos de reservas e outras entradas registradas em {dateBR(today, { month: "long" })}.</p>
        </Panel>
      </motion.div>
    </div>
  );
}
