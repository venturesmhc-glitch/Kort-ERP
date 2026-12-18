import 'dotenv/config';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Falta la variable de entorno ${name}`);
  }
  return value;
}

const port = Number(process.env.PORT ?? 4000);

export const env = {
  port,
  databaseUrl: requireEnv('DATABASE_URL'),
  jwtSecret: requireEnv('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  // Lista separada por comas (ej. dominio de prod + previews de Vercel).
  corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  // Base publica del backend, usada para armar URLs de archivos servidos
  // estaticamente (ej. imagenes de articulos) cuando se usa LocalDiskStorageService.
  publicUrl: process.env.PUBLIC_URL ?? `http://localhost:${port}`,
  // Opcionales: si estan las tres, StorageService usa Supabase Storage en vez
  // de disco local (necesario en Render, que tiene filesystem efimero).
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  supabaseStorageBucket: process.env.SUPABASE_STORAGE_BUCKET ?? 'article-images',
  // Bucket PRIVADO (fotos de clientes y consentimientos): debe crearse en
  // Supabase como NO publico. Nunca se sirve por URL, solo via la API con sesion.
  supabasePrivateBucket: process.env.SUPABASE_PRIVATE_BUCKET ?? 'client-files-private',
  // Mail transaccional (confirmacion de turno) via Resend. Sin
  // RESEND_API_KEY, EmailProvider cae a un no-op con log (mismo
  // comportamiento que antes de esta integracion).
  resendApiKey: process.env.RESEND_API_KEY,
  resendFromEmail: process.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev',
  // WhatsApp Business Cloud API (recordatorio de turno 6hs antes). Requiere
  // una cuenta de Meta Business verificada y una plantilla de mensaje ya
  // aprobada (los mensajes que la empresa inicia fuera de una conversacion
  // abierta deben usar plantilla) - ese alta es un paso manual e inevitable
  // del lado de Meta, no de este codigo. Sin WHATSAPP_TOKEN, WhatsappProvider
  // cae a un no-op con log.
  whatsappToken: process.env.WHATSAPP_TOKEN,
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
  whatsappReminderTemplate: process.env.WHATSAPP_REMINDER_TEMPLATE ?? 'recordatorio_turno',
  // Plantillas del modulo Fidelizacion y Retencion (ver
  // notifications/clientMessages.service.ts): solicitud de resena tras un
  // corte y reactivacion de clientes inactivos. Cada una necesita su propia
  // aprobacion en Meta Business Manager, igual que la de recordatorio.
  whatsappReviewTemplate: process.env.WHATSAPP_REVIEW_TEMPLATE ?? 'solicitud_resena',
  whatsappReactivationTemplate: process.env.WHATSAPP_REACTIVATION_TEMPLATE ?? 'reactivacion_cliente',
  whatsappTemplateLang: process.env.WHATSAPP_TEMPLATE_LANG ?? 'es_AR',
  // Cliente.phone se carga a mano (sin formato forzado, ver clients.schema.ts)
  // - se usa para anteponer el codigo de pais cuando el numero no lo trae.
  whatsappDefaultCountryCode: process.env.WHATSAPP_DEFAULT_COUNTRY_CODE ?? '54',
  // Respuestas entrantes (webhook de Meta, ver modules/whatsapp-webhook):
  // el verify token lo elegimos nosotros y se carga en la consola de Meta
  // para validar la URL (GET); el app secret firma cada POST (X-Hub-Signature-256).
  // Sin WHATSAPP_APP_SECRET el webhook rechaza todo POST (nunca se acepta un
  // mensaje sin firma verificada).
  whatsappVerifyToken: process.env.WHATSAPP_VERIFY_TOKEN,
  whatsappAppSecret: process.env.WHATSAPP_APP_SECRET,
  // Si la plantilla del recordatorio ya tiene los botones de respuesta rapida
  // 'Confirmo' / 'Cancelo' aprobados en Meta, activar para mandarlos con el id
  // del turno. Con false se manda la plantilla vieja y el cliente responde 1/2.
  whatsappReminderButtons: process.env.WHATSAPP_REMINDER_BUTTONS === 'true',
  // Plantilla (aprobada en Meta) del aviso de lista de espera: parametros
  // {{1}} nombre, {{2}} fecha y hora, {{3}} profesional, {{4}} link.
  whatsappWaitlistTemplate: process.env.WHATSAPP_WAITLIST_TEMPLATE ?? 'lista_espera_horario',
  // URL publica del frontend, para armar el link del aviso de lista de espera.
  frontendUrl: (process.env.FRONTEND_URL ?? (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',')[0].trim()).replace(/\/+$/, ''),
};
