/**
 * Etapa de cada reserva — a mesma cor no painel e no Google Agenda.
 * A etapa vem pronta do banco (reservation_overview.stage); aqui só há os nomes,
 * as cores e qual é o próximo passo de cada uma.
 */
import type { ReservationRow } from "@/lib/types";

export type Stage =
  | "pre_reserva" | "sem_contrato" | "aguardando_assinatura" | "assinado"
  | "sinal_pago" | "quitado" | "nao_informado" | "cancelada";
export type StageKey = Stage | "conflito";

export interface StageMeta {
  label: string;
  short: string;
  /** O que falta fazer (aparece no card do dia). */
  next: string;
  /** Nome da cor no Google Agenda. */
  google: string;
}

export const STAGE: Record<StageKey, StageMeta> = {
  pre_reserva: { label: "Pré-reserva", short: "Pré-reserva", next: "Aguardando o sinal para segurar a data", google: "Banana" },
  sem_contrato: { label: "Falta contrato", short: "Sem contrato", next: "Gerar o contrato e enviar para a cliente", google: "Flamingo" },
  aguardando_assinatura: { label: "Aguardando assinatura", short: "Assinatura", next: "Contrato enviado — falta a cliente assinar", google: "Tangerina" },
  assinado: { label: "Assinado · falta o sinal", short: "Assinado", next: "Contrato assinado — registrar o sinal", google: "Pavão" },
  sinal_pago: { label: "Sinal pago", short: "Sinal pago", next: "Sinal recebido — falta o restante", google: "Uva" },
  quitado: { label: "Quitado", short: "Quitado", next: "Tudo pago — é só fazer a festa", google: "Manjericão" },
  nao_informado: { label: "Pagamento não informado", short: "Não informado", next: "Reserva antiga — confira o pagamento", google: "Grafite" },
  cancelada: { label: "Cancelada", short: "Cancelada", next: "Reserva cancelada", google: "—" },
  conflito: { label: "Conflito de data", short: "Conflito", next: "Há outra reserva no mesmo dia — confirme qual vale", google: "Tomate" },
};

/** Ordem da legenda (do começo ao fim da jornada). */
export const STAGE_FLOW: Stage[] = ["pre_reserva", "sem_contrato", "aguardando_assinatura", "assinado", "sinal_pago", "quitado", "nao_informado"];

/** Etapa calculada no banco; se faltar (dado antigo em cache), deduz do que tiver. */
export function baseStage(r: Pick<ReservationRow, "status" | "payment_status"> & { stage?: string | null; contract_status?: string | null }): Stage {
  if (r.stage) return r.stage as Stage;
  if (r.status === "cancelada") return "cancelada";
  if (r.status === "pre_reserva") return "pre_reserva";
  if (r.payment_status === "pago") return "quitado";
  if (r.payment_status === "sinal_pago") return "sinal_pago";
  if (r.contract_status === "assinado") return "assinado";
  if (r.contract_status === "aguardando_assinatura") return "aguardando_assinatura";
  if (r.payment_status === "nao_informado") return "nao_informado";
  return "sem_contrato";
}

/** Para colorir: conflito tem prioridade sobre a etapa. */
export function stageOf(r: Parameters<typeof baseStage>[0] & { conflicts?: number }): StageKey {
  return (r.conflicts ?? 0) > 0 ? "conflito" : baseStage(r);
}

/** Classe CSS que define --st / --st-ink (ver index.css). */
export const stageClass = (k: StageKey) => `stage-${k}`;
