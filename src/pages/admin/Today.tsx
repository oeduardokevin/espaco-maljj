import { Sun } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { longToday } from "@/lib/dates";

export default function Today() {
  return (
    <>
      <PageHeader title="Hoje" subtitle={longToday()} />
      <EmptyState
        icon={Sun}
        title="Nada marcado para hoje"
        text="Aqui aparecem o evento do dia (cliente, horário, adicionais, saldo a receber) e o de amanhã, com atalho para o WhatsApp do cliente."
      />
    </>
  );
}
