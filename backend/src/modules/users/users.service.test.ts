import { beforeEach, describe, expect, it, vi } from 'vitest';

const user = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn() }));
vi.mock('../../lib/prisma.js', () => ({ prisma: { user } }));
vi.mock('../../lib/tenantContext.js', () => ({ getTenantId: () => 't1' }));

import { deactivateUser, updateUser } from './users.service.js';

const ENCARGADO = { id: 'e1', role: 'ENCARGADO' as const, tenantId: 't1' };
const DEV = { id: 'd1', role: 'DEV' as const, tenantId: 't1' };
const input = {
  firstName: 'A', lastName: 'B', email: 'a@b.c', role: 'ENCARGADO' as const, password: 'Otra-clave-1', active: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  user.update.mockResolvedValue({});
});

describe('cuentas Dev', () => {
  it('un Encargado no puede editarlas ni desactivarlas', async () => {
    user.findUnique.mockResolvedValue({ id: 'd1', role: 'DEV', email: 'a@b.c' });
    await expect(updateUser('d1', input, ENCARGADO)).rejects.toThrow('Solo un usuario Dev');
    await expect(deactivateUser('d1', ENCARGADO)).rejects.toThrow('Solo un usuario Dev');
    expect(user.update).not.toHaveBeenCalled();
  });

  it('otro Dev si puede', async () => {
    user.findUnique.mockResolvedValue({ id: 'd2', role: 'DEV', email: 'a@b.c' });
    await deactivateUser('d2', DEV);
    expect(user.update).toHaveBeenCalledOnce();
  });

  it('el Encargado sigue gestionando al resto del equipo', async () => {
    user.findUnique.mockResolvedValue({ id: 'b1', role: 'BARBERO', email: 'a@b.c' });
    await deactivateUser('b1', ENCARGADO);
    expect(user.update).toHaveBeenCalledOnce();
  });
});
