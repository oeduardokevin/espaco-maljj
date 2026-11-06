import { useState } from "react";
import { motion } from "framer-motion";
import { CalendarRange, ChevronLeft, ChevronRight, FileBarChart, FileDown, FileSpreadsheet, Landmark, Loader2, PieChart } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES = ["bg-info/12 text-info", "bg-gold/15 text-gold-soft", "bg-success/12 text-success"];
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { shiftMonth, thisMonth } from "@/lib/finance";
import { monthLabel } from "@/lib/format";
import { accountantPdf, accountantXlsx, financePdf, futurePdf, futureXlsx } from "@/lib/reportsPdf";

type Job = "contador-pdf" | "contador-csv" | "futuras-pdf" | "futuras-csv" | "financeiro-pdf";

function MonthPicker({ ym, onChange }: { ym: string; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-border bg-surface p-1">
      <button onClick={() => onChange(shiftMonth(ym, -1))} className="grid h-8 w-8 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Mês anterior"><ChevronLeft className="h-4 w-4" /></button>
      <span className="min-w-[132px] text-center text-[14px] font-semibold ">{monthLabel(ym)}</span>
      <button onClick={() => onChange(shiftMonth(ym, 1))} className="grid h-8 w-8 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Próximo mês"><ChevronRight className="h-4 w-4" /></button>
    </div>
  );
}

export default function Reports() {
  const [ymA, setYmA] = useState(shiftMonth(thisMonth(), -1));
  const [ymF, setYmF] = useState(thisMonth());
  const [busy, setBusy] = useState<Job | null>(null);

  async function run(job: Job, fn: () => Promise<void>) {
    setBusy(job);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar o relatório."); } finally { setBusy(null); }
  }
  const spin = (j: Job) => busy === j ? <Loader2 className="animate-spin" /> : null;

  const cards = [
    {
      icon: Landmark,
      title: "Relatório para o contador",
      text: "Fechamento do mês para o Simples Nacional: todas as festas do mês com nome, CPF, endereço e contato (para a nota fiscal), o que entrou no mês (Pix e dinheiro), outras entradas e despesas — com a receita pelos regimes de caixa e de competência.",
      extra: <MonthPicker ym={ymA} onChange={setYmA} />,
      actions: (
        <>
          <Button onClick={() => run("contador-pdf", () => accountantPdf(ymA))} disabled={!!busy}>{spin("contador-pdf") ?? <FileDown />} PDF</Button>
          <Button variant="outline" onClick={() => run("contador-csv", () => accountantXlsx(ymA))} disabled={!!busy}>{spin("contador-csv") ?? <FileSpreadsheet />} Excel</Button>
        </>
      ),
    },
    {
      icon: CalendarRange,
      title: "Locações futuras",
      text: "Todas as datas preenchidas a partir de hoje, com nome, data e telefone, todos os sinais e pagamentos de cada uma e quanto falta.",
      extra: null,
      actions: (
        <>
          <Button onClick={() => run("futuras-pdf", futurePdf)} disabled={!!busy}>{spin("futuras-pdf") ?? <FileDown />} PDF</Button>
          <Button variant="outline" onClick={() => run("futuras-csv", futureXlsx)} disabled={!!busy}>{spin("futuras-csv") ?? <FileSpreadsheet />} Excel</Button>
        </>
      ),
    },
    {
      icon: PieChart,
      title: "Financeiro do mês",
      text: "Entradas, despesas pagas, saldo, despesas por categoria e contas a pagar do mês.",
      extra: <MonthPicker ym={ymF} onChange={setYmF} />,
      actions: <Button onClick={() => run("financeiro-pdf", () => financePdf(ymF))} disabled={!!busy}>{spin("financeiro-pdf") ?? <FileDown />} PDF</Button>,
    },
  ];

  return (
    <>
      <PageHeader title="Relatórios" icon={FileBarChart} tone="espresso" subtitle="PDF com a marca e planilha para o Excel — para o contador e para acompanhar o mês" />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((r, i) => (
          <motion.div key={r.title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 28, delay: i * 0.05 }}
            className="card flex flex-col p-5 transition-shadow hover:shadow-lift">
            <div className={cn("mb-5 grid h-12 w-12 place-items-center rounded-2xl", TONES[i % TONES.length])}>
              <r.icon className="h-5 w-5" strokeWidth={1.6} />
            </div>
            <p className="text-lg font-bold tracking-tight">{r.title}</p>
            <p className="mt-2 flex-1 text-[14.5px] leading-relaxed text-muted-foreground">{r.text}</p>
            {r.extra && <div className="mt-4">{r.extra}</div>}
            <div className="mt-4 flex flex-wrap gap-2">{r.actions}</div>
          </motion.div>
        ))}
      </div>
    </>
  );
}
