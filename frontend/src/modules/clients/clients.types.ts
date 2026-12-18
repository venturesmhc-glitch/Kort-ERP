export interface Client {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  loyaltyPoints: number;
  createdAt: string;
  updatedAt: string;
  // Solo los trae el listado de Clientes (ultimo corte y cantidad de visitas).
  lastVisitAt?: string | null;
  visitsCount?: number;
}

export interface ClientInput {
  firstName: string;
  lastName: string;
  phone: string;
}
