import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../middleware/auth.js';

const db = vi.hoisted(() => ({
  client: { findUnique: vi.fn() },
  cut: { findFirst: vi.fn() },
  appointment: { findFirst: vi.fn() },
  clientRecordSettings: { findUnique: vi.fn(), upsert: vi.fn() },
  clientProfile: { findUnique: vi.fn(), upsert: vi.fn() },
  clientPhoto: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), delete: vi.fn() },
  aestheticRecord: { findUnique: vi.fn(), upsert: vi.fn() },
  clientConsent: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), delete: vi.fn() },
}));
const storage = vi.hoisted(() => ({ put: vi.fn(), get: vi.fn(), remove: vi.fn() }));

vi.mock('../../lib/prisma.js', () => ({ prisma: db }));
vi.mock('../../lib/storage/privateStorage.js', () => ({ privateStorage: storage }));
vi.mock('../../lib/tenantContext.js', () => ({ getTenantId: () => 'tenant-1' }));

import * as service from './client-records.service.js';
import { canAccessHealthData } from './client-records.access.js';

const encargado: AuthUser = { id: 'u-enc', role: 'ENCARGADO', tenantId: 'tenant-1' };
const dev: AuthUser = { id: 'u-dev', role: 'DEV', tenantId: 'tenant-1' };
const barbero: AuthUser = { id: 'u-bar', role: 'BARBERO', tenantId: 'tenant-1' };

beforeEach(() => {
  vi.resetAllMocks();
  db.client.findUnique.mockResolvedValue({ id: 'c1' });
  db.clientRecordSettings.findUnique.mockResolvedValue({ aestheticEnabled: true });
  db.cut.findFirst.mockResolvedValue(null);
  db.appointment.findFirst.mockResolvedValue(null);
  storage.remove.mockResolvedValue(undefined);
});

describe('acceso a datos de salud', () => {
  it('ENCARGADO y DEV acceden sin consultar la relacion con el cliente', async () => {
    expect(await canAccessHealthData(encargado, 'c1')).toBe(true);
    expect(await canAccessHealthData(dev, 'c1')).toBe(true);
    expect(db.cut.findFirst).not.toHaveBeenCalled();
  });

  it('BARBERO accede si hizo un corte a ese cliente', async () => {
    db.cut.findFirst.mockResolvedValue({ id: 'cut1' });
    expect(await canAccessHealthData(barbero, 'c1')).toBe(true);
    expect(db.cut.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clientId: 'c1', barberoId: 'u-bar' } })
    );
  });

  it('BARBERO accede si tiene un turno no cancelado con ese cliente', async () => {
    db.appointment.findFirst.mockResolvedValue({ id: 'a1' });
    expect(await canAccessHealthData(barbero, 'c1')).toBe(true);
    expect(db.appointment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clientId: 'c1', barberoId: 'u-bar', status: { not: 'CANCELLED' } },
      })
    );
  });

  it('BARBERO sin relacion con el cliente no accede', async () => {
    expect(await canAccessHealthData(barbero, 'c1')).toBe(false);
  });
});

describe('Estetica: antecedentes', () => {
  it('BARBERO que no atendio al cliente recibe 403 y no se lee el registro', async () => {
    await expect(service.getAesthetic(barbero, 'c1')).rejects.toMatchObject({ statusCode: 403 });
    expect(db.aestheticRecord.findUnique).not.toHaveBeenCalled();
  });

  it('BARBERO que atendio al cliente puede leer y editar', async () => {
    db.cut.findFirst.mockResolvedValue({ id: 'cut1' });
    db.aestheticRecord.findUnique.mockResolvedValue({ allergies: 'latex' });
    expect((await service.getAesthetic(barbero, 'c1')).allergies).toBe('latex');

    await service.updateAesthetic(barbero, 'c1', {
      allergies: 'latex',
      previousTreatments: null,
      contraindications: null,
      notes: null,
    });
    expect(db.aestheticRecord.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ updatedByUserId: 'u-bar' }) })
    );
  });

  it('ENCARGADO lee cualquier cliente; sin registro devuelve campos vacios', async () => {
    db.aestheticRecord.findUnique.mockResolvedValue(null);
    expect(await service.getAesthetic(encargado, 'c1')).toEqual({
      allergies: null,
      previousTreatments: null,
      contraindications: null,
      notes: null,
    });
  });

  it('con la seccion desactivada responde 404 aunque sea ENCARGADO', async () => {
    db.clientRecordSettings.findUnique.mockResolvedValue({ aestheticEnabled: false });
    await expect(service.getAesthetic(encargado, 'c1')).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.listConsents(encargado, 'c1')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('sin configuracion guardada la seccion esta desactivada', async () => {
    db.clientRecordSettings.findUnique.mockResolvedValue(null);
    expect(await service.getSettings()).toEqual({ aestheticEnabled: false });
  });
});

describe('Estetica: consentimientos', () => {
  const consent = { id: 'k1', clientId: 'c1', fileKey: 'tenant-1/consents/x.pdf', mimeType: 'application/pdf', createdByUserId: 'u-enc' };

  it('BARBERO ajeno al cliente no puede bajar el archivo (no se toca el storage)', async () => {
    db.clientConsent.findUnique.mockResolvedValue(consent);
    await expect(service.readConsentFile(barbero, 'k1')).rejects.toMatchObject({ statusCode: 403 });
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('el permiso se evalua contra el cliente del consentimiento', async () => {
    db.clientConsent.findUnique.mockResolvedValue({ ...consent, clientId: 'otro-cliente' });
    await service.readConsentFile(encargado, 'k1').catch(() => undefined);
    expect(db.client.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'otro-cliente' } }));
  });

  it('ENCARGADO baja el archivo con el mimetype guardado', async () => {
    db.clientConsent.findUnique.mockResolvedValue(consent);
    storage.get.mockResolvedValue(Buffer.from('%PDF-1.4'));
    const file = await service.readConsentFile(encargado, 'k1');
    expect(file.mimeType).toBe('application/pdf');
    expect(storage.get).toHaveBeenCalledWith('tenant-1/consents/x.pdf');
  });

  it('un id de otro negocio no existe para este (el scope de tenant lo filtra)', async () => {
    db.clientConsent.findUnique.mockResolvedValue(null);
    await expect(service.readConsentFile(encargado, 'ajeno')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('BARBERO con acceso solo borra lo que cargo el mismo', async () => {
    db.cut.findFirst.mockResolvedValue({ id: 'cut1' });
    db.clientConsent.findUnique.mockResolvedValue(consent);
    await expect(service.deleteConsent(barbero, 'k1')).rejects.toMatchObject({ statusCode: 403 });
    await service.deleteConsent(encargado, 'k1');
    expect(storage.remove).toHaveBeenCalledWith('tenant-1/consents/x.pdf');
  });

  it('rechaza tipos de archivo que no son PDF ni imagen', async () => {
    await expect(
      service.addConsent(encargado, 'c1', { treatment: 'Botox', signedAt: '2026-12-01' }, { buffer: Buffer.from('x'), mimeType: 'text/html' })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('si falla el alta en la base se borra el archivo ya subido', async () => {
    storage.put.mockResolvedValue('tenant-1/consents/y.pdf');
    db.clientConsent.create.mockRejectedValue(new Error('db'));
    await expect(
      service.addConsent(encargado, 'c1', { treatment: 'Botox', signedAt: '2026-12-01' }, { buffer: Buffer.from('%PDF-'), mimeType: 'application/pdf' })
    ).rejects.toThrow('db');
    expect(storage.remove).toHaveBeenCalledWith('tenant-1/consents/y.pdf');
  });
});

describe('notas, preferencias y fotos (los 3 roles)', () => {
  it('cliente viejo sin ficha: campos nuevos vacios', async () => {
    db.clientProfile.findUnique.mockResolvedValue(null);
    expect(await service.getProfile('c1')).toEqual({ birthDate: null, notes: null, preferences: null, tags: [] });
  });

  it('cliente inexistente responde 404', async () => {
    db.client.findUnique.mockResolvedValue(null);
    await expect(service.getProfile('nope')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('BARBERO solo borra sus propias fotos; ENCARGADO borra cualquiera', async () => {
    db.clientPhoto.findUnique.mockResolvedValue({ id: 'p1', fileKey: 'k', createdByUserId: 'u-enc' });
    await expect(service.deletePhoto(barbero, 'p1')).rejects.toMatchObject({ statusCode: 403 });
    await service.deletePhoto(encargado, 'p1');
    expect(db.clientPhoto.delete).toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalledWith('k');
  });

  it('el listado marca canDelete segun el usuario', async () => {
    db.clientPhoto.findMany.mockResolvedValue([
      { id: 'p1', kind: 'BEFORE', note: null, cutId: null, createdAt: new Date(), createdByUserId: 'u-bar', cut: null },
      { id: 'p2', kind: 'AFTER', note: null, cutId: null, createdAt: new Date(), createdByUserId: 'u-enc', cut: null },
    ]);
    const list = await service.listPhotos(barbero, 'c1');
    expect(list.map((p) => p.canDelete)).toEqual([true, false]);
    expect(list[0]).not.toHaveProperty('fileKey');
  });

  it('la foto de un corte exige que el corte sea de ese cliente', async () => {
    db.cut.findFirst.mockResolvedValue(null);
    await expect(
      service.addPhoto(barbero, 'c1', { kind: 'AFTER', cutId: 'cut-ajeno', note: null }, { buffer: Buffer.from('x'), mimeType: 'image/png' })
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('capabilities: Estetica visible solo si esta activa y hay acceso', async () => {
    expect(await service.getCapabilities(barbero, 'c1')).toEqual({ aestheticEnabled: true, canViewAesthetic: false });
    expect(await service.getCapabilities(encargado, 'c1')).toEqual({ aestheticEnabled: true, canViewAesthetic: true });
  });
});

describe('aislamiento de los datos de salud', () => {
  it('el modelo Client no tiene columnas de salud ni de ficha (Client viaja entero en listados y reserva publica)', () => {
    const schema = readFileSync(path.resolve(process.cwd(), 'prisma', 'schema.prisma'), 'utf8');
    const block = schema.match(/model Client \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(block).toContain('model Client {');
    for (const forbidden of ['allergies', 'contraindications', 'previousTreatments', 'birthDate', 'preferences']) {
      expect(block).not.toContain(forbidden);
    }
  });
});
