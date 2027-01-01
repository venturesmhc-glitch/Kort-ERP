import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { getTenantId } from '../../lib/tenantContext.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { paginationSkipTake, toPaginated } from '../../utils/pagination.js';
import { privateStorage } from '../../lib/storage/privateStorage.js';
import type { CreateClientInput, ListClientsQuery, UpdateClientInput } from './clients.schema.js';

// id al final: desempata, asi ningun cliente se repite o se saltea entre paginas.
function clientOrder(query: ListClientsQuery): Prisma.ClientOrderByWithRelationInput[] {
  if (query.inactiveDays) return [{ lastVisitAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }];
  if (query.q) return [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }];
  return [{ createdAt: 'desc' }, { id: 'asc' }];
}

export async function listClients(query: ListClientsQuery) {
  const filters: Prisma.ClientWhereInput[] = [];
  if (query.q) {
    // Cada palabra tiene que matchear algun campo ("juan per" -> Juan Perez).
    for (const term of query.q.split(/\s+/)) {
      filters.push({
        OR: [
          { firstName: { contains: term, mode: 'insensitive' as const } },
          { lastName: { contains: term, mode: 'insensitive' as const } },
          { phone: { contains: term } },
        ],
      });
    }
  }
  if (query.inactiveDays) {
    const cutoff = new Date(Date.now() - query.inactiveDays * 86_400_000);
    filters.push({ cuts: { some: {} } }, { NOT: { cuts: { some: { cutAt: { gte: cutoff } } } } });
  }
  const where: Prisma.ClientWhereInput | undefined = filters.length ? { AND: filters } : undefined;

  const [clients, total] = await Promise.all([
    prisma.client.findMany({
      where,
      orderBy: clientOrder(query),
      ...paginationSkipTake(query),
    }),
    prisma.client.count({ where }),
  ]);

  // Ultima visita y cantidad de visitas (cortes) de los clientes de la pagina,
  // en una sola consulta agrupada en vez de una por cliente.
  const visits = clients.length
    ? await prisma.cut.groupBy({
        by: ['clientId'],
        where: { clientId: { in: clients.map((c) => c.id) } },
        _max: { cutAt: true },
        _count: { _all: true },
      })
    : [];
  const visitsByClient = new Map(visits.map((v) => [v.clientId, v]));
  const items = clients.map((client) => ({
    ...client,
    lastVisitAt: visitsByClient.get(client.id)?._max.cutAt ?? null,
    visitsCount: visitsByClient.get(client.id)?._count._all ?? 0,
  }));

  // Recontacto: primero los que se fueron hace menos (los mas faciles de recuperar).
  if (query.inactiveDays) {
    items.sort((a, b) => (b.lastVisitAt?.getTime() ?? 0) - (a.lastVisitAt?.getTime() ?? 0));
  }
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
  // Los archivos privados (fotos y consentimientos) se borran en cascada de la
  // base; hay que sacarlos tambien del storage una vez borrado el cliente.
  const [photos, consents] = await Promise.all([
    prisma.clientPhoto.findMany({ where: { clientId: id }, select: { fileKey: true } }),
    prisma.clientConsent.findMany({ where: { clientId: id }, select: { fileKey: true } }),
  ]);
  try {
    await prisma.client.delete({ where: { id } });
    await Promise.all(
      [...photos, ...consents].map((f) => privateStorage.remove(f.fileKey).catch(() => undefined))
    );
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

// Ultimas visitas (cortes) del cliente, para el detalle del turno en la agenda.
export async function listClientVisits(id: string, limit: number) {
  const client = await prisma.client.findUnique({ where: { id }, select: { id: true } });
  if (!client) {
    throw new NotFoundError('Cliente no encontrado');
  }
  const cuts = await prisma.cut.findMany({
    where: { clientId: id },
    orderBy: { cutAt: 'desc' },
    take: limit,
    select: {
      id: true,
      cutAt: true,
      price: true,
      note: true,
      barbero: { select: { id: true, firstName: true, lastName: true } },
      tipoCorte: { select: { id: true, name: true } },
    },
  });
  return cuts.map((cut) => ({
    id: cut.id,
    fecha: cut.cutAt,
    precio: cut.price,
    nota: cut.note,
    barberoId: cut.barbero.id,
    barberoNombre: cut.barbero.firstName,
    tipoCorteId: cut.tipoCorte.id,
    tipoCorteNombre: cut.tipoCorte.name,
  }));
}
