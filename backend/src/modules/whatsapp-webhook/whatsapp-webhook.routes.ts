import { Router, type Request, type Response } from 'express';
import { env } from '../../config/env.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { handleIncomingMessage } from './whatsapp-webhook.service.js';
import { parseIncomingMessages, verifySignature } from './whatsapp-webhook.logic.js';

// Webhook de la WhatsApp Cloud API. Sin JWT ni slug: la autenticidad la da la
// firma HMAC de Meta (X-Hub-Signature-256) sobre el body crudo.
export const whatsappWebhookRouter = Router();

// Verificacion de la URL al configurarla en la consola de Meta.
whatsappWebhookRouter.get('/', (req: Request, res: Response) => {
  const ok =
    env.whatsappVerifyToken &&
    req.query['hub.mode'] === 'subscribe' &&
    req.query['hub.verify_token'] === env.whatsappVerifyToken;
  if (!ok) {
    res.sendStatus(403);
    return;
  }
  res.status(200).send(String(req.query['hub.challenge'] ?? ''));
});

whatsappWebhookRouter.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!verifySignature(rawBody, req.get('x-hub-signature-256'), env.whatsappAppSecret)) {
      res.sendStatus(401);
      return;
    }

    // Se responde 200 enseguida: si Meta no recibe 200 reintenta el mismo
    // evento y el cliente recibiria respuestas duplicadas.
    res.sendStatus(200);

    for (const message of parseIncomingMessages(req.body)) {
      await handleIncomingMessage(message).catch((error) =>
        console.error('[WhatsappWebhook] Error procesando mensaje entrante', error)
      );
    }
  })
);
