import { Prisma } from '@prisma/client';
import type { AppointmentStatus, Discount } from '@prisma/client';
import { prisma, type Db } from '../../lib/prisma.js';
import { getTenantId } from '../../lib/tenantContext.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { findOrCreateClientByPhone } from '../clients/clients.service.js';
import { createCutFromAppointment } from '../cuts/cuts.service.js';
import { lockClientLimit } from '../discounts/discounts.clientLimit.js';
import { calculateDiscountAmount, resolveEligibleDiscount } from '../discounts/discounts.service.js';
import { getBusinessSettings } from '../business-settings/business-settings.service.js';
import { sendEmail } from '../../lib/notifications/emailProvider.js';
import { listHeldSlotTimes, offerFreedSlot } from '../waitlist/waitlist.service.js';
import { toDateFilter, type DateRangeQuery } from '../../utils/dateRange.js';
import { businessDateTime, dayOfWeekOf, formatBusinessDateLong } from '../../utils/businessTime.js';
import { gridTimes, overlaps, toInterval, MINUTE_MS, type Interval } from './appointments.slots.js';
import type { AuthUser } from '../../middleware/auth.js';
import type {
  CreateAppointmentInput,
  CreatePanelAppointmentInput,
  CreateWorkScheduleInput,
  RescheduleAppointmentInput,
  UpdateAppointmentStatusInput,
  UpdateSettingsInput,
  UpdateWorkScheduleInput,
} from './appointments.schema.js';

// Codigo de turno: 6 caracteres, alfabeto sin 0/O/1/I/L para que sea facil de
// leer/dictar por telefono o WhatsApp. Unico en base, con reintento en colision.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 6;
const MAX_CODE_ATTEMPTS = 5;

function generateCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function isUniqueConstraintError(
  error: unknown
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

interface AppointmentForNotification {
  id: string;
  code: string;
  scheduledAt: Date;
  client: { firstName: string; lastName: string; phone: string; email: string | null };
  barbero: { firstName: string; lastName: string };
  tipoCorte: { name: string };
}

const REMINDER_LEAD_MS = 6 * 60 * 60 * 1000;

function confirmationEmailHtml(appointment: AppointmentForNotification, businessName: string): string {
  const fecha = formatBusinessDateLong(appointment.scheduledAt);
  return `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <h2>${businessName}</h2>
      <p>Hola ${appointment.client.firstName}, tu turno quedó confirmado.</p>
      <ul>
        <li><strong>Fecha:</strong> ${fecha}</li>
        <li><strong>Con:</strong> ${appointment.barbero.firstName} ${appointment.barbero.lastName}</li>
        <li><strong>Servicio:</strong> ${appointment.tipoCorte.name}</li>
        <li><strong>Código de turno:</strong> ${appointment.code}</li>
      </ul>
      <p>Te vamos a escribir por WhatsApp unas horas antes como recordatorio.</p>
    </div>
  `;
}

// Confirmacion por mail (sincrona, best-effort) y recordatorio por WhatsApp
// (programado, ver ScheduledNotification + notifications/scheduler.service.ts
// para el disparo real 6hs antes). Ninguno de los dos debe poder tumbar la
// creacion/reprogramacion del turno: ambos absorben sus propios errores.
export const NotificationService = {
  async sendAppointmentConfirmation(appointment: AppointmentForNotification) {
    if (!appointment.client.email) return;
    try {
      const business = await getBusinessSettings();
      await sendEmail({
        to: appointment.client.email,
        subject: `Turno confirmado - ${business.name}`,
        html: confirmationEmailHtml(appointment, business.name),
      });
    } catch (error) {
      console.error('[NotificationService] No se pudo enviar el mail de confirmación', error);
    }
  },
  async scheduleAppointmentReminder(appointment: AppointmentForNotification) {
    const sendAt = new Date(appointment.scheduledAt.getTime() - REMINDER_LEAD_MS);
    if (sendAt <= new Date()) {
      // El turno es en menos de 6hs: no tiene sentido programar un
      // recordatorio que ya venceria al crearse.
      return;
    }
    try {
      await prisma.scheduledNotification.create({
        data: { appointmentId: appointment.id, channel: 'WHATSAPP', sendAt },
      });
    } catch (error) {
      console.error('[NotificationService] No se pudo programar el recordatorio de WhatsApp', error);
    }
  },
  async cancelPendingReminders(appointmentId: string) {
    try {
      await prisma.scheduledNotification.updateMany({
        where: { appointmentId, channel: 'WHATSAPP', status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
    } catch (error) {
      console.error('[NotificationService] No se pudieron cancelar los recordatorios pendientes', error);
    }
  },
};

// --- Configuracion global (slotMinutes) ---

async function getOrCreateSettings() {
  const tenantId = getTenantId();
  return prisma.appointmentSettings.upsert({
    where: { tenantId },
    update: {},
    create: { tenantId },
  });
}

export function getAppointmentSettings() {
  return getOrCreateSettings();
}

export function updateAppointmentSettings(input: UpdateSettingsInput) {
  const tenantId = getTenantId();
  return prisma.appointmentSettings.upsert({
    where: { tenantId },
    update: { slotMinutes: input.slotMinutes },
    create: { tenantId, slotMinutes: input.slotMinutes },
  });
}

// --- Horarios de atencion (WorkSchedule) ---

export function listWorkSchedules(barberoId?: string) {
  return prisma.workSchedule.findMany({
    where: barberoId ? { barberoId } : undefined,
    include: { barbero: { select: { id: true, firstName: true, lastName: true } } },
    orderBy: [{ barberoId: 'asc' }, { dayOfWeek: 'asc' }],
  });
}

async function getBarbero(barberoId: string) {
  const barbero = await prisma.user.findUnique({ where: { id: barberoId } });
  if (!barbero || !barbero.esBarbero || !barbero.active) {
    throw new NotFoundError('Barbero no encontrado');
  }
  return barbero;
}

export async function createWorkSchedule(input: CreateWorkScheduleInput) {
  await getBarbero(input.barberoId);

  try {
    return await prisma.workSchedule.create({ data: { ...input, tenantId: getTenantId() } });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Ya existe un horario cargado para ese barbero en ese día');
    }
    throw error;
  }
}

async function getWorkSchedule(id: string) {
  const schedule = await prisma.workSchedule.findUnique({ where: { id } });
  if (!schedule) {
    throw new NotFoundError('Horario no encontrado');
  }
  return schedule;
}

export async function updateWorkSchedule(id: string, input: UpdateWorkScheduleInput) {
  await getWorkSchedule(id);

  try {
    return await prisma.workSchedule.update({ where: { id }, data: input });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Ya existe un horario cargado para ese barbero en ese día');
    }
    throw error;
  }
}

export async function deleteWorkSchedule(id: string) {
  await getWorkSchedule(id);
  await prisma.workSchedule.delete({ where: { id } });
}

// --- Disponibilidad ---

const SLOT_TAKEN = 'Ese horario ya no está disponible, elegí otro';
const DAY_MS = 24 * 60 * MINUTE_MS;

// Turnos activos del barbero que pueden tocar [from, to). Se mira un dia hacia
// atras para incluir el que empezo antes y todavia no termino.
async function busyIntervals(db: Db, barberoId: string, from: Date, to: Date, excludeId?: string): Promise<Interval[]> {
  const appointments = await db.appointment.findMany({
    where: {
      barberoId,
      scheduledAt: { gt: new Date(from.getTime() - DAY_MS), lt: to },
      status: { not: 'CANCELLED' },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { scheduledAt: true, durationMinutes: true },
  });
  return appointments.map((a) => toInterval(a.scheduledAt, a.durationMinutes));
}

// Huecos ofrecidos por un aviso de lista de espera todavia vigente.
async function heldIntervals(barberoId: string, from: Date, to: Date, slotMinutes: number): Promise<Interval[]> {
  const held = await listHeldSlotTimes(barberoId, new Date(from.getTime() - DAY_MS), to);
  return [...held].map((time) => toInterval(new Date(time), slotMinutes));
}

interface WantedSlot {
  barberoId: string;
  scheduledAt: Date;
  durationMinutes: number;
  /** Turno que se esta moviendo o reactivando: no choca consigo mismo. */
  excludeId?: string;
}

async function assertSlotFree(db: Db, slot: WantedSlot) {
  const wanted = toInterval(slot.scheduledAt, slot.durationMinutes);
  const busy = await busyIntervals(db, slot.barberoId, slot.scheduledAt, new Date(wanted.end), slot.excludeId);
  if (busy.some((interval) => overlaps(interval, wanted))) {
    throw new ConflictError(SLOT_TAKEN);
  }
}

// Ejecuta write con la agenda del barbero bloqueada y el horario verificado. El
// indice unico de la base solo evita dos turnos a la MISMA hora; sin el bloqueo,
// dos reservas simultaneas a las 10:00 y 10:10 pasarian las dos el chequeo.
function withFreeSlot<T>(slot: WantedSlot, write: (tx: Db) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${slot.barberoId}))`;
    await assertSlotFree(tx, slot);
    return write(tx);
  });
}

// Disponibilidad PUBLICA: solo horarios futuros, sin los huecos reservados para
// quien recibio un aviso de lista de espera. El panel arma la suya en pantalla.
export async function getAvailableSlots(barberoId: string, date: string) {
  await getBarbero(barberoId);

  const dayOfWeek = dayOfWeekOf(date);
  const schedule = await prisma.workSchedule.findUnique({
    where: { barberoId_dayOfWeek: { barberoId, dayOfWeek } },
  });
  if (!schedule) {
    return [];
  }

  const settings = await getOrCreateSettings();
  const dayStart = businessDateTime(date, '00:00');
  const dayEnd = businessDateTime(date, '23:59');

  const busy = [
    ...(await busyIntervals(prisma, barberoId, dayStart, dayEnd)),
    ...(await heldIntervals(barberoId, dayStart, dayEnd, settings.slotMinutes)),
  ];
  const now = Date.now();

  return gridTimes(schedule.startTime, schedule.endTime, settings.slotMinutes).filter((time) => {
    const slot = toInterval(businessDateTime(date, time), settings.slotMinutes);
    return slot.start > now && !busy.some((interval) => overlaps(interval, slot));
  });
}

// --- Turnos ---

const APPOINTMENT_INCLUDE = {
  client: true,
  barbero: { select: { id: true, firstName: true, lastName: true } },
  tipoCorte: { select: { id: true, name: true } },
} satisfies Prisma.AppointmentInclude;

// Vinculo opcional con un pedido de merch ya confirmado (ver
// merch.service.ts / StorePage.tsx: "ver mercancia" antes de confirmar el
// turno). Es un vinculo best-effort - si el pedido ya no es valido (ya
// reclamado, no existe, no es de canal MERCH) no bloqueamos la creacion del
// turno por esto.
async function attachMerchSaleIfValid(merchSaleId: string, appointmentId: string) {
  await prisma.sale.updateMany({
    where: { id: merchSaleId, channel: 'MERCH', appointmentId: null },
    data: { appointmentId },
  });
}

// Aplica el cupon (scope MERCH/BOTH) al pedido de merch que ya existe (se
// creo en el checkout de la tienda, antes de este paso del wizard) -
// totalAmount queda con el descuento restado desde ya, pero usesCount no se
// incrementa aca: se difiere a merch.service.ts updateMerchOrderStatus en la
// transicion a DELIVERED, para no contabilizar pedidos que terminan
// CANCELLED (mismo criterio que TreasuryService.recordIncomeFromSale).
async function applyDiscountToMerchSale(tx: Db, discount: Discount, saleId: string): Promise<boolean> {
  const sale = await tx.sale.findFirst({
    where: { id: saleId, channel: 'MERCH', status: 'PENDING_PICKUP', discountId: null },
    include: { items: { include: { article: { select: { tipoProductoId: true } } } } },
  });
  if (!sale) {
    return false;
  }

  if (discount.minOrderAmount !== null && sale.totalAmount < discount.minOrderAmount) {
    return false;
  }

  const pricedItems = sale.items.map((item) => ({
    articleId: item.articleId,
    tipoProductoId: item.article.tipoProductoId,
    quantity: item.quantity,
    subtotal: item.subtotal,
  }));
  const discountAmount = calculateDiscountAmount(discount, pricedItems, sale.totalAmount);
  if (discountAmount <= 0) {
    return false;
  }

  await tx.sale.update({
    where: { id: sale.id },
    data: { discountId: discount.id, discountAmount, totalAmount: sale.totalAmount - discountAmount },
  });
  return true;
}

// Reserva el cupon para el turno (ver Appointment.discountId en el schema) y,
// si corresponde, lo aplica ya mismo al pedido de merch vinculado. Best-effort
// a proposito: un problema con el cupon nunca debe tirar abajo la reserva del
// turno (mismo espiritu que attachMerchSaleIfValid).
async function applyDiscountCode(
  appointment: { id: string; clientId: string },
  discountCode: string,
  merchSaleId: string | undefined
): Promise<{ corte: boolean; merch: boolean }> {
  try {
    const eligible = await resolveEligibleDiscount(discountCode);
    if (!eligible.ok) {
      return { corte: false, merch: false };
    }
    const { discount } = eligible;

    return await prisma.$transaction(async (tx) => {
      let corte = false;
      let merch = false;

      if (await lockClientLimit(tx, discount, appointment.clientId)) {
        return { corte, merch };
      }

      if (discount.scope === 'CORTES' || discount.scope === 'BOTH') {
        await tx.appointment.update({ where: { id: appointment.id }, data: { discountId: discount.id } });
        corte = true;
      }

      // Un cupon de MONTO FIJO con scope BOTH es un unico descuento, no uno por
      // categoria (ver discounts.service.ts validateDiscount, mismo criterio en
      // el preview): si ya quedo reservado para el corte, no se resta tambien
      // del pedido de merch - antes esto descontaba el monto completo dos
      // veces (ej. -$3500 en el corte y otra vez -$3500 en merch).
      const isFixedType = discount.type === 'FIXED_AMOUNT' || discount.type === 'ITEM_FIXED_AMOUNT';
      const fixedAmountConsumedByCorte = isFixedType && discount.scope === 'BOTH' && corte;

      if ((discount.scope === 'MERCH' || discount.scope === 'BOTH') && merchSaleId && !fixedAmountConsumedByCorte) {
        merch = await applyDiscountToMerchSale(tx, discount, merchSaleId);
      }

      return { corte, merch };
    });
  } catch (error) {
    console.error('[DiscountService] No se pudo aplicar el cupón al turno', error);
    return { corte: false, merch: false };
  }
}

// Validaciones compartidas por la reserva publica y la carga desde el panel:
// barbero activo, tipo de corte vigente, horario dentro de la disponibilidad y
// sin choque. Este chequeo corta antes de dar de alta al cliente; el definitivo
// se repite al guardar, con la agenda bloqueada (ver withFreeSlot).
// publicRules: la reserva web solo toma horarios futuros de la grilla que se
// ofrece; el equipo puede cargar un turno que ya empezo o fuera de grilla.
async function validateSlot(
  barberoId: string,
  tipoCorteId: string,
  date: string,
  time: string,
  opts: { ignoreHold?: boolean; publicRules?: boolean } = {}
) {
  await getBarbero(barberoId);

  const tipoCorte = await prisma.parameterItem.findUnique({ where: { id: tipoCorteId } });
  if (!tipoCorte || tipoCorte.deletedAt || !tipoCorte.active) {
    throw new NotFoundError('Tipo de corte no encontrado');
  }

  const dayOfWeek = dayOfWeekOf(date);
  const schedule = await prisma.workSchedule.findUnique({
    where: { barberoId_dayOfWeek: { barberoId, dayOfWeek } },
  });
  if (!schedule || time < schedule.startTime || time >= schedule.endTime) {
    throw new ConflictError('El horario elegido está fuera de la disponibilidad del barbero');
  }

  const scheduledAt = businessDateTime(date, time);
  const settings = await getOrCreateSettings();

  if (opts.publicRules && scheduledAt.getTime() <= Date.now()) {
    throw new ConflictError('Ese horario ya pasó, elegí otro');
  }
  if (!opts.ignoreHold) {
    if (
      opts.publicRules &&
      !gridTimes(schedule.startTime, schedule.endTime, settings.slotMinutes).includes(time)
    ) {
      throw new ConflictError(SLOT_TAKEN);
    }
    const wanted = toInterval(scheduledAt, settings.slotMinutes);
    const held = await heldIntervals(barberoId, scheduledAt, new Date(wanted.end), settings.slotMinutes);
    if (held.some((interval) => overlaps(interval, wanted))) {
      throw new ConflictError(SLOT_TAKEN);
    }
  }

  await assertSlotFree(prisma, { barberoId, scheduledAt, durationMinutes: settings.slotMinutes });

  return { scheduledAt, slotMinutes: settings.slotMinutes };
}

async function insertAppointment(params: {
  clientId: string;
  barberoId: string;
  tipoCorteId: string;
  scheduledAt: Date;
  slotMinutes: number;
  status: AppointmentStatus;
  notes?: string;
}) {
  let appointment = null;
  for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS && !appointment; attempt += 1) {
    try {
      appointment = await withFreeSlot(
        { barberoId: params.barberoId, scheduledAt: params.scheduledAt, durationMinutes: params.slotMinutes },
        (tx) =>
          tx.appointment.create({
            data: {
              tenantId: getTenantId(),
              code: generateCode(),
              clientId: params.clientId,
              barberoId: params.barberoId,
              tipoCorteId: params.tipoCorteId,
              notes: params.notes || undefined,
              scheduledAt: params.scheduledAt,
              durationMinutes: params.slotMinutes,
              status: params.status,
            },
            include: APPOINTMENT_INCLUDE,
          })
      );
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      const target = (error.meta?.target as string[] | undefined) ?? [];
      if (!target.includes('code')) {
        // Choco el constraint [barberoId, scheduledAt]: alguien reservo ese
        // horario en el instante entre el chequeo previo y este insert.
        throw new ConflictError(SLOT_TAKEN);
      }
      if (attempt === MAX_CODE_ATTEMPTS) {
        throw new ConflictError('No se pudo generar un código de turno único, intentá de nuevo');
      }
    }
  }

  if (!appointment) {
    throw new ConflictError('No se pudo crear el turno');
  }
  return appointment;
}

// ignoreHold: lo usa waitlist.booking.ts para que quien recibio el aviso pueda
// reservar el hueco que se le guardo (los demas lo ven ocupado).
export async function createAppointment(input: CreateAppointmentInput, opts: { ignoreHold?: boolean } = {}) {
  const { scheduledAt, slotMinutes } = await validateSlot(
    input.barberoId,
    input.tipoCorteId,
    input.date,
    input.time,
    { ...opts, publicRules: true }
  );

  const client = await findOrCreateClientByPhone({
    firstName: input.firstName,
    lastName: input.lastName,
    phone: input.phone,
    email: input.email,
  });

  const appointment = await insertAppointment({
    clientId: client.id,
    barberoId: input.barberoId,
    tipoCorteId: input.tipoCorteId,
    scheduledAt,
    slotMinutes,
    status: 'PENDING',
  });

  if (input.merchSaleId) {
    await attachMerchSaleIfValid(input.merchSaleId, appointment.id);
  }

  let discountApplied = { corte: false, merch: false };
  if (input.discountCode) {
    discountApplied = await applyDiscountCode(appointment, input.discountCode, input.merchSaleId);
  }

  await NotificationService.sendAppointmentConfirmation(appointment);
  await NotificationService.scheduleAppointmentReminder(appointment);

  return { ...appointment, discountApplied };
}

// Turno cargado por el equipo desde la agenda (cliente que llega o llama): nace
// CONFIRMED porque ya lo valido quien lo carga. El Barbero solo puede cargar
// turnos propios; Encargado/Dev eligen el barbero.
export async function createPanelAppointment(input: CreatePanelAppointmentInput, user: AuthUser) {
  const barberoId = user.role === 'BARBERO' ? user.id : input.barberoId;
  if (!barberoId) {
    throw new ConflictError('Elegí el barbero del turno');
  }
  if (user.role === 'BARBERO' && input.barberoId && input.barberoId !== user.id) {
    throw new ConflictError('Un barbero solo puede cargar sus propios turnos');
  }

  // El equipo puede cargar un turno sobre un hueco ofrecido (ignoreHold): si
  // alguien lo carga a mano gana, y el link del aviso responde que ya no esta.
  const { scheduledAt, slotMinutes } = await validateSlot(
    barberoId,
    input.tipoCorteId,
    input.date,
    input.time,
    { ignoreHold: true }
  );

  let clientId = input.clientId;
  if (clientId) {
    const existing = await prisma.client.findUnique({ where: { id: clientId } });
    if (!existing) {
      throw new NotFoundError('Cliente no encontrado');
    }
  } else {
    const client = await findOrCreateClientByPhone({
      firstName: input.firstName!,
      lastName: input.lastName!,
      phone: input.phone!,
      email: undefined,
    });
    clientId = client.id;
  }

  const appointment = await insertAppointment({
    clientId,
    barberoId,
    tipoCorteId: input.tipoCorteId,
    scheduledAt,
    slotMinutes,
    status: 'CONFIRMED',
    notes: input.notes,
  });

  await NotificationService.scheduleAppointmentReminder(appointment);

  return appointment;
}

export function listAppointments(user: AuthUser, range: DateRangeQuery = {}) {
  const scheduledAt = toDateFilter(range);
  return prisma.appointment.findMany({
    where: {
      ...(user.role === 'BARBERO' ? { barberoId: user.id } : {}),
      ...(scheduledAt ? { scheduledAt } : {}),
    },
    include: APPOINTMENT_INCLUDE,
    orderBy: { scheduledAt: 'desc' },
  });
}

async function getOwnedAppointment(id: string, user: AuthUser) {
  const appointment = await prisma.appointment.findUnique({ where: { id } });
  if (!appointment) {
    throw new NotFoundError('Turno no encontrado');
  }
  if (user.role === 'BARBERO' && appointment.barberoId !== user.id) {
    throw new NotFoundError('Turno no encontrado');
  }
  return appointment;
}

export async function updateAppointmentStatus(
  id: string,
  input: UpdateAppointmentStatusInput,
  user: AuthUser
) {
  const appointment = await getOwnedAppointment(id, user);
  let changedTipoCorte = false;

  // Reactivar un turno cancelado: el horario puede estar tomado. Se verifica
  // antes de cobrar para no dejar un corte hecho con el turno rechazado.
  const slot: WantedSlot = { ...freedSlotOf(appointment), excludeId: appointment.id };
  const reactivating = appointment.status === 'CANCELLED' && input.status !== 'CANCELLED';
  if (reactivating) {
    await assertSlotFree(prisma, slot);
  }

  if (input.tipoCorteId && input.tipoCorteId !== appointment.tipoCorteId) {
    const tipoCorte = await prisma.parameterItem.findUnique({ where: { id: input.tipoCorteId } });
    if (!tipoCorte || tipoCorte.deletedAt || !tipoCorte.active) {
      throw new NotFoundError('Tipo de corte no encontrado');
    }
    const alreadyCut = await prisma.cut.findUnique({ where: { appointmentId: appointment.id } });
    if (alreadyCut) {
      throw new ConflictError('El turno ya fue cobrado, no se puede cambiar el servicio');
    }
    await prisma.appointment.update({
      where: { id: appointment.id },
      data: { tipoCorteId: input.tipoCorteId },
    });
    changedTipoCorte = true;
  }

  // Completar un turno desde la Agenda tiene que generar el corte (y su
  // ingreso en Tesoreria) igual que completarlo desde Cortes vinculando el
  // turno del dia. Se crea ANTES de marcar COMPLETED: si falla (ej. el tipo de
  // corte no tiene precio) el turno no queda "completado" sin corte, y si el
  // servicio se habia cambiado para este cobro se restituye el original (si no,
  // un cobro rechazado dejaria el turno con un servicio que nadie confirmo).
  // createCutFromAppointment es idempotente (no duplica si ya existe).
  if (input.status === 'COMPLETED') {
    try {
      await createCutFromAppointment(appointment.id, input.paymentMethod, {
        tipAmount: input.tipAmount,
        tipPaymentMethod: input.tipPaymentMethod,
      });
    } catch (err) {
      if (changedTipoCorte) {
        await prisma.appointment.update({
          where: { id: appointment.id },
          data: { tipoCorteId: appointment.tipoCorteId },
        });
      }
      throw err;
    }
  }

  let updated;
  try {
    const save = (db: Db) =>
      db.appointment.update({
        where: { id: appointment.id },
        data: { status: input.status as AppointmentStatus },
        include: APPOINTMENT_INCLUDE,
      });
    updated = await (reactivating ? withFreeSlot(slot, save) : save(prisma));
  } catch (error) {
    // Reactivar un turno cancelado cuyo horario ya tomo otra persona.
    if (isUniqueConstraintError(error)) {
      throw new ConflictError('Ese horario ya fue tomado por otro turno');
    }
    throw error;
  }

  if (input.status === 'CANCELLED' && appointment.status !== 'CANCELLED') {
    await NotificationService.cancelPendingReminders(updated.id);
    await offerFreedSlot(freedSlotOf(appointment));
  }

  return updated;
}

// "No vino" / turno que ya no corresponde: se elimina (no se cancela) porque
// el unique [barberoId, scheduledAt] haria que un turno cancelado siga
// bloqueando ese horario para un walk-in o una reserva nueva. Un turno ya
// cobrado (con corte) no se puede eliminar: el corte se corrige desde Cortes.
export async function deleteAppointment(id: string, user: AuthUser) {
  const appointment = await getOwnedAppointment(id, user);

  const cut = await prisma.cut.findUnique({ where: { appointmentId: appointment.id } });
  if (cut) {
    throw new ConflictError('El turno ya fue cobrado, no se puede eliminar');
  }

  const wasActive = appointment.status !== 'CANCELLED';
  await prisma.$transaction([
    // Pedido de merch vinculado: queda como pedido suelto, no se pierde.
    prisma.sale.updateMany({ where: { appointmentId: appointment.id }, data: { appointmentId: null } }),
    // Los recordatorios programados se borran en cascada con el turno.
    prisma.appointment.delete({ where: { id: appointment.id } }),
  ]);

  if (wasActive) {
    await offerFreedSlot(freedSlotOf(appointment));
  }
}

export async function rescheduleAppointment(
  id: string,
  input: RescheduleAppointmentInput,
  user: AuthUser
) {
  const appointment = await getOwnedAppointment(id, user);

  // Cambiar de barbero: lo decide el encargado; un barbero no pasa sus turnos a otro.
  const barberoId = input.barberoId ?? appointment.barberoId;
  if (barberoId !== appointment.barberoId) {
    if (user.role === 'BARBERO') {
      throw new ConflictError('Un barbero no puede cambiar el barbero de un turno');
    }
    await getBarbero(barberoId);
  }

  const dayOfWeek = dayOfWeekOf(input.date);
  const schedule = await prisma.workSchedule.findUnique({
    where: { barberoId_dayOfWeek: { barberoId, dayOfWeek } },
  });
  if (!schedule || input.time < schedule.startTime || input.time >= schedule.endTime) {
    throw new ConflictError('El horario elegido está fuera de la disponibilidad del barbero');
  }

  const scheduledAt = businessDateTime(input.date, input.time);

  let updated;
  try {
    updated = await withFreeSlot(
      { barberoId, scheduledAt, durationMinutes: appointment.durationMinutes, excludeId: appointment.id },
      (tx) =>
        tx.appointment.update({
          where: { id: appointment.id },
          data: { scheduledAt, barberoId, status: 'PENDING' },
          include: APPOINTMENT_INCLUDE,
        })
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError(SLOT_TAKEN);
    }
    throw error;
  }

  // El recordatorio viejo (6hs antes del horario anterior) ya no aplica -
  // se cancela y se programa uno nuevo relativo al horario reprogramado.
  await NotificationService.cancelPendingReminders(updated.id);
  await NotificationService.scheduleAppointmentReminder(updated);

  // El horario anterior quedo libre (salvo que fuera un turno ya cancelado).
  if (appointment.status !== 'CANCELLED') {
    await offerFreedSlot(freedSlotOf(appointment));
  }

  return updated;
}

// Cambio de estado pedido por el propio cliente (respuesta al recordatorio de
// WhatsApp, ver whatsapp-webhook.service.ts): no hay usuario del panel, solo
// CONFIRMED o CANCELLED. Corre dentro del tenant del turno.
export async function changeStatusByClient(appointmentId: string, status: 'CONFIRMED' | 'CANCELLED') {
  const appointment = await prisma.appointment.findUnique({ where: { id: appointmentId } });
  if (!appointment) {
    throw new NotFoundError('Turno no encontrado');
  }

  const updated = await prisma.appointment.update({
    where: { id: appointment.id },
    data: { status },
    include: APPOINTMENT_INCLUDE,
  });

  if (status === 'CANCELLED') {
    await NotificationService.cancelPendingReminders(updated.id);
    await offerFreedSlot(freedSlotOf(appointment));
  }
  return updated;
}

function freedSlotOf(appointment: { barberoId: string; scheduledAt: Date; durationMinutes: number }) {
  return {
    barberoId: appointment.barberoId,
    scheduledAt: appointment.scheduledAt,
    durationMinutes: appointment.durationMinutes,
  };
}
