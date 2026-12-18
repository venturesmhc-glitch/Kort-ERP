import type { Request, Response } from 'express';
import { z } from 'zod';
import { buildLiquidationExcel, buildLiquidationPdf } from './commissions.export.js';
import {
  closeLiquidationSchema,
  exportLiquidationQuerySchema,
  liquidationQuerySchema,
  updateCommissionSchema,
} from './commissions.schema.js';
import * as service from './commissions.service.js';

export async function getSettingsHandler(_req: Request, res: Response) {
  res.json(await service.getCommissionSettings());
}

export async function updateSettingsHandler(req: Request, res: Response) {
  const { barberoId } = z.object({ barberoId: z.string().uuid() }).parse(req.params);
  res.json(await service.updateCommissionSettings(barberoId, updateCommissionSchema.parse(req.body)));
}

export async function getLiquidationHandler(req: Request, res: Response) {
  res.json(await service.getLiquidationView(req.user!, liquidationQuerySchema.parse(req.query)));
}

export async function closeLiquidationHandler(req: Request, res: Response) {
  const liquidation = await service.closeLiquidation(closeLiquidationSchema.parse(req.body), req.user!);
  res.status(201).json(liquidation);
}

export async function exportLiquidationHandler(req: Request, res: Response) {
  const { format, ...query } = exportLiquidationQuerySchema.parse(req.query);
  const view = await service.getLiquidationView(req.user!, query);
  if (format === 'pdf') {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="liquidacion.pdf"');
    res.send(await buildLiquidationPdf(view));
    return;
  }
  const buffer = (await buildLiquidationExcel(view)) as ArrayBufferLike;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="liquidacion.xlsx"');
  res.send(Buffer.from(buffer as ArrayBuffer));
}
