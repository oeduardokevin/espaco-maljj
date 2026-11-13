import {
  Building2, CalendarDays, FileBarChart, FileSignature, LayoutDashboard, LineChart, Settings, Users, Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  end?: boolean;
  hint?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Menu do painel separado por categoria. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Gestão",
    items: [
      { to: "/admin", label: "Início", icon: LayoutDashboard, end: true, hint: "Resumo do dia" },
      { to: "/admin/agenda", label: "Agenda", icon: CalendarDays, hint: "Datas, bloqueios e feriados" },
      { to: "/admin/contratos", label: "Contratos", icon: FileSignature, hint: "Reservas e assinaturas" },
      { to: "/admin/clientes", label: "Clientes", icon: Users, hint: "Cadastro e histórico" },
    ],
  },
  {
    label: "Financeiro",
    items: [
      { to: "/admin/financeiro", label: "Financeiro", icon: Wallet, hint: "Entradas, despesas e a receber" },
      { to: "/admin/relatorios", label: "Relatórios", icon: FileBarChart, hint: "PDF e planilha" },
      { to: "/admin/grupo", label: "Grupo Maljj", short: "Grupo", icon: Building2, hint: "Espaço + Arena e extrato do contador" },
    ],
  },
  {
    label: "Crescimento",
    items: [{ to: "/admin/metricas", label: "Métricas do site", short: "Métricas", icon: LineChart, hint: "Visitas e funil da reserva" }],
  },
];

export const SETTINGS_ITEM: NavItem = { to: "/admin/configuracoes", label: "Configurações", icon: Settings, hint: "Valores, contrato, integrações" };

/** Lista simples (todas as áreas, na ordem do menu). */
export const NAV: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];

/** Barra inferior do celular: 4 atalhos + "Mais". */
export const MOBILE_PRIMARY = ["/admin", "/admin/agenda", "/admin/contratos", "/admin/clientes"];

export function isActive(pathname: string, item: NavItem): boolean {
  return item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(item.to + "/");
}
