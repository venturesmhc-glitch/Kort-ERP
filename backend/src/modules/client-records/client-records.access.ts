import type { AuthUser } from '../../middleware/auth.js';
import { prisma } from '../../lib/prisma.js';
import { ForbiddenError, NotFoundError } from '../../utils/errors.js';

export function isManager(user: AuthUser): boolean {
  return user.role === 'DEV' || user.role === 'ENCARGADO';
}

export async function assertClientExists(clientId: string) {
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } });
  if (!client) throw new NotFoundError('Cliente no encontrado');
}

// Datos de salud (Estetica: antecedentes y consentimientos): solo Encargado,
// Dev y el profesional que atendio a ese cliente (tiene algun corte o turno
// no cancelado con el). Un Barbero sin relacion con el cliente no los ve.
export async function canAccessHealthData(user: AuthUser, clientId: string): Promise<boolean> {
  if (isManager(user)) return true;
  if (user.role !== 'BARBERO') return false;

  const cut = await prisma.cut.findFirst({ where: { clientId, barberoId: user.id }, select: { id: true } });
  if (cut) return true;
  const appointment = await prisma.appointment.findFirst({
    where: { clientId, barberoId: user.id, status: { not: 'CANCELLED' } },
    select: { id: true },
  });
  return !!appointment;
}

export async function assertHealthAccess(user: AuthUser, clientId: string) {
  await assertClientExists(clientId);
  if (!(await canAccessHealthData(user, clientId))) {
    throw new ForbiddenError('No tenes acceso a los datos de salud de este cliente');
  }
}
