import type { ComponentType, SVGProps } from 'react';
import type { Role } from '../modules/auth/auth.types';
import {
  IconHome,
  IconCalendar,
  IconClients,
  IconServices,
  IconStock,
  IconSales,
  IconTreasury,
  IconStats,
  IconSuppliers,
  IconPurchaseOrders,
  IconReports,
  IconUsers,
  IconClock,
  IconBusiness,
  IconDiscount,
  IconPlan,
  IconSettings,
  IconWaitlist,
} from '../components/icons/NavIcons';

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>;

export type NavGroupId = 'fijo' | 'inventario' | 'dinero' | 'equipo' | 'ajustes';

export interface NavItem {
  to: string;
  label: string;
  roles: Role[];
  icon: IconComponent;
  group: NavGroupId;
  end?: boolean;
  badgeKey?: 'stockBajo';
  // Funcion del Plan Integral: con plan Basico se muestra con un candado discreto
  // (la pantalla explica el plan; no queda una pantalla rota).
  integralOnly?: boolean;
  // Roles para los que el item se promueve a las entradas fijas del riel / de
  // la barra inferior (en lugar de quedar dentro de "Mas").
  fixedFor?: Role[];
}

const TODOS: Role[] = ['DEV', 'ENCARGADO', 'BARBERO'];
const GESTION: Role[] = ['DEV', 'ENCARGADO'];

// Fuente unica de la navegacion: el riel (escritorio), la barra inferior
// (celular) y el panel "Mas" salen de esta lista, filtrada por rol.
export const NAV_ITEMS: NavItem[] = [
  { to: '/admin', label: 'Inicio', roles: TODOS, icon: IconHome, group: 'fijo', end: true },
  { to: '/admin/turnos', label: 'Agenda', roles: TODOS, icon: IconCalendar, group: 'fijo' },
  { to: '/admin/clientes', label: 'Clientes', roles: TODOS, icon: IconClients, group: 'fijo' },
  { to: '/admin/lista-espera', label: 'Lista de espera', roles: GESTION, icon: IconWaitlist, group: 'equipo' },
  // "Caja": Tesoreria para quien gestiona; el Barbero (sin acceso a Tesoreria)
  // tiene en ese lugar su registro de Cortes.
  { to: '/admin/tesoreria', label: 'Caja', roles: GESTION, icon: IconTreasury, group: 'fijo' },
  { to: '/admin/cortes', label: 'Cortes', roles: TODOS, icon: IconServices, group: 'dinero', fixedFor: ['BARBERO'] },

  {
    to: '/admin/articulos',
    label: 'Artículos y stock',
    roles: GESTION,
    icon: IconStock,
    group: 'inventario',
    badgeKey: 'stockBajo',
  },
  // Plan Integral: visible a los 3 roles (el gating es por plan, no por rol, ver PlanGate).
  { to: '/admin/proveedores', label: 'Proveedores', roles: TODOS, icon: IconSuppliers, group: 'inventario', integralOnly: true },
  { to: '/admin/ordenes-compra', label: 'Órdenes de compra', roles: TODOS, icon: IconPurchaseOrders, group: 'inventario', integralOnly: true },

  { to: '/admin/ventas', label: 'Ventas', roles: GESTION, icon: IconSales, group: 'dinero' },
  { to: '/admin/descuentos', label: 'Descuentos', roles: GESTION, icon: IconDiscount, group: 'dinero' },
  { to: '/admin/liquidacion', label: 'Liquidación', roles: TODOS, icon: IconTreasury, group: 'dinero' },
  { to: '/admin/reportes', label: 'Reportes', roles: TODOS, icon: IconReports, group: 'dinero', integralOnly: true },
  { to: '/admin/estadisticas', label: 'Estadísticas', roles: GESTION, icon: IconStats, group: 'dinero' },

  { to: '/admin/usuarios', label: 'Usuarios', roles: GESTION, icon: IconUsers, group: 'equipo' },
  { to: '/admin/equipo/horarios', label: 'Horarios', roles: TODOS, icon: IconClock, group: 'equipo' },

  { to: '/admin/fidelizacion', label: 'Fidelización y retención', roles: GESTION, icon: IconSettings, group: 'ajustes' },
  { to: '/admin/negocio', label: 'Datos del negocio', roles: GESTION, icon: IconBusiness, group: 'ajustes' },
  { to: '/admin/plan', label: 'Plan', roles: ['DEV'], icon: IconPlan, group: 'ajustes' },
];

export const MORE_GROUPS: { id: Exclude<NavGroupId, 'fijo'>; title: string }[] = [
  { id: 'inventario', title: 'Inventario' },
  { id: 'dinero', title: 'Dinero' },
  { id: 'equipo', title: 'Equipo' },
  { id: 'ajustes', title: 'Ajustes' },
];

export function isFixedFor(item: NavItem, role: Role): boolean {
  return item.group === 'fijo' || !!item.fixedFor?.includes(role);
}

/** Entradas fijas (riel / barra inferior) para un rol, en orden de NAV_ITEMS. */
export function fixedItemsFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role) && isFixedFor(item, role));
}

/** Items de "Mas" agrupados, ya filtrados por rol (sin grupos vacios). */
export function moreGroupsFor(role: Role): { id: string; title: string; items: NavItem[] }[] {
  return MORE_GROUPS.map((group) => ({
    ...group,
    items: NAV_ITEMS.filter((item) => item.group === group.id && item.roles.includes(role) && !isFixedFor(item, role)),
  })).filter((group) => group.items.length > 0);
}

export function pageTitleFor(pathname: string): string {
  const match = [...NAV_ITEMS]
    .sort((a, b) => b.to.length - a.to.length)
    .find((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to)));
  return match?.label ?? 'Panel';
}
