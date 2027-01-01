import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';

const findUnique = vi.hoisted(() => vi.fn());
const assertSessionActive = vi.hoisted(() => vi.fn());
vi.mock('../config/env.js', () => ({ env: { jwtSecret: 'solo-para-pruebas' } }));
vi.mock('../lib/prisma.js', () => ({ prismaUnscoped: { user: { findUnique } } }));
vi.mock('../modules/workshifts/workshifts.service.js', () => ({ assertSessionActive }));

import { verifyToken } from './auth.js';

const token = jwt.sign({ sub: 'u1', role: 'ENCARGADO', tenantId: 't1' }, 'solo-para-pruebas');

function run() {
  const req = { headers: { authorization: `Bearer ${token}` } } as Request;
  return new Promise<{ req: Request; error?: Error }>((resolve) => {
    verifyToken(req, {} as Response, (error?: unknown) => resolve({ req, error: error as Error | undefined }));
  });
}

const account = { active: true, role: 'ENCARGADO', tenantId: 't1', tenant: { active: true } };

beforeEach(() => vi.resetAllMocks());

describe('verifyToken', () => {
  it('deja pasar a una cuenta activa de un negocio activo', async () => {
    findUnique.mockResolvedValue(account);
    expect((await run()).error).toBeUndefined();
  });

  it('un token vigente no alcanza si la cuenta fue dada de baja o borrada', async () => {
    findUnique.mockResolvedValue({ ...account, active: false });
    expect((await run()).error?.message).toContain('ya no tiene acceso');
    findUnique.mockResolvedValue(null);
    expect((await run()).error?.message).toContain('ya no tiene acceso');
  });

  it.each(['ENCARGADO', 'BARBERO'])('un negocio suspendido deja afuera a %s', async (role) => {
    findUnique.mockResolvedValue({ ...account, role, tenant: { active: false } });
    expect((await run()).error?.message).toContain('suspendido');
  });

  it('el equipo de Kort (DEV) puede entrar a un negocio suspendido', async () => {
    findUnique.mockResolvedValue({ ...account, role: 'DEV', tenant: { active: false } });
    const { req, error } = await run();
    expect(error).toBeUndefined();
    expect(req.user?.role).toBe('DEV');
  });

  it('usa el rol actual y no el del token', async () => {
    findUnique.mockResolvedValue({ ...account, role: 'BARBERO' });
    expect((await run()).req.user?.role).toBe('BARBERO');
  });
});
