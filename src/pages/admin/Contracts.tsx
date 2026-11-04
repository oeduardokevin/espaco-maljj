import { FileSignature } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";

export default function Contracts() {
  return (
    <>
      <PageHeader title="Contratos" subtitle="Gerados do modelo 2027, com assinatura por rubrica" />
      <EmptyState
        icon={FileSignature}
        title="Nenhum contrato ainda"
        text="Cada reserva gera o contrato preenchido com os dados do cliente, data, horário, adicionais e sinal. O cliente assina pelo link."
      />
    </>
  );
}
