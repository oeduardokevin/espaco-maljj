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
  paid_total: number;
  remaining: number | null;
  conflicts: number;
  created_at: string;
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
  created_at: string;
}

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
  capacity: number;
  time_slots: string[];
  backup_email: string | null;
}
