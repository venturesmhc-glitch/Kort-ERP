import type { Request, Response } from 'express';
import { updateStockAlertSettingsSchema } from './stock-alerts.schema.js';
import * as service from './stock-alerts.service.js';

export async function getAlertsHandler(_req: Request, res: Response) {
  res.json(await service.getAlerts());
}

export async function getForecastHandler(_req: Request, res: Response) {
  res.json(await service.getForecast());
}

export async function getSettingsHandler(_req: Request, res: Response) {
  res.json(await service.getSettings());
}

export async function updateSettingsHandler(req: Request, res: Response) {
  res.json(await service.updateSettings(updateStockAlertSettingsSchema.parse(req.body)));
}

export async function createDraftOrderHandler(req: Request, res: Response) {
  res.status(201).json(await service.createDraftOrder(req.params.articleId));
}
