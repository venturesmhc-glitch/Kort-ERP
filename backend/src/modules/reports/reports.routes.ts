import { Router } from 'express';
import { verifyToken } from '../../middleware/auth.js';
import { authorize } from '../../middleware/authorize.js';
import { requirePlan } from '../../middleware/requirePlan.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  exportContableReportHandler,
  exportStockReportHandler,
  exportVentasCortesReportHandler,
  getStockReportHandler,
} from './reports.controller.js';

// Plan Integral. El stock lo ven todos los roles; los reportes con la
// facturacion del negocio (contable y ventas/cortes) son solo para quien
// gestiona, igual que Tesoreria, Ventas y Estadisticas.
export const reportsRouter = Router();

reportsRouter.use(verifyToken, requirePlan('INTEGRAL'));

const soloGestion = authorize('DEV', 'ENCARGADO');

reportsRouter.get('/stock', asyncHandler(getStockReportHandler));
reportsRouter.get('/stock/export', asyncHandler(exportStockReportHandler));
reportsRouter.get('/contable/export', soloGestion, asyncHandler(exportContableReportHandler));
reportsRouter.get('/ventas-cortes/export', soloGestion, asyncHandler(exportVentasCortesReportHandler));
