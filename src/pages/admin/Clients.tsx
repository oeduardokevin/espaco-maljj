import { Search, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";

export default function Clients() {
  return (
    <>
      <PageHeader title="Clientes" subtitle="Cadastro, histórico de reservas e pagamentos" />
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
        <input className="field pl-11" placeholder="Buscar por nome, CPF ou telefone" disabled />
      </div>
      <EmptyState
        icon={Users}
        title="Nenhum cliente ainda"
        text="Os clientes do PDF de reservas são importados na etapa 2, com CPF, telefone, e-mail e endereço."
      />
    </>
  );
}
