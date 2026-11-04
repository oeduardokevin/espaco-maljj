import { FileBarChart, FileText } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";

const REPORTS = [
  { title: "Relatório para o contador", text: "Do dia 1 ao último dia do mês: cliente, CPF, endereço, contato, data da locação e valor pago no dia, com total." },
  { title: "Locações futuras", text: "Todas as datas preenchidas a partir de hoje, com sinais, pagamentos e quanto falta de cada uma." },
];

export default function Reports() {
  return (
    <>
      <PageHeader title="Relatórios" subtitle="PDF com a marca, prontos para enviar" />
      <div className="grid gap-3 md:grid-cols-2">
        {REPORTS.map((r) => (
          <div key={r.title} className="surface rounded-[24px] p-5">
            <div className="glass mb-5 grid h-11 w-11 place-items-center rounded-xl text-gold-soft">
              <FileText className="h-5 w-5" strokeWidth={1.6} />
            </div>
            <p className="font-display text-2xl tracking-wide">{r.title}</p>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{r.text}</p>
            <p className="mt-5 inline-flex items-center gap-2 text-xs uppercase tracking-label text-gold/70">
              <FileBarChart className="h-3.5 w-3.5" /> Disponível na etapa 7
            </p>
          </div>
        ))}
      </div>
    </>
  );
}
