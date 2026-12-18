import type { Request, Response } from 'express';
import { z } from 'zod';
import { bookOffer, getOfferDetails } from './waitlist.booking.js';
import { createWaitlistEntrySchema, offerTokenParamSchema } from './waitlist.schema.js';
import * as waitlistService from './waitlist.service.js';

// --- Publico (tenant resuelto por slug) ---

export async function getPublicConfigHandler(_req: Request, res: Response) {
  const { enabled } = await waitlistService.getWaitlistConfig();
  res.json({ enabled });
}

export async function createEntryHandler(req: Request, res: Response) {
  const input = createWaitlistEntrySchema.parse(req.body);
  await waitlistService.createWaitlistEntry(input);
  // No se devuelve la fila (tiene datos de otras personas si se deduplica).
  res.status(201).json({ ok: true });
}

export async function getOfferHandler(req: Request, res: Response) {
  const { token } = offerTokenParamSchema.parse(req.params);
  res.json(await getOfferDetails(token));
}

export async function bookOfferHandler(req: Request, res: Response) {
  const { token } = offerTokenParamSchema.parse(req.params);
  const appointment = await bookOffer(token);
  res.status(201).json({
    code: appointment.code,
    scheduledAt: appointment.scheduledAt,
    barbero: appointment.barbero,
    tipoCorte: appointment.tipoCorte,
  });
}

// --- Panel ---

export async function listEntriesHandler(_req: Request, res: Response) {
  res.json(await waitlistService.listWaitlistEntries());
}

export async function deleteEntryHandler(req: Request, res: Response) {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  await waitlistService.deleteWaitlistEntry(id);
  res.status(204).send();
}

export async function getConfigHandler(_req: Request, res: Response) {
  res.json(await waitlistService.getWaitlistConfig());
}

const updateConfigSchema = z.object({
  enabled: z.boolean().optional(),
  offerMinutes: z.number().int().min(5, 'Minimo 5 minutos').max(1440, 'Maximo 24 horas').optional(),
});

export async function updateConfigHandler(req: Request, res: Response) {
  res.json(await waitlistService.updateWaitlistConfig(updateConfigSchema.parse(req.body)));
}
