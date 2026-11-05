/**
 * Conteúdo do Espaço Maljj mostrado no site: estrutura (Anexo I do contrato)
 * e as regras principais resumidas das cláusulas do "Contrato 2027".
 * Se o modelo do contrato mudar em Configurações, atualize aqui também.
 */
import {
  Ban, Clock, Droplets, Flame, Gamepad2, HandCoins, Home, Package, ShieldAlert,
  Sparkles, Sun, Users, UtensilsCrossed, Wifi, type LucideIcon,
} from "lucide-react";
import { VENUE } from "./venue";

export const AREA_TOTAL = "360 m²";
export const AREA_HALL = "170 m²";
export const HOURS = 12;

export const HIGHLIGHTS: { icon: LucideIcon; label: string }[] = [
  { icon: Droplets, label: "Piscina aquecida" },
  { icon: Gamepad2, label: "Playground de 3 andares" },
  { icon: Home, label: `Salão de ${AREA_HALL}` },
  { icon: Sun, label: "Telhado retrátil" },
  { icon: UtensilsCrossed, label: "Churrasqueira e fogão" },
  { icon: Wifi, label: "Wi-Fi, som e TV" },
];

export const INCLUDED: string[] = [
  "Piscina aquecida",
  "Playground de 3 andares (brinquedão Kidplay)",
  "25 jogos de mesas",
  "Fraldário",
  "Ventilador",
  "Som",
  "TV com YouTube Premium",
  "Bebedouro (água gelada)",
  "Cervejeira de 537 L",
  "Freezer",
  "Fogão industrial de 4 bocas (gás à parte)",
  "Churrasqueira com 2 grelhas",
  "Wi-Fi",
  "Pergolado de madeira",
  `Salão de ${AREA_HALL}`,
  "Telhado retrátil",
  "Banheiros feminino, masculino e acessível",
  "Alvará de funcionamento",
  "AVCB do Corpo de Bombeiros (sinalização e extintores)",
];

export interface VenueRule { icon: LucideIcon; title: string; text: string }

export function venueRules(o: { capacity: number; slot: string; depositPercent: number; dueDate: string | null }): VenueRule[] {
  return [
    {
      icon: Users,
      title: `Até ${o.capacity} convidados`,
      text: `A capacidade máxima do espaço é de ${o.capacity} pessoas. Passar do limite gera multa de 10% do valor total da locação.`,
    },
    {
      icon: Clock,
      title: `${HOURS} horas de evento`,
      text: `Seu horário é ${o.slot}. Fornecedores retiram os materiais dentro do horário, com tolerância de 15 minutos. Não é permitido ficar após o horário final.`,
    },
    {
      icon: Sparkles,
      title: "Entregue limpo, devolvido limpo",
      text: "O espaço é entregue limpo e deve ser devolvido nas mesmas condições.",
    },
    {
      icon: ShieldAlert,
      title: "Cuidado com o espaço",
      text: "Você responde por qualquer dano às instalações, móveis e itens causado por você, seus convidados ou fornecedores.",
    },
    {
      icon: Ban,
      title: "Cancelamento",
      text: `Em caso de cancelamento, a entrada de ${o.depositPercent}% não é devolvida, porque a data fica bloqueada para você. Troca de data só com acordo prévio.`,
    },
    {
      icon: HandCoins,
      title: "Pagamento do restante",
      text: o.dueDate
        ? `O restante deve ser pago até ${o.dueDate}. Sem o pagamento no prazo, a reserva é cancelada e a entrada não é devolvida.`
        : "O restante deve ser pago até a data combinada com o espaço. Sem o pagamento no prazo, a reserva é cancelada e a entrada não é devolvida.",
    },
    {
      icon: Package,
      title: "Objetos pessoais",
      text: "O espaço não se responsabiliza por objetos pessoais, bens ou equipamentos de clientes, convidados ou fornecedores.",
    },
  ];
}

export const IMPORTANT_INFO = [
  "O gás do fogão industrial só é liberado com a taxa de gás contratada.",
  "Quedas de energia causadas pela CEMIG não são de responsabilidade do espaço.",
  "O contrato completo fica disponível em PDF depois da assinatura.",
];

export const ADDON_INFO = {
  gas: { icon: Flame, title: "Taxa de gás", text: "Libera o fogão industrial de 4 bocas." },
  fliperama: { icon: Gamepad2, title: "Fliperama", text: "Diversão extra para a criançada e os adultos." },
} as const;

export const TRUST = [
  { icon: Home, value: AREA_TOTAL, label: "de espaço" },
  { icon: Users, value: "100", label: "convidados" },
  { icon: Clock, value: `${HOURS}h`, label: "de evento" },
];

export const FULL_ADDRESS = `${VENUE.address}, ${VENUE.district} – ${VENUE.city}/${VENUE.state}`;
export const MAP_QUERY = `${VENUE.address}, ${VENUE.district}, ${VENUE.city} - ${VENUE.state}, ${VENUE.cep}`;
export const mapsEmbedUrl = () => `https://maps.google.com/maps?q=${encodeURIComponent(MAP_QUERY)}&z=16&output=embed`;
export const googleMapsUrl = () => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(MAP_QUERY)}`;
export const wazeUrl = () => `https://waze.com/ul?q=${encodeURIComponent(MAP_QUERY)}&navigate=yes`;
