import { env } from '../../config/env.js';

export interface SendWhatsappTemplateInput {
  /** Numero E.164 sin '+', ej. "5491122334455". */
  to: string;
  /** Parametros posicionales {{1}}, {{2}}, ... del body de la plantilla. */
  bodyParams: string[];
  /** Nombre de la plantilla; por defecto la del recordatorio de turno. */
  templateName?: string;
  /**
   * Payloads de los botones de respuesta rapida de la plantilla, en orden
   * (boton 0, 1, ...). Meta los devuelve tal cual en el webhook cuando el
   * cliente toca el boton. Solo usarlo si la plantilla aprobada TIENE botones.
   */
  quickReplyPayloads?: string[];
}

type GraphComponent =
  | { type: 'body'; parameters: { type: 'text'; text: string }[] }
  | { type: 'button'; sub_type: 'quick_reply'; index: string; parameters: { type: 'payload'; payload: string }[] };

export function buildTemplateComponents(input: SendWhatsappTemplateInput): GraphComponent[] {
  const components: GraphComponent[] = [
    { type: 'body', parameters: input.bodyParams.map((text) => ({ type: 'text', text })) },
  ];
  (input.quickReplyPayloads ?? []).forEach((payload, index) => {
    components.push({
      type: 'button',
      sub_type: 'quick_reply',
      index: String(index),
      parameters: [{ type: 'payload', payload }],
    });
  });
  return components;
}

function isConfigured(): boolean {
  return Boolean(env.whatsappToken && env.whatsappPhoneNumberId);
}

async function postMessage(payload: Record<string, unknown>): Promise<void> {
  const response = await fetch(`https://graph.facebook.com/v21.0/${env.whatsappPhoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.whatsappToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`WhatsApp Cloud API respondio ${response.status}: ${body}`);
  }
}

// Envio real via WhatsApp Business Cloud API (Meta). Un mensaje que la
// empresa inicia (no es respuesta dentro de una conversacion abierta por el
// cliente) tiene que usar una plantilla pre-aprobada - por eso se manda
// "template", no texto libre. Sin WHATSAPP_TOKEN/WHATSAPP_PHONE_NUMBER_ID
// configuradas cae a un no-op con log, igual que EmailProvider.
export async function sendWhatsappTemplate(input: SendWhatsappTemplateInput): Promise<void> {
  if (!isConfigured()) {
    console.log(
      `[WhatsappProvider] WHATSAPP_TOKEN/WHATSAPP_PHONE_NUMBER_ID no configuradas - no-op. Destinatario: ${input.to}`
    );
    return;
  }

  await postMessage({
    to: input.to,
    type: 'template',
    template: {
      name: input.templateName ?? env.whatsappReminderTemplate,
      language: { code: env.whatsappTemplateLang },
      components: buildTemplateComponents(input),
    },
  });
}

// Texto libre: solo valido como RESPUESTA dentro de la ventana de 24 hs que
// abre el cliente al escribirnos (es el caso de las respuestas del webhook).
export async function sendWhatsappText(input: { to: string; body: string }): Promise<void> {
  if (!isConfigured()) {
    console.log(`[WhatsappProvider] no-op. Texto para ${input.to}: ${input.body}`);
    return;
  }
  await postMessage({ to: input.to, type: 'text', text: { preview_url: false, body: input.body } });
}
