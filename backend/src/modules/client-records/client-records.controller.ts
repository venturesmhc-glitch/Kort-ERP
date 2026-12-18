import type { Request, Response } from 'express';
import { AppError, UnauthorizedError } from '../../utils/errors.js';
import type { AuthUser } from '../../middleware/auth.js';
import {
  updateAestheticSchema,
  updateProfileSchema,
  updateSettingsSchema,
  uploadConsentBodySchema,
  uploadPhotoBodySchema,
} from './client-records.schema.js';
import * as service from './client-records.service.js';

function currentUser(req: Request): AuthUser {
  if (!req.user) throw new UnauthorizedError();
  return req.user;
}

function requireFile(req: Request) {
  if (!req.file) throw new AppError('No se envio ningun archivo');
  return { buffer: req.file.buffer, mimeType: req.file.mimetype };
}

// Archivos privados: nunca cacheables ni interpretables por el navegador como
// otra cosa (nosniff + CSP sandbox, por si un archivo trae contenido activo).
function sendPrivateFile(res: Response, file: { buffer: Buffer; mimeType: string }) {
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.send(file.buffer);
}

export async function getSettingsHandler(_req: Request, res: Response) {
  res.json(await service.getSettings());
}

export async function updateSettingsHandler(req: Request, res: Response) {
  const { aestheticEnabled } = updateSettingsSchema.parse(req.body);
  res.json(await service.updateSettings(aestheticEnabled));
}

export async function getCapabilitiesHandler(req: Request, res: Response) {
  res.json(await service.getCapabilities(currentUser(req), req.params.clientId));
}

export async function getProfileHandler(req: Request, res: Response) {
  res.json(await service.getProfile(req.params.clientId));
}

export async function updateProfileHandler(req: Request, res: Response) {
  const input = updateProfileSchema.parse(req.body);
  res.json(await service.updateProfile(req.params.clientId, input));
}

export async function listPhotosHandler(req: Request, res: Response) {
  res.json(await service.listPhotos(currentUser(req), req.params.clientId));
}

export async function addPhotoHandler(req: Request, res: Response) {
  const body = uploadPhotoBodySchema.parse(req.body);
  const photo = await service.addPhoto(currentUser(req), req.params.clientId, body, requireFile(req));
  res.status(201).json(photo);
}

export async function getPhotoFileHandler(req: Request, res: Response) {
  sendPrivateFile(res, await service.readPhotoFile(req.params.photoId));
}

export async function deletePhotoHandler(req: Request, res: Response) {
  await service.deletePhoto(currentUser(req), req.params.photoId);
  res.status(204).send();
}

export async function getAestheticHandler(req: Request, res: Response) {
  res.json(await service.getAesthetic(currentUser(req), req.params.clientId));
}

export async function updateAestheticHandler(req: Request, res: Response) {
  const input = updateAestheticSchema.parse(req.body);
  res.json(await service.updateAesthetic(currentUser(req), req.params.clientId, input));
}

export async function listConsentsHandler(req: Request, res: Response) {
  res.json(await service.listConsents(currentUser(req), req.params.clientId));
}

export async function addConsentHandler(req: Request, res: Response) {
  const body = uploadConsentBodySchema.parse(req.body);
  const consent = await service.addConsent(currentUser(req), req.params.clientId, body, requireFile(req));
  res.status(201).json(consent);
}

export async function getConsentFileHandler(req: Request, res: Response) {
  sendPrivateFile(res, await service.readConsentFile(currentUser(req), req.params.consentId));
}

export async function deleteConsentHandler(req: Request, res: Response) {
  await service.deleteConsent(currentUser(req), req.params.consentId);
  res.status(204).send();
}
