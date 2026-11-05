import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { addDays, format, startOfDay, subDays } from "date-fns";
import {
  CalendarCheck, CalendarHeart, Check, Copy, FileSignature, Info, Link2, Loader2, MessageCircle, MousePointerClick,
  Radio, Repeat, Smartphone, Tag, TrendingUp, Users, Wallet, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/layout/PageHeader";
import { siteUrl } from "@/data/actions";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";

/* ─────────────────────────── Dados ─────────────────────────── */

type Period = "hoje" | "7d" | "30d" | "90d";
const PERIODS: { id: Period; label: string }[] = [
  { id: "hoje", label: "Hoje" },
  { id: "7d", label: "7 dias" },
  { id: "30d", label: "30 dias" },
  { id: "90d", label: "90 dias" },
];

type Metrics = {
  kpis: {
    visitantes: number; visitas: number; abriram_reserva: number; escolheram_data: number; viram_espaco: number;
    viram_valor: number; comecaram_dados: number; concluiram: number; cliques_whatsapp: number; pessoas_whatsapp: number;
    viram_incluso: number; viram_mapa: number; contratos_assinados: number; comprovantes: number;
  };
  reservas_valor: number;
  canais: { canal: string; visitas: number; visitantes: number; reservas: number; receita: number; campanhas: { nome: string; visitas: number }[] }[];
  campos: { campo: string; visitas: number }[];
  hesitacao: { tela: string; visitas: number; voltaram: number; media: number }[];
  dias: { dia: string; visitantes: number; reservas: number }[];
  aparelhos: { aparelho: string; visitas: number }[];
  no_app: { app: string; visitas: number }[];
};

function range(p: Period) {
  const now = new Date();
  const from = p === "hoje" ? startOfDay(now) : startOfDay(subDays(now, p === "7d" ? 6 : p === "30d" ? 29 : 89));
  return { from, to: addDays(now, 0.0007) /* +1 min */ };
}

function useMetrics(p: Period) {
  return useQuery({
    queryKey: ["site-metrics", p],
    queryFn: async () => {
      const { from, to } = range(p);
      const { data, error } = await supabase.rpc("site_metrics", { p_from: from.toISOString(), p_to: to.toISOString() });
      if (error) throw error;
      return data as Metrics;
    },
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const n = (v: number | undefined) => (v ?? 0).toLocaleString("pt-BR");

/* ─────────────────────────── Peças ─────────────────────────── */

function Card({ icon: Icon, title, subtitle, children, className, right }: {
  icon: LucideIcon; title: string; subtitle?: string; children: React.ReactNode; className?: string; right?: React.ReactNode;
}) {
  return (
    <section className={cn("glass rounded-[26px] p-5 sm:p-6", className)}>
      <div className="mb-4 flex items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/10 text-gold-soft"><Icon className="h-[18px] w-[18px]" strokeWidth={1.7} /></div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-bold tracking-tight">{title}</h2>
          {subtitle && <p className="text-[13px] text-muted-foreground">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function Kpi({ icon: Icon, label, value, hint, tone }: { icon: LucideIcon; label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "gold" | "ok" }) {
  return (
    <div className="surface rounded-[22px] p-4">
      <div className="flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-tint/[0.06] text-gold-soft"><Icon className="h-4 w-4" strokeWidth={1.7} /></span>
        <span className="text-[13px] font-semibold text-muted-foreground">{label}</span>
      </div>
      <div className={cn("tabular mt-3 text-[28px] font-bold leading-none tracking-tight", tone === "gold" ? "text-gold-soft" : tone === "ok" ? "text-success" : "text-foreground")}>{value}</div>
      {hint && <div className="mt-1.5 text-[12px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function Bar({ value, max, className }: { value: number; max: number; className?: string }) {
  const w = max > 0 ? Math.max(value > 0 ? 2 : 0, (value / max) * 100) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-tint/[0.07]">
      <motion.div className={cn("h-full rounded-full bg-gold", className)} initial={{ width: 0 }} animate={{ width: `${w}%` }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} />
    </div>
  );
}

function rateTone(v: number) {
  return v >= 50 ? "text-success" : v >= 20 ? "text-amber-600 dark:text-amber-400" : "text-destructive";
}

/* ─────────────────────────── Funil ─────────────────────────── */

function Funnel({ m }: { m: Metrics }) {
  const k = m.kpis;
  const steps = [
    { label: "Entraram no site", v: k.visitantes },
    { label: "Abriram a reserva", v: k.abriram_reserva },
    { label: "Escolheram a data", v: k.escolheram_data },
    { label: "Viram o valor", v: k.viram_valor },
    { label: "Começaram os dados", v: k.comecaram_dados },
    { label: "Concluíram a reserva", v: k.concluiram },
  ];
  const max = Math.max(1, steps[0].v);
  const shades = ["bg-gold", "bg-gold/90", "bg-gold/80", "bg-gold/70", "bg-gold/60", "bg-success"];
  const rates = [
    { label: "Site → Reserva", v: pct(k.abriram_reserva, k.visitantes) },
    { label: "Reserva → Data", v: pct(k.escolheram_data, k.abriram_reserva) },
    { label: "Data → Valor", v: pct(k.viram_valor, k.escolheram_data) },
    { label: "Valor → Dados", v: pct(k.comecaram_dados, k.viram_valor) },
    { label: "Dados → Concluiu", v: pct(k.concluiram, k.comecaram_dados) },
  ];
  return (
    <Card icon={TrendingUp} title="Funil da reserva" subtitle="Pessoas em cada etapa — quem voltou várias vezes conta uma.">
      <div className="space-y-2.5">
        {steps.map((s, i) => (
          <div key={s.label} className="grid grid-cols-[minmax(0,130px)_1fr_auto] items-center gap-3 sm:grid-cols-[170px_1fr_auto]">
            <span className="truncate text-right text-[13px] text-muted-foreground">{s.label}</span>
            <div className="h-8 w-full overflow-hidden rounded-xl bg-tint/[0.05]">
              <motion.div
                className={cn("h-full rounded-xl", shades[i])}
                initial={{ width: 0 }}
                animate={{ width: `${s.v > 0 ? Math.max(1.5, (s.v / max) * 100) : 0}%` }}
                transition={{ duration: 0.8, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
            <span className="tabular w-10 text-[14px] font-bold">{n(s.v)}</span>
          </div>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {rates.map((r) => (
          <div key={r.label} className="surface rounded-2xl px-3 py-2.5 text-center">
            <p className={cn("tabular text-[20px] font-bold", rateTone(r.v))}>{r.v}%</p>
            <p className="text-[11.5px] text-muted-foreground">{r.label}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

/* ─────────────────────────── Links para divulgar ─────────────────────────── */

function CopyLink({ label, hint, url }: { label: string; hint: string; url: string }) {
  const [ok, setOk] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(url); setOk(true); setTimeout(() => setOk(false), 1800); toast.success("Link copiado."); }
    catch { toast.error("Não foi possível copiar. Segure o link para copiar."); }
  }
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold">{label}</p>
        <p className="truncate text-[12.5px] text-gold-soft">{url.replace(/^https?:\/\//, "")}</p>
        <p className="text-[12px] text-muted-foreground">{hint}</p>
      </div>
      <button onClick={copy} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border hover:border-gold/50" aria-label={`Copiar ${label}`}>
        {ok ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}

function Links() {
  const base = siteUrl();
  return (
    <Card icon={Link2} title="Links para divulgar" subtitle="Use estes links para saber de onde veio cada pessoa.">
      <div className="space-y-2">
        <CopyLink label="Bio do Instagram" url={`${base}/bio`} hint="Coloque na bio: abre direto na agenda da reserva. Aparece como Instagram › link_na_bio." />
        <CopyLink label="Stories do Instagram" url={`${base}/?utm_source=instagram&utm_medium=stories`} hint="Para o adesivo de link nos stories." />
        <CopyLink label="Status do WhatsApp" url={`${base}/?utm_source=whatsapp&utm_medium=status`} hint="Para divulgar no status ou em grupos." />
        <CopyLink label="Direto para a reserva" url={`${base}/reservar?utm_source=instagram&utm_medium=direct`} hint="Para mandar no direct de quem já quer reservar." />
      </div>
    </Card>
  );
}

/* ─────────────────────────── Origem e receita ─────────────────────────── */

function Channels({ m }: { m: Metrics }) {
  const total = m.canais.reduce((t, c) => t + c.visitas, 0);
  return (
    <Card icon={Radio} title="De onde vêm os visitantes" subtitle="Origem de cada visita, com as campanhas dentro de cada uma.">
      {m.canais.length === 0 ? <Empty text="Nenhuma visita no período." /> : (
        <div className="space-y-2.5">
          {m.canais.map((c) => (
            <div key={c.canal} className="rounded-2xl border border-border p-3.5">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <p className="font-bold">{c.canal}</p>
                <p className="tabular shrink-0 text-[12.5px] text-muted-foreground">{n(c.visitas)} {c.visitas === 1 ? "visita" : "visitas"} · {pct(c.visitas, total)}%</p>
              </div>
              <Bar value={c.visitas} max={total} />
              {c.campanhas.length > 0 ? (
                <div className="mt-2.5 space-y-1">
                  {c.campanhas.map((x) => (
                    <div key={x.nome} className="flex justify-between text-[12.5px]">
                      <span className="text-muted-foreground">{x.nome}</span>
                      <span className="tabular font-semibold">{n(x.visitas)}</span>
                    </div>
                  ))}
                </div>
              ) : c.canal !== "Direto" ? (
                <p className="mt-2 text-[12px] text-muted-foreground">Sem campanha marcada — use os links prontos ao lado.</p>
              ) : (
                <p className="mt-2 text-[12px] text-muted-foreground">Digitou o endereço, abriu um link salvo ou veio de um app que não informa a origem.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Revenue({ m }: { m: Metrics }) {
  const rows = m.canais.filter((c) => c.reservas > 0).sort((a, b) => b.receita - a.receita);
  const max = Math.max(1, ...rows.map((r) => r.receita));
  return (
    <Card icon={Wallet} title="Reservas por origem" subtitle="Reservas feitas pelo site no período, pela origem da visita.">
      {rows.length === 0 ? <Empty text="Nenhuma reserva pelo site no período." /> : (
        <div className="space-y-2.5">
          {rows.map((r) => (
            <div key={r.canal} className="rounded-2xl border border-border p-3.5">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <div>
                  <p className="font-bold">{r.canal}</p>
                  <p className="text-[12px] text-muted-foreground">{r.reservas} {r.reservas === 1 ? "reserva" : "reservas"}</p>
                </div>
                <p className="tabular text-[17px] font-bold">{brl(r.receita)}</p>
              </div>
              <Bar value={r.receita} max={max} />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ─────────────────────────── Formulário e hesitação ─────────────────────────── */

const FIELDS: [string, string][] = [
  ["nome", "Nome completo"], ["cpf", "CPF"], ["telefone", "WhatsApp"], ["email", "E-mail"], ["cep", "CEP"],
  ["rua", "Rua"], ["numero", "Número"], ["bairro", "Bairro"], ["cidade", "Cidade"],
];

function Form({ m }: { m: Metrics }) {
  const by = new Map(m.campos.map((c) => [c.campo, c.visitas]));
  const max = Math.max(1, ...m.campos.map((c) => c.visitas));
  const rows = FIELDS.map(([k, label]) => ({ label, v: by.get(k) ?? 0 }));
  return (
    <Card icon={MousePointerClick} title="Onde o formulário perde gente" subtitle="Visitas que tocaram em cada campo dos dados, na ordem em que aparecem.">
      {m.campos.length === 0 ? <Empty text="Ninguém começou a preencher os dados no período." /> : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.label} className="grid grid-cols-[100px_1fr_auto] items-center gap-3">
              <span className="truncate text-[13px] text-muted-foreground">{r.label}</span>
              <Bar value={r.v} max={max} />
              <span className="tabular w-8 text-right text-[13px] font-bold">{r.v}</span>
            </div>
          ))}
          <div className="grid grid-cols-[100px_1fr_auto] items-center gap-3 pt-1">
            <span className="text-[13px] font-semibold">Concluíram</span>
            <Bar value={m.kpis.concluiram} max={max} className="bg-success" />
            <span className="tabular w-8 text-right text-[13px] font-bold text-success">{m.kpis.concluiram}</span>
          </div>
        </div>
      )}
    </Card>
  );
}

const SCREENS: [string, string][] = [
  ["agenda", "Agenda (escolher a data)"], ["evento", "Seu evento"], ["espaco", "O espaço"], ["valor", "Valor"],
  ["incluso", "O que está incluso"], ["mapa", "Mapa / onde fica"], ["dados", "Seus dados"], ["revisao", "Revisão"],
];

function Hesitation({ m }: { m: Metrics }) {
  const by = new Map(m.hesitacao.map((h) => [h.tela, h]));
  const items = SCREENS.map(([k, label]) => ({ label, h: by.get(k) })).filter((x) => x.h);
  return (
    <Card icon={Repeat} title="Hesitação" subtitle="Quem voltou à mesma tela mais de uma vez antes de decidir.">
      {items.length === 0 ? <Empty text="Ninguém abriu a reserva no período." /> : (
        <div className="grid gap-2 sm:grid-cols-2">
          {items.map(({ label, h }) => (
            <div key={label} className="rounded-2xl border border-border px-3.5 py-3">
              <p className="text-[14px] font-semibold">{label}</p>
              <p className="text-[12.5px] text-muted-foreground">
                <b className={h!.voltaram > 0 ? "text-gold-soft" : ""}>{h!.voltaram}</b> de {h!.visitas} {h!.visitas === 1 ? "visita voltou" : "visitas voltaram"} · média de <b className="text-foreground">{String(h!.media).replace(".", ",")}×</b>
              </p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ─────────────────────────── Visitantes por dia ─────────────────────────── */

function Daily({ m, period }: { m: Metrics; period: Period }) {
  const days = useMemo(() => {
    const { from } = range(period);
    const by = new Map(m.dias.map((d) => [d.dia, d]));
    const out: { dia: string; v: number; r: number }[] = [];
    for (let d = startOfDay(from); d <= new Date(); d = addDays(d, 1)) {
      const k = format(d, "yyyy-MM-dd");
      out.push({ dia: k, v: by.get(k)?.visitantes ?? 0, r: by.get(k)?.reservas ?? 0 });
    }
    return out;
  }, [m.dias, period]);

  if (period === "hoje") return null;
  const narrow = typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches;
  const W = narrow ? 360 : 720, H = narrow ? 190 : 200, PX = 30, PY = 18;
  const max = Math.max(4, ...days.map((d) => d.v));
  const step = (W - PX - 10) / Math.max(1, days.length - 1);
  const x = (i: number) => PX + i * step;
  const y = (v: number) => H - PY - (v / max) * (H - PY * 2);
  const line = days.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(days.length - 1)},${H - PY} L${x(0)},${H - PY} Z`;
  const ticks = [0, Math.round(max / 2), max];
  const labelEvery = Math.ceil(days.length / (narrow ? 4 : 7));

  return (
    <Card icon={Users} title="Visitantes por dia" subtitle="Pessoas diferentes que entraram no site em cada dia. Os pontos dourados marcam dias com reserva.">
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="h-auto w-full" role="img" aria-label="Gráfico de visitantes por dia">
        <defs>
          <linearGradient id="vis-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--gold))" stopOpacity="0.28" />
            <stop offset="100%" stopColor="hsl(var(--gold))" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PX} x2={W - 6} y1={y(t)} y2={y(t)} className="stroke-border" strokeDasharray="3 4" />
            <text x={PX - 8} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">{t}</text>
          </g>
        ))}
        <motion.path d={area} fill="url(#vis-fill)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} />
        <motion.path d={line} fill="none" stroke="hsl(var(--gold))" strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
        {days.map((d, i) => (
          <g key={d.dia}>
            {((narrow ? days.length <= 14 : days.length <= 31) || d.r > 0) && <circle cx={x(i)} cy={y(d.v)} r={d.r > 0 ? 4.5 : 2.5} className={d.r > 0 ? "fill-gold stroke-background" : "fill-gold/70"} strokeWidth={d.r > 0 ? 2 : 0}><title>{`${format(new Date(d.dia + "T12:00:00"), "dd/MM")}: ${d.v} visitantes${d.r ? ` · ${d.r} reserva(s)` : ""}`}</title></circle>}
            {i % labelEvery === 0 || i === days.length - 1 ? (
              <text x={x(i)} y={H + 12} textAnchor={i === days.length - 1 ? "end" : i === 0 ? "start" : "middle"} className="fill-muted-foreground text-[11px]">{format(new Date(d.dia + "T12:00:00"), "dd/MM")}</text>
            ) : null}
          </g>
        ))}
      </svg>
    </Card>
  );
}

function Devices({ m }: { m: Metrics }) {
  const total = m.aparelhos.reduce((t, a) => t + a.visitas, 0);
  const inApp = m.no_app.reduce((t, a) => t + a.visitas, 0);
  if (!total) return null;
  const label: Record<string, string> = { celular: "Celular", computador: "Computador", tablet: "Tablet", outro: "Outro" };
  return (
    <Card icon={Smartphone} title="Aparelhos" subtitle="Por onde as pessoas abrem o site.">
      <div className="space-y-2.5">
        {m.aparelhos.map((a) => (
          <div key={a.aparelho} className="grid grid-cols-[100px_1fr_auto] items-center gap-3">
            <span className="text-[13px] text-muted-foreground">{label[a.aparelho] ?? a.aparelho}</span>
            <Bar value={a.visitas} max={total} />
            <span className="tabular w-12 text-right text-[13px] font-bold">{pct(a.visitas, total)}%</span>
          </div>
        ))}
      </div>
      {inApp > 0 && (
        <p className="mt-3 rounded-xl bg-tint/[0.05] px-3 py-2 text-[12.5px] text-muted-foreground">
          {m.no_app.map((a) => `${n(a.visitas)} pelo navegador do ${a.app}`).join(" · ")} — abriram o link sem sair do app.
        </p>
      )}
    </Card>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-6 text-center text-[14px] text-muted-foreground">{text}</p>;
}

/* ─────────────────────────── Página ─────────────────────────── */

export default function SiteMetrics() {
  const [period, setPeriod] = useState<Period>("7d");
  const { data: m, isLoading, isError, isFetching } = useMetrics(period);
  const k = m?.kpis;

  const switcher = (
    <div className="glass inline-flex rounded-full p-1">
      {PERIODS.map((p) => (
        <button
          key={p.id}
          onClick={() => setPeriod(p.id)}
          className={cn("relative h-9 rounded-full px-3.5 text-[14px] font-semibold transition-colors sm:px-4", period === p.id ? "text-ink" : "text-foreground/70 hover:text-foreground")}
        >
          {period === p.id && <motion.span layoutId="metrics-period" className="glass-gold absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          <span className="relative">{p.label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Métricas do site"
        subtitle={<span className="inline-flex items-center gap-2">Visitas, funil da reserva e de onde vem cada pessoa{isFetching && !isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}</span>}
        actions={switcher}
      />

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="surface h-[118px] animate-pulse rounded-[22px]" />)}
        </div>
      ) : isError || !m || !k ? (
        <div className="glass rounded-[26px] p-6 text-center text-muted-foreground">Não foi possível carregar as métricas. Tente de novo em instantes.</div>
      ) : (
        <div className="space-y-3">
          {k.visitantes === 0 && (
            <div className="flex items-start gap-3 rounded-[22px] border border-gold/35 bg-gold/[0.06] p-4 text-[14px]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold-soft" />
              <p>
                Ainda não há visitas {period === "hoje" ? "hoje" : "neste período"}. A contagem começou com a publicação desta versão do site.
                Quem está logado no painel não é contado — para testar, abra o site numa janela anônima.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
            <Kpi icon={Users} label="Visitantes" value={n(k.visitantes)} hint={`${n(k.visitas)} ${k.visitas === 1 ? "visita" : "visitas"}`} />
            <Kpi icon={CalendarHeart} label="Abriram a reserva" value={n(k.abriram_reserva)} hint={`${pct(k.abriram_reserva, k.visitantes)}% dos visitantes`} />
            <Kpi icon={CalendarCheck} label="Escolheram a data" value={n(k.escolheram_data)} hint={`${n(k.viram_espaco)} viram o espaço`} />
            <Kpi icon={Tag} label="Viram o valor" value={n(k.viram_valor)} hint={`${pct(k.viram_valor, k.visitantes)}% dos visitantes`} />
            <Kpi icon={FileSignature} label="Reservas concluídas" value={n(k.concluiram)} tone="gold" hint={`${pct(k.concluiram, k.visitantes)}% dos visitantes${m.reservas_valor ? ` · ${brl(m.reservas_valor)}` : ""}`} />
            <Kpi icon={Check} label="Contratos assinados" value={n(k.contratos_assinados)} tone={k.contratos_assinados ? "ok" : undefined} hint={`${n(k.comprovantes)} ${k.comprovantes === 1 ? "comprovante enviado" : "comprovantes enviados"}`} />
            <Kpi icon={MessageCircle} label="Cliques no WhatsApp" value={n(k.cliques_whatsapp)} hint={`${n(k.pessoas_whatsapp)} ${k.pessoas_whatsapp === 1 ? "pessoa" : "pessoas"}`} />
            <Kpi icon={MousePointerClick} label="Começaram os dados" value={n(k.comecaram_dados)} hint={`${n(k.viram_incluso)} viram o que está incluso`} />
          </div>

          <Funnel m={m} />

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 [&>*]:min-w-0">
            <Channels m={m} />
            <Links />
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 [&>*]:min-w-0">
            <Revenue m={m} />
            <Devices m={m} />
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 [&>*]:min-w-0">
            <Form m={m} />
            <Hesitation m={m} />
          </div>

          <Daily m={m} period={period} />

          <p className="px-1 text-[12px] text-muted-foreground">
            Contagem própria e anônima: cada navegador recebe um código aleatório (sem nome, telefone ou e-mail). Uma visita termina depois de 30 minutos parada.
            Equipe logada no painel não entra na conta.
          </p>
        </div>
      )}
    </>
  );
}

