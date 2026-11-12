import { CalendarClock, GraduationCap, Users, Wallet, type LucideIcon } from "lucide-react";

type Area = "agenda" | "clientes" | "escolinha" | "financeiro";

const AREAS: Record<Area, { title: string; etapa: number; icon: LucideIcon; lead: string; items: string[] }> = {
  agenda: {
    title: "Agenda por hora",
    etapa: 2,
    icon: CalendarClock,
    lead: "A quadra hora a hora, no dia ou na semana, com a cor de cada tipo de reserva e se já foi paga.",
    items: ["Reserva avulsa e evento em poucos toques", "Mensalista com horário fixo e valor combinado", "Aulas da escolinha ocupando a agenda", "Pago, não pago, parcial ou isento à vista"],
  },
  clientes: {
    title: "Clientes",
    etapa: 2,
    icon: Users,
    lead: "Quem joga na Arena, com telefone, histórico de reservas e o que está em aberto.",
    items: ["Cadastro rápido no meio da reserva", "Histórico e total gasto de cada cliente", "Mensalistas e valores combinados", "WhatsApp com um toque"],
  },
  escolinha: {
    title: "Turmas e alunos",
    etapa: 3,
    icon: GraduationCap,
    lead: "Vôlei, futevôlei e beach tennis: turmas, professores, alunos e mensalidades no mesmo lugar.",
    items: ["Turmas com vagas e lista de espera", "Alunos e responsáveis", "Mensalidades e quem está em atraso", "Frequência por aula"],
  },
  financeiro: {
    title: "Financeiro da Arena",
    etapa: 4,
    icon: Wallet,
    lead: "O que entrou, o que falta receber e quem precisa de um lembrete.",
    items: ["Pix e dinheiro por dia", "A receber de reservas e mensalidades", "Cobrança pelo WhatsApp", "Junto com o Espaço na gestão do grupo"],
  },
};

/** Telas das próximas etapas: mostram o que vai ter, sem números inventados. */
export default function ArenaSoon({ area }: { area: Area }) {
  const a = AREAS[area];
  const Icon = a.icon;
  return (
    <div className="mx-auto max-w-2xl py-4 lg:py-10">
      <div className="card relative overflow-hidden p-6 sm:p-9">
        <svg viewBox="0 0 160 300" className="pointer-events-none absolute -right-10 -top-16 h-72 rotate-[24deg] text-foreground/[0.05]" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <rect x="10" y="10" width="140" height="280" rx="2" />
          <line x1="10" y1="150" x2="150" y2="150" strokeWidth="4" />
          <line x1="10" y1="96" x2="150" y2="96" strokeDasharray="7 7" />
          <line x1="10" y1="204" x2="150" y2="204" strokeDasharray="7 7" />
        </svg>
        <span className="inline-flex items-center gap-2 rounded-full bg-gold/15 px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-gold-soft">Etapa {a.etapa} · em construção</span>
        <div className="mt-5 flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-espresso text-gold"><Icon className="h-6 w-6" /></span>
          <h1 className="font-display text-[28px] leading-none sm:text-[34px]">{a.title}</h1>
        </div>
        <p className="mt-4 max-w-prose text-[15.5px] text-muted-foreground">{a.lead}</p>
        <ul className="mt-6 grid gap-2.5 sm:grid-cols-2">
          {a.items.map((t, i) => (
            <li key={t} className="flex items-start gap-3 rounded-2xl bg-tint/[0.035] p-3.5 text-[14.5px] ring-1 ring-inset ring-border">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-ink" style={{ background: ["hsl(var(--gold))", "hsl(var(--court-orange))", "hsl(var(--court-blue))", "hsl(var(--gold))"][i % 4] }}>{i + 1}</span>
              {t}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
