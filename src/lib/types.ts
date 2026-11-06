export type PaymentStatus = "nao_informado" | "pendente" | "sinal_pago" | "pago";
export type ReservationStatus = "pre_reserva" | "reservada" | "cancelada";
export type ReservationKind = "diaria" | "natal" | "ano_novo";

export interface ReservationRow {
  id: string;
  client_id: string;
  client_name: string;
  client_phone: string | null;
  client_email: string | null;
  client_cpf: string | null;
  event_date: string;
  event_date_end: string | null;
  kind: ReservationKind;
  time_slot: string | null;
  addon_gas: boolean;
  addon_fliperama: boolean;
  base_value: number | null;
  addons_value: number;
  total_value: number | null;
  deposit_percent: number;
  status: ReservationStatus;
  payment_status: PaymentStatus;
  source: "importacao" | "site" | "painel";
  notes: string | null;
  remaining_due_date: string | null;
  hold_until: string | null;
  paid_total: number;
  remaining: number | null;
  conflicts: number;
  created_at: string;
  /** Contrato ativo mais recente (null = ainda não gerado). */
  contract_status?: "aguardando_assinatura" | "assinado" | null;
  /** Etapa calculada no banco — define a cor na agenda e no Google. */
  stage?: string | null;
}

export interface Block {
  id: string;
  date: string;
  reason: string;
  source: "importacao" | "painel";
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  scope: "nacional" | "estadual" | "municipal" | "facultativo";
  active: boolean;
  auto: boolean;
}

export interface Client {
  id: string;
  name: string;
  cpf: string | null;
  phone: string | null;
  email: string | null;
  cep: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  address_raw: string | null;
  notes: string | null;
  source: string;
  lead_source: LeadSource | null;
  created_at: string;
}

export type LeadSource = "instagram" | "whatsapp" | "indicacao" | "google" | "facebook" | "cliente_antigo" | "passou_na_frente" | "outro";

export interface Settings {
  price_weekday: number;
  price_weekend: number;
  addon_gas: number;
  addon_fliperama: number;
  package_natal: number | null;
  package_ano_novo: number | null;
  deposit_percent: number;
  remaining_due_days: number | null;
  pix_key: string;
  pix_key_type: string;
  pix_holder: string;
  pix_bank: string;
  receipt_auto_confirm: boolean;
  capacity: number;
  time_slots: string[];
  backup_email: string | null;
  google_place_id: string | null;
  google_rating: number | null;
  google_reviews: number | null;
  google_reviews_at: string | null;
}

export type ContractStatus = "aguardando_assinatura" | "assinado" | "cancelado";

export interface Contract {
  id: string;
  number: number;
  reservation_id: string;
  token: string;
  body: string;
  status: ContractStatus;
  signed_at: string | null;
  signer_name: string | null;
  signer_cpf: string | null;
  signature_png: string | null;
  signer_ip: string | null;
  signer_user_agent: string | null;
  viewed_at: string | null;
  created_at: string;
}

export type ReceiptAiStatus = "lendo" | "confere" | "divergente" | "ilegivel" | "erro";
export interface ReceiptAiData {
  valor: number | null; data: string | null; hora: string | null; status_transacao: string; tipo: string;
  pagador_nome: string | null; pagador_documento: string | null; pagador_banco: string | null;
  recebedor_nome: string | null; recebedor_documento: string | null; recebedor_chave: string | null; recebedor_banco: string | null;
  id_transacao: string | null;
}

export interface Receipt {
  id: string;
  reservation_id: string;
  contract_id: string | null;
  path: string;
  mime: string | null;
  size: number | null;
  source: "cliente" | "painel";
  status: "pendente" | "aprovado" | "recusado";
  ai_data: ReceiptAiData | null;
  ai_status: ReceiptAiStatus | null;
  ai_amount: number | null;
  ai_paid_at: string | null;
  ai_e2e: string | null;
  ai_notes: string[] | null;
  ai_checked_at: string | null;
  note: string | null;
  payment_id: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  reservation_id: string;
  amount: number;
  paid_at: string;
  kind: "sinal" | "restante" | "parcial" | "outro";
  method: "pix" | "dinheiro" | "cartao" | "transferencia" | "outro";
  receipt_path: string | null;
  notes: string | null;
  created_at: string;
}

export interface ContractTemplate {
  id: string;
  name: string;
  body: string;
  active: boolean;
  updated_at: string;
}

/* ── Financeiro ───────────────────────────────────────────────────────── */
export type FinanceMethod = "pix" | "dinheiro" | "cartao" | "boleto" | "transferencia" | "outro";

export interface ExpenseCategory {
  id: string;
  name: string;
  sort: number;
}

export interface Expense {
  id: string;
  category_id: string;
  description: string;
  amount: number;
  date: string;
  paid: boolean;
  method: FinanceMethod | null;
  attachment_path: string | null;
  source: "manual" | "ia";
  notes: string | null;
  created_at: string;
}

export interface Income {
  id: string;
  description: string;
  amount: number;
  date: string;
  method: FinanceMethod | null;
  attachment_path: string | null;
  source: "manual" | "ia";
  notes: string | null;
  created_at: string;
}

/** Pagamento de reserva com o nome do cliente (para o financeiro e relatórios). */
export interface PaymentWithClient extends Payment {
  reservation: { id: string; event_date: string; client: { name: string } | null } | null;
}
