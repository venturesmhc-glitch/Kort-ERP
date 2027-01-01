export interface ClientStats {
  from: string;
  to: string;
  totalAltas: number;
  altasPorDia: { date: string; count: number }[];
  nuevosVsRecurrentes: { nuevos: number; recurrentes: number };
}

export interface BarberStat {
  barberoId: string;
  barberoNombre: string;
  cortesRealizados: number;
  ventasGeneradas: number;
  horasTrabajadas: number;
}

export interface CutStats {
  from: string;
  to: string;
  totalCortes: number;
  porTipo: { tipoCorteId: string; tipoCorteNombre: string; cantidad: number }[];
  evolucion: { date: string; cantidad: number }[];
}

/** Lo cobrado (cortes + productos), igual que en Caja. */
export interface RevenueStats {
  from: string;
  to: string;
  total: number;
  totalCortes: number;
  totalProductos: number;
  operaciones: number;
  ticketPromedio: number;
  serieDiaria: { date: string; total: number }[];
}

export interface SaleStats {
  from: string;
  to: string;
  porArticulo: { articleId: string; articleNombre: string; cantidad: number; total: number }[];
  porCategoria: { categoriaId: string; categoriaNombre: string; total: number }[];
}
