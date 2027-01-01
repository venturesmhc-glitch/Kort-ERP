import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../lib/prisma.js';
import { CLIENT_LIMIT_REACHED, CLIENT_REQUIRED, clientLimitReason, lockClientLimit } from './discounts.clientLimit.js';

const cuts = vi.fn();
const sales = vi.fn();
const appointments = vi.fn();
const lock = vi.fn();
const db = {
  cut: { findMany: cuts },
  sale: { findMany: sales },
  appointment: { findMany: appointments },
  $executeRaw: lock,
} as unknown as Db;

const unoPorCliente = { id: 'cupon', maxUsesPerUser: 1 };
const dosPorCliente = { id: 'cupon', maxUsesPerUser: 2 };
const sinLimite = { id: 'cupon', maxUsesPerUser: null };

describe('limite de usos por cliente', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cuts.mockResolvedValue([]);
    sales.mockResolvedValue([]);
    appointments.mockResolvedValue([]);
  });

  it('sin limite no pide cliente ni consulta ni bloquea nada', async () => {
    expect(await lockClientLimit(db, sinLimite, null)).toBeNull();
    expect(cuts).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
  });

  it('con limite, exige saber quien es el cliente', async () => {
    expect(await clientLimitReason(db, unoPorCliente, null)).toBe(CLIENT_REQUIRED);
  });

  it('la primera vez pasa y la segunda no', async () => {
    expect(await clientLimitReason(db, unoPorCliente, 'ana')).toBeNull();
    cuts.mockResolvedValue([{ id: 'corte', appointmentId: null }]);
    expect(await clientLimitReason(db, unoPorCliente, 'ana')).toBe(CLIENT_LIMIT_REACHED);
  });

  it('suma cortes, ventas y turnos reservados', async () => {
    cuts.mockResolvedValue([{ id: 'corte', appointmentId: null }]);
    appointments.mockResolvedValue([{ id: 'turno' }]);
    expect(await clientLimitReason(db, dosPorCliente, 'ana')).toBe(CLIENT_LIMIT_REACHED);
  });

  it('el corte y el pedido de un mismo turno cuentan como un solo uso', async () => {
    cuts.mockResolvedValue([{ id: 'corte', appointmentId: 'turno' }]);
    sales.mockResolvedValue([{ id: 'pedido', appointmentId: 'turno' }]);
    expect(await clientLimitReason(db, dosPorCliente, 'ana')).toBeNull();
  });

  it('al cobrar un turno no lo frenan su propio pedido ni otras reservas', async () => {
    sales.mockResolvedValue([{ id: 'pedido', appointmentId: 'turno' }]);
    expect(await lockClientLimit(db, unoPorCliente, 'ana', 'turno')).toBeNull();
    expect(appointments).not.toHaveBeenCalled();
    expect(lock).toHaveBeenCalledOnce();
  });
});
