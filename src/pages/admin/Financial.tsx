import { ArrowDownLeft, ArrowUpRight, Scale, Wallet } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatCard } from "@/components/StatCard";
import { EmptyState } from "@/components/EmptyState";

export default function Financial() {
  return (
    <>
      <PageHeader title="Financeiro" subtitle="Entradas, saídas, saldo e a receber" />
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard glass label="Entradas" value="—" icon={ArrowDownLeft} />
        <StatCard glass label="Saídas" value="—" icon={ArrowUpRight} />
        <StatCard label="Saldo" value="—" icon={Scale} />
        <StatCard label="A receber" value="—" icon={Wallet} />
      </div>
      <EmptyState
        icon={Wallet}
        title="Sem lançamentos"
        text="Sinais e pagamentos entram sozinhos ao confirmar um comprovante. Despesas por categoria (inclusive funcionários) chegam na etapa 7."
      />
    </>
  );
}
