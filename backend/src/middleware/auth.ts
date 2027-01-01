import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';
import { assertSessionActive } from '../modules/workshifts/workshifts.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { prismaUnscoped } from '../lib/prisma.js';
import { runWithTenant } from '../lib/tenantContext.js';

export interface AuthUser {
  id: string;
  role: Role;
  tenantId: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const TENANT_SUSPENDED_MESSAGE = 'El negocio esta suspendido. Contactate con Kort.';

// Suspender un negocio deja afuera a su gente, no al equipo de Kort (rol DEV),
// que tiene que poder entrar a revisarlo o resolver el problema.
export function isBlockedBySuspension(account: { role: Role; tenant: { active: boolean } }): boolean {
  return !account.tenant.active && account.role !== 'DEV';
}

interface TokenPayload {
  sub: string;
  role: Role;
  tenantId: string;
}

export const verifyToken = asyncHandler(async (req: Request, _res: Response, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined;

  if (!token) {
    throw new UnauthorizedError('Token no provisto');
  }

  let payload: TokenPayload;
  try {
    payload = jwt.verify(token, env.jwtSecret) as TokenPayload;
  } catch {
    throw new UnauthorizedError('Token invalido o expirado');
  }

  if (!payload.tenantId) {
    // Token emitido antes de multi-tenancy (sin tenantId): se trata como
    // invalido en vez de asumir un tenant por defecto, para no mezclar datos.
    throw new UnauthorizedError('Token invalido o expirado');
  }

  // El token dura horas: la cuenta, el negocio y el rol se confirman en cada
  // request para que una baja, una suspension o un cambio de rol corten ya.
  const account = await prismaUnscoped.user.findUnique({
    where: { id: payload.sub },
    select: { active: true, role: true, tenantId: true, tenant: { select: { active: true } } },
  });
  if (!account || !account.active || account.tenantId !== payload.tenantId) {
    throw new UnauthorizedError('Tu usuario ya no tiene acceso');
  }
  if (isBlockedBySuspension(account)) {
    throw new UnauthorizedError(TENANT_SUSPENDED_MESSAGE);
  }

  req.user = { id: payload.sub, role: account.role, tenantId: payload.tenantId };

  // Todo lo que sigue (incluido el resto de este middleware) corre dentro
  // del contexto de tenant: a partir de aca cualquier query Prisma sobre un
  // modelo tenant-scoped (ver lib/prisma.ts) queda automaticamente acotada
  // a este tenant.
  await runWithTenant(payload.tenantId, async () => {
    // Se espera (a diferencia del fire-and-forget anterior) porque ahora decide
    // si el request sigue: cierre de sesion por 2hs de inactividad (skills.md
    // #4) a nivel de autenticacion real, no solo de reporte de horas en
    // Jornadas laborales. Costo: una consulta extra por request de
    // Barbero/Encargado.
    if (account.role === 'BARBERO' || account.role === 'ENCARGADO') {
      await assertSessionActive(payload.sub);
    }

    next();
  });
});
