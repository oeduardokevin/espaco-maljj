/**
 * Dados fixos do Espaço Maljj (tirados do contrato 2027 e das artes oficiais).
 * Valores e regras que mudam (preços, feriados, prazos) ficam no banco, em
 * Configurações — aqui só o que identifica o negócio.
 */
export const VENUE = {
  name: "Espaço Maljj",
  legalName: "Espaço MALJJ LTDA",
  cnpj: "46.941.905/0001-67",
  address: "Rua Pão de Açúcar, 70, Botafogo",
  district: "Justinópolis",
  city: "Ribeirão das Neves",
  state: "MG",
  cep: "33902-320",
  whatsapp: "5531998135312",
  whatsappLabel: "(31) 99813-5312",
  instagram: "espaco_maljj",
} as const;

export const whatsappLink = (text?: string) =>
  `https://wa.me/${VENUE.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
