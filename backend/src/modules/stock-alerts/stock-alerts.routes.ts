import { Router } from 'express';
import { verifyToken } from '../../middleware/auth.js';
import { authorize } from '../../middleware/authorize.js';
import { requirePlan } from '../../middleware/requirePlan.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  createDraftOrderHandler,
  getAlertsHandler,
  getForecastHandler,
  getSettingsHandler,
  updateSettingsHandler,
} from './stock-alerts.controller.js';

// Alertas de stock avanzadas: SOLO Plan Integral, y solo Dev/Encargado (igual
// que Articulos, de donde salen los datos).
export const stockAlertsRouter = Router();
stockAlertsRouter.use(verifyToken, requirePlan('INTEGRAL'), authorize('DEV', 'ENCARGADO'));

stockAlertsRouter.get('/', asyncHandler(getAlertsHandler));
stockAlertsRouter.get('/forecast', asyncHandler(getForecastHandler));
stockAlertsRouter.get('/settings', asyncHandler(getSettingsHandler));
stockAlertsRouter.put('/settings', asyncHandler(updateSettingsHandler));
stockAlertsRouter.post('/:articleId/draft-order', asyncHandler(createDraftOrderHandler));
