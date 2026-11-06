/** Dados que o link do contrato recebe do banco (RPC public_get_contract). */
export interface PublicContract {
  number: number;
  status: "aguardando_assinatura" | "assinado" | "cancelado";
  body: string;
  signed_at: string | null;
  signer_name: string | null;
  signature_png: string | null;
  signer_ip: string | null;
  client_name: string;
  client_cpf: string;
  client_phone: string | null;
  client_email: string | null;
  capacity: number | null;
  reservation: {
    event_date: string; event_date_end: string | null; kind: string; time_slot: string | null;
    addon_gas: boolean; addon_fliperama: boolean; base_value: number | null; addons_value: number | null;
    total_value: number | null; deposit_percent: number; deposit_value: number | null; remaining_due_date: string | null;
    deposit_method: "pix" | "dinheiro" | null;
    status: string; payment_status: string; hold_until: string | null; paid_total: number; receipts_pending: number;
  };
  payments: { amount: number; paid_at: string; kind: string; method: string }[];
  receipts: { status: "pendente" | "recusado"; created_at: string; amount: number | null }[];
  pix: { key: string; holder: string; bank: string; type?: string | null };
  google?: { place_id: string; rating: number | null; count: number | null } | null;
}
