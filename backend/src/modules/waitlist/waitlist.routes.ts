import { Router } from 'express';
import { verifyToken } from '../../middleware/auth.js';
import { authorize } from '../../middleware/authorize.js';
import { publicWriteLimiter } from '../../middleware/rateLimit.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  bookOfferHandler,
  createEntryHandler,
  deleteEntryHandler,
  getConfigHandler,
  getOfferHandler,
  getPublicConfigHandler,
  listEntriesHandler,
  updateConfigHandler,
} from './waitlist.controller.js';

// Panel: Encargado/Dev. Disponible en todos los planes (sin requirePlan).
export const waitlistRouter = Router();
waitlistRouter.use(verifyToken, authorize('DEV', 'ENCARGADO'));
waitlistRouter.get('/', asyncHandler(listEntriesHandler));
waitlistRouter.delete('/:id', asyncHandler(deleteEntryHandler));
waitlistRouter.get('/config', asyncHandler(getConfigHandler));
waitlistRouter.put('/config', asyncHandler(updateConfigHandler));

// Sitio publico: sin JWT, tenant por slug (ver app.ts).
export const publicWaitlistRouter = Router();
publicWaitlistRouter.get('/config', asyncHandler(getPublicConfigHandler));
publicWaitlistRouter.post('/', publicWriteLimiter, asyncHandler(createEntryHandler));
publicWaitlistRouter.get('/offers/:token', asyncHandler(getOfferHandler));
publicWaitlistRouter.post('/offers/:token/book', publicWriteLimiter, asyncHandler(bookOfferHandler));
