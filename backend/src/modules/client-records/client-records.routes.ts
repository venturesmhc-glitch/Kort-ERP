import { Router } from 'express';
import multer from 'multer';
import { verifyToken } from '../../middleware/auth.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/errors.js';
import {
  addConsentHandler,
  addPhotoHandler,
  deleteConsentHandler,
  deletePhotoHandler,
  getAestheticHandler,
  getCapabilitiesHandler,
  getConsentFileHandler,
  getPhotoFileHandler,
  getProfileHandler,
  getSettingsHandler,
  listConsentsHandler,
  listPhotosHandler,
  updateAestheticHandler,
  updateProfileHandler,
  updateSettingsHandler,
} from './client-records.controller.js';
import { ALLOWED_CONSENT_MIME, ALLOWED_PHOTO_MIME } from './client-records.service.js';

function uploader(allowed: string[], message: string, maxMb: number) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!allowed.includes(file.mimetype)) {
        cb(new AppError(message));
        return;
      }
      cb(null, true);
    },
  });
}

const photoUpload = uploader(ALLOWED_PHOTO_MIME, 'La foto debe ser jpeg, png o webp', 8);
const consentUpload = uploader(ALLOWED_CONSENT_MIME, 'El consentimiento debe ser un PDF o una foto', 10);

// Ficha ampliada del cliente. Disponible en todos los planes. Notas, fotos y
// preferencias: los 3 roles (igual que Clientes). Estetica (antecedentes y
// consentimientos) son DATOS DE SALUD: el servicio exige Encargado/Dev o el
// profesional que atendio al cliente (ver client-records.access.ts).
export const clientRecordsRouter = Router();
clientRecordsRouter.use(verifyToken, authorize('DEV', 'ENCARGADO', 'BARBERO'));

// Opciones del negocio (activar Estetica): solo se cambian desde Parametrizados.
clientRecordsRouter.get('/settings', asyncHandler(getSettingsHandler));
clientRecordsRouter.put('/settings', authorize('DEV', 'ENCARGADO'), asyncHandler(updateSettingsHandler));

// Archivos por id de foto/consentimiento (el permiso se evalua contra su cliente).
clientRecordsRouter.get('/photos/:photoId/file', asyncHandler(getPhotoFileHandler));
clientRecordsRouter.delete('/photos/:photoId', asyncHandler(deletePhotoHandler));
clientRecordsRouter.get('/consents/:consentId/file', asyncHandler(getConsentFileHandler));
clientRecordsRouter.delete('/consents/:consentId', asyncHandler(deleteConsentHandler));

clientRecordsRouter.get('/:clientId/capabilities', asyncHandler(getCapabilitiesHandler));
clientRecordsRouter.get('/:clientId/profile', asyncHandler(getProfileHandler));
clientRecordsRouter.put('/:clientId/profile', asyncHandler(updateProfileHandler));
clientRecordsRouter.get('/:clientId/photos', asyncHandler(listPhotosHandler));
clientRecordsRouter.post('/:clientId/photos', photoUpload.single('file'), asyncHandler(addPhotoHandler));
clientRecordsRouter.get('/:clientId/aesthetic', asyncHandler(getAestheticHandler));
clientRecordsRouter.put('/:clientId/aesthetic', asyncHandler(updateAestheticHandler));
clientRecordsRouter.get('/:clientId/consents', asyncHandler(listConsentsHandler));
clientRecordsRouter.post('/:clientId/consents', consentUpload.single('file'), asyncHandler(addConsentHandler));
