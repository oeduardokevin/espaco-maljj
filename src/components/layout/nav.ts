import {
  LayoutDashboard, Sun, Users, FileSignature, CalendarDays, Wallet, FileBarChart, Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  end?: boolean;
}

/** As 8 abas do painel — nada além disso (seção 5 do projeto). */
export const NAV: NavItem[] = [
  { to: "/admin", label: "Dashboard", short: "Início", icon: LayoutDashboard, end: true },
  { to: "/admin/hoje", label: "Hoje", icon: Sun },
  { to: "/admin/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/admin/contratos", label: "Contratos", icon: FileSignature },
  { to: "/admin/clientes", label: "Clientes", icon: Users },
  { to: "/admin/financeiro", label: "Financeiro", icon: Wallet },
  { to: "/admin/relatorios", label: "Relatórios", icon: FileBarChart },
  { to: "/admin/configuracoes", label: "Configurações", icon: Settings },
];

/** Barra inferior do celular: 4 atalhos + "Mais". */
export const MOBILE_PRIMARY = ["/admin", "/admin/hoje", "/admin/agenda", "/admin/contratos"];

export function isActive(pathname: string, item: NavItem): boolean {
  return item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(item.to + "/");
}
