import type { AuthUser } from '../../middleware/auth.js';
import { prisma } from '../../lib/prisma.js';
import { privateStorage } from '../../lib/storage/privateStorage.js';
import { getTenantId } from '../../lib/tenantContext.js';
import { AppError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { assertClientExists, assertHealthAccess, canAccessHealthData, isManager } from './client-records.access.js';
import type {
  UpdateAestheticInput,
  UpdateProfileInput,
  UploadConsentBody,
  UploadPhotoBody,
} from './client-records.schema.js';

export interface IncomingFile {
  buffer: Buffer;
  mimeType: string;
}

// ---------------------------------------------------------------------------
// Opciones del negocio (Parametrizados)
// ---------------------------------------------------------------------------

export async function getSettings() {
  const row = await prisma.clientRecordSettings.findUnique({ where: { tenantId: getTenantId() } });
  return { aestheticEnabled: row?.aestheticEnabled ?? false };
}

export async function updateSettings(aestheticEnabled: boolean) {
  const tenantId = getTenantId();
  // Apagar la seccion solo la oculta: los datos guardados no se borran.
  await prisma.clientRecordSettings.upsert({
    where: { tenantId },
    create: { tenantId, aestheticEnabled },
    update: { aestheticEnabled },
  });
  return { aestheticEnabled };
}

async function assertAestheticEnabled() {
  if (!(await getSettings()).aestheticEnabled) {
    throw new NotFoundError('La seccion Estetica no esta activada en este negocio');
  }
}

// Lo que la pantalla necesita para decidir que pestanas mostrar.
export async function getCapabilities(user: AuthUser, clientId: string) {
  await assertClientExists(clientId);
  const { aestheticEnabled } = await getSettings();
  const canViewAesthetic = aestheticEnabled && (await canAccessHealthData(user, clientId));
  return { aestheticEnabled, canViewAesthetic };
}

// ---------------------------------------------------------------------------
// Datos, notas y preferencias
// ---------------------------------------------------------------------------

const EMPTY_PROFILE = { birthDate: null, notes: null, preferences: null, tags: [] as string[] };

export async function getProfile(clientId: string) {
  await assertClientExists(clientId);
  const profile = await prisma.clientProfile.findUnique({ where: { clientId } });
  // Clientes viejos: sin fila, con los campos nuevos vacios.
  return profile
    ? { birthDate: profile.birthDate, notes: profile.notes, preferences: profile.preferences, tags: profile.tags }
    : EMPTY_PROFILE;
}

export async function updateProfile(clientId: string, input: UpdateProfileInput) {
  await assertClientExists(clientId);
  const tenantId = getTenantId();
  const data = {
    birthDate: input.birthDate,
    notes: input.notes,
    preferences: input.preferences,
    tags: input.tags,
  };
  await prisma.clientProfile.upsert({
    where: { clientId },
    create: { clientId, tenantId, ...data },
    update: data,
  });
  return getProfile(clientId);
}

// ---------------------------------------------------------------------------
// Fotos de trabajos (antes / despues)
// ---------------------------------------------------------------------------

export const ALLOWED_PHOTO_MIME = ['image/jpeg', 'image/png', 'image/webp'];
export const ALLOWED_CONSENT_MIME = [...ALLOWED_PHOTO_MIME, 'application/pdf'];

export async function listPhotos(user: AuthUser, clientId: string) {
  await assertClientExists(clientId);
  const photos = await prisma.clientPhoto.findMany({
    where: { clientId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      kind: true,
      note: true,
      cutId: true,
      createdAt: true,
      createdByUserId: true,
      cut: { select: { cutAt: true, tipoCorte: { select: { name: true } } } },
    },
  });
  return photos.map((p) => ({
    id: p.id,
    kind: p.kind,
    note: p.note,
    cutId: p.cutId,
    createdAt: p.createdAt,
    cutAt: p.cut?.cutAt ?? null,
    tipoCorteNombre: p.cut?.tipoCorte.name ?? null,
    canDelete: isManager(user) || p.createdByUserId === user.id,
  }));
}

export async function addPhoto(user: AuthUser, clientId: string, body: UploadPhotoBody, file: IncomingFile) {
  await assertClientExists(clientId);
  if (!ALLOWED_PHOTO_MIME.includes(file.mimeType)) {
    throw new AppError('La foto debe ser jpeg, png o webp');
  }
  if (body.cutId) {
    // El corte tiene que ser de este cliente (y de este negocio: el scope de
    // tenant lo aplica la extension de prisma).
    const cut = await prisma.cut.findFirst({ where: { id: body.cutId, clientId }, select: { id: true } });
    if (!cut) throw new NotFoundError('El corte no pertenece a este cliente');
  }

  const fileKey = await privateStorage.put(file, 'photos');
  try {
    const photo = await prisma.clientPhoto.create({
      data: {
        tenantId: getTenantId(),
        clientId,
        cutId: body.cutId,
        kind: body.kind,
        note: body.note,
        fileKey,
        mimeType: file.mimeType,
        createdByUserId: user.id,
      },
      select: { id: true },
    });
    return photo;
  } catch (error) {
    await privateStorage.remove(fileKey).catch(() => undefined);
    throw error;
  }
}

// La lectura/borrado van siempre por la fila de la base (tenant-scoped): una
// key de otro negocio no se puede pedir ni adivinando el id.
export async function readPhotoFile(photoId: string) {
  const photo = await prisma.clientPhoto.findUnique({ where: { id: photoId } });
  if (!photo) throw new NotFoundError('Foto no encontrada');
  return { buffer: await privateStorage.get(photo.fileKey), mimeType: photo.mimeType };
}

export async function deletePhoto(user: AuthUser, photoId: string) {
  const photo = await prisma.clientPhoto.findUnique({ where: { id: photoId } });
  if (!photo) throw new NotFoundError('Foto no encontrada');
  if (!isManager(user) && photo.createdByUserId !== user.id) {
    throw new ForbiddenError('Solo podes borrar las fotos que subiste vos');
  }
  await prisma.clientPhoto.delete({ where: { id: photoId } });
  await privateStorage.remove(photo.fileKey).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Estetica: antecedentes y consentimientos (DATOS DE SALUD)
// ---------------------------------------------------------------------------

export async function getAesthetic(user: AuthUser, clientId: string) {
  await assertAestheticEnabled();
  await assertHealthAccess(user, clientId);
  const record = await prisma.aestheticRecord.findUnique({ where: { clientId } });
  return {
    allergies: record?.allergies ?? null,
    previousTreatments: record?.previousTreatments ?? null,
    contraindications: record?.contraindications ?? null,
    notes: record?.notes ?? null,
  };
}

export async function updateAesthetic(user: AuthUser, clientId: string, input: UpdateAestheticInput) {
  await assertAestheticEnabled();
  await assertHealthAccess(user, clientId);
  await prisma.aestheticRecord.upsert({
    where: { clientId },
    create: { clientId, tenantId: getTenantId(), ...input, updatedByUserId: user.id },
    update: { ...input, updatedByUserId: user.id },
  });
  return getAesthetic(user, clientId);
}

export async function listConsents(user: AuthUser, clientId: string) {
  await assertAestheticEnabled();
  await assertHealthAccess(user, clientId);
  const consents = await prisma.clientConsent.findMany({
    where: { clientId },
    orderBy: { signedAt: 'desc' },
    select: { id: true, treatment: true, signedAt: true, mimeType: true, createdAt: true },
  });
  return consents;
}

export async function addConsent(user: AuthUser, clientId: string, body: UploadConsentBody, file: IncomingFile) {
  await assertAestheticEnabled();
  await assertHealthAccess(user, clientId);
  if (!ALLOWED_CONSENT_MIME.includes(file.mimeType)) {
    throw new AppError('El consentimiento debe ser un PDF o una foto (jpeg, png o webp)');
  }
  const fileKey = await privateStorage.put(file, 'consents');
  try {
    return await prisma.clientConsent.create({
      data: {
        tenantId: getTenantId(),
        clientId,
        treatment: body.treatment,
        signedAt: body.signedAt,
        fileKey,
        mimeType: file.mimeType,
        createdByUserId: user.id,
      },
      select: { id: true },
    });
  } catch (error) {
    await privateStorage.remove(fileKey).catch(() => undefined);
    throw error;
  }
}

async function loadConsentForUser(user: AuthUser, consentId: string) {
  await assertAestheticEnabled();
  const consent = await prisma.clientConsent.findUnique({ where: { id: consentId } });
  if (!consent) throw new NotFoundError('Consentimiento no encontrado');
  // El permiso se evalua contra el cliente de ESE consentimiento, no contra
  // un id que mande el cliente HTTP.
  await assertHealthAccess(user, consent.clientId);
  return consent;
}

export async function readConsentFile(user: AuthUser, consentId: string) {
  const consent = await loadConsentForUser(user, consentId);
  return { buffer: await privateStorage.get(consent.fileKey), mimeType: consent.mimeType };
}

export async function deleteConsent(user: AuthUser, consentId: string) {
  const consent = await loadConsentForUser(user, consentId);
  if (!isManager(user) && consent.createdByUserId !== user.id) {
    throw new ForbiddenError('Solo podes borrar los consentimientos que cargaste vos');
  }
  await prisma.clientConsent.delete({ where: { id: consentId } });
  await privateStorage.remove(consent.fileKey).catch(() => undefined);
}
