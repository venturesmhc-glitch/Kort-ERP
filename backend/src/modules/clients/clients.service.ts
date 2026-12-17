import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { getTenantId } from '../../lib/tenantContext.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { paginationSkipTake, toPaginated } from '../../utils/pagination.js';
import type { CreateClientInput, ListClientsQuery, UpdateClientInput } from './clients.schema.js';

export async function listClients(query: ListClientsQuery) {
  const where: Prisma.ClientWhereInput | undefined = query.q
    ? {
        // Cada palabra tiene que matchear algun campo ("juan per" -> Juan Perez).
        AND: query.q.split(/\s+/).map((term) => ({
          OR: [
            { firstName: { contains: term, mode: 'insensitive' as const } },
            { lastName: { contains: term, mode: 'insensitive' as const } },
            { phone: { contains: term } },
          ],
        })),
      }
    : undefined;
  const [items, total] = await Promise.all([
    prisma.client.findMany({
      where,
      orderBy: query.q ? [{ firstName: 'asc' }, { lastName: 'asc' }] : { createdAt: 'desc' },
      ...paginationSkipTake(query),
    }),
    prisma.client.count({ where }),
  ]);
  return toPaginated(items, total, query);
}

export async function getClient(id: string) {
  const client = await prisma.client.findUnique({ where: { id } });
  if (!client) {
    throw new NotFoundError('Cliente no encontrado');
  }
  return client;
}

export async function createClient(input: CreateClientInput) {
  const existing = await prisma.client.findFirst({ where: { phone: input.phone } });
  if (existing) {
    throw new ConflictError('Ya existe un cliente con ese telefono');
  }

  return prisma.client.create({ data: { ...input, tenantId: getTenantId() } });
}

export async function updateClient(id: string, input: UpdateClientInput) {
  await getClient(id);

  if (input.phone) {
    const existing = await prisma.client.findFirst({ where: { phone: input.phone } });
    if (existing && existing.id !== id) {
      throw new ConflictError('Ya existe un cliente con ese telefono');
    }
  }

  return prisma.client.update({ where: { id }, data: input });
}

export async function deleteClient(id: string) {
  await getClient(id);
  try {
    await prisma.client.delete({ where: { id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      throw new ConflictError(
        'No se puede eliminar: el cliente tiene turnos, cortes o ventas registradas. Podes dejarlo sin borrar o quitar/reasignar ese historial primero.'
      );
    }
    throw error;
  }
}

/**
 * Alta automatica por telefono unico: si ya existe un Client con ese telefono
 * se reutiliza (usado por el flujo publico de reserva de turnos), si no se crea.
 */
export async function findOrCreateClientByPhone(input: CreateClientInput) {
  const existing = await prisma.client.findFirst({ where: { phone: input.phone } });
  if (existing) {
    return existing;
  }

  return prisma.client.create({ data: { ...input, tenantId: getTenantId() } });
}
