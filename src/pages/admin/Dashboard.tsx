import { CalendarHeart, CalendarRange, CircleDollarSign, FileSignature, Sparkles } from "lucide-react";
import { motion, type Variants } from "framer-motion";
import { StatCard } from "@/components/StatCard";
import { EmptyState } from "@/components/EmptyState";
import { useAuth, firstName } from "@/hooks/useAuth";
import { greeting, longToday } from "@/lib/dates";

const item: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.05 * i, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const } }),
};

export default function Dashboard() {
  const { profile } = useAuth();
  const name = firstName(profile);

  return (
    <>
      <motion.header initial="hidden" animate="show" custom={0} variants={item} className="mb-7">
        <p className="text-[15px] text-muted-foreground">{longToday()}</p>
        <h1 className="mt-1 font-display text-[36px] leading-tight tracking-wide lg:text-[44px]">
          {greeting()}{name ? `, ${name}` : ""}.
        </h1>
      </motion.header>

      <div className="grid gap-3 lg:grid-cols-3">
        <motion.div initial="hidden" animate="show" custom={2} variants={item} className="glass rounded-[26px] p-5 lg:col-span-2 lg:p-6">
          <div className="flex items-center justify-between">
            <span className="label">Próximo evento</span>
            <CalendarHeart className="h-4 w-4 text-gold/80" strokeWidth={1.6} />
          </div>
          <p className="mt-6 font-display text-[26px] leading-tight tracking-wide text-foreground/90">Nenhuma reserva carregada ainda</p>
          <p className="mt-2 max-w-md text-[15px] text-muted-foreground">
            As 215 reservas do PDF entram na próxima etapa. Aí este cartão mostra quem vem, a data, o horário e quanto falta receber.
          </p>
        </motion.div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
          <motion.div initial="hidden" animate="show" custom={3} variants={item}>
            <StatCard glass label="Reservas no mês" value="—" icon={CalendarRange} />
          </motion.div>
          <motion.div initial="hidden" animate="show" custom={4} variants={item}>
            <StatCard glass label="A receber" value="—" icon={CircleDollarSign} />
          </motion.div>
        </div>
      </div>

      <motion.div initial="hidden" animate="show" custom={5} variants={item} className="mt-6">
        <EmptyState
          icon={Sparkles}
          title="Painel pronto para receber os dados"
          text="Login, perfis e as 8 abas já funcionam. Na etapa 2 entram o banco completo e a importação das reservas."
        />
      </motion.div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Contratos a assinar" value="—" icon={FileSignature} />
        <StatCard label="Sinais a conferir" value="—" icon={CircleDollarSign} />
        <StatCard label="Datas livres no mês" value="—" icon={CalendarRange} className="hidden lg:block" />
        <StatCard label="Eventos no ano" value="—" icon={CalendarHeart} className="hidden lg:block" />
      </div>
    </>
  );
}
