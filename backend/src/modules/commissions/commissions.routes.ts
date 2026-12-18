import { Router } from 'express';
import { verifyToken } from '../../middleware/auth.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  closeLiquidationHandler,
  exportLiquidationHandler,
  getLiquidationHandler,
  getSettingsHandler,
  updateSettingsHandler,
} from './commissions.controller.js';

// Comisiones y liquidacion: disponible en los planes Basico e Integral (sin
// requirePlan). Porcentajes y cierre: solo Encargado/Dev. El Barbero solo ve y
// exporta SU liquidacion (el service fuerza su id), sin editar nada.
export const commissionsRouter = Router();
commissionsRouter.use(verifyToken, authorize('DEV', 'ENCARGADO', 'BARBERO'));

commissionsRouter.get('/liquidations', asyncHandler(getLiquidationHandler));
commissionsRouter.get('/liquidations/export', asyncHandler(exportLiquidationHandler));
commissionsRouter.post('/liquidations', authorize('DEV', 'ENCARGADO'), asyncHandler(closeLiquidationHandler));

commissionsRouter.get('/settings', authorize('DEV', 'ENCARGADO'), asyncHandler(getSettingsHandler));
commissionsRouter.put('/settings/:barberoId', authorize('DEV', 'ENCARGADO'), asyncHandler(updateSettingsHandler));
