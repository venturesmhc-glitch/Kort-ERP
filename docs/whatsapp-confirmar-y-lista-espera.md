# Confirmar/cancelar por WhatsApp + lista de espera

## Qué hace

- **Recordatorio (6 h antes):** el cliente puede responder `1` = Confirmo / `2` = Cancelo, o tocar los botones
  "Confirmo" / "Cancelo" si la plantilla los tiene. Cancelar libera el horario.
- **Lista de espera:** en el sitio público, si no hay horario para el día elegido, se ofrece "Anotarme en lista de
  espera". Al liberarse un hueco compatible se avisa por WhatsApp al primero de la lista, con un link de un solo uso.
  Si no reserva en N minutos (Parametrizados, por defecto 30) pasa al siguiente.
- Se activa por negocio en **Parametrizados → Lista de espera** (viene desactivada). Pantalla: **Lista de espera** en el menú.

## Pasos manuales en Meta (no se pueden hacer desde el código)

1. **Webhook:** en la app de Meta → WhatsApp → Configuración, URL de callback
   `https://<backend>/api/webhooks/whatsapp`, token de verificación = `WHATSAPP_VERIFY_TOKEN`, y suscribir el campo
   `messages`. Cargar el *App Secret* en `WHATSAPP_APP_SECRET` (sin él, el backend rechaza todo POST).
2. **Plantilla del recordatorio** (`WHATSAPP_REMINDER_TEMPLATE`): texto sugerido, mismas 4 variables de siempre:

   > Hola {{1}}, te recordamos tu turno el {{2}} con {{3}} (código {{4}}). Respondé 1 para confirmar o 2 para cancelar.

   Agregar dos botones de **respuesta rápida**: "Confirmo" y "Cancelo" (en ese orden). Cuando Meta la apruebe
   (hasta ~24 h), poner `WHATSAPP_REMINDER_BUTTONS=true`. Mientras tanto el flujo funciona respondiendo `1` / `2`.
3. **Plantilla del aviso de lista de espera** (`WHATSAPP_WAITLIST_TEMPLATE`, por defecto `lista_espera_horario`),
   4 variables, sin botones:

   > Hola {{1}}, se liberó un turno: {{2}} con {{3}}. Reservalo acá antes de que se lo ofrezcamos a otra persona: {{4}}

## Cómo se identifica el turno

- **Botón:** el payload lleva el id del turno (`CONFIRM:<id>` / `CANCEL:<id>`): no hay ambigüedad aunque el mismo
  teléfono tenga turnos en otro negocio.
- **Texto `1`/`2`:** solo actúa si a ese número se le mandó un recordatorio en las últimas 24 h y hay **un único**
  turno próximo. Con más de uno responde pidiendo usar los botones. Un número sin recordatorio reciente se ignora.
- Una respuesta posterior a la hora del turno no lo modifica.

## Cambio en la base: el horario cancelado ahora se libera de verdad

`appointments` tenía un único `[barberoId, scheduledAt]` que seguía bloqueando el horario de un turno `CANCELLED`
(la disponibilidad lo mostraba libre pero reservarlo fallaba). La migración `20261218120000_appointment_slot_partial_unique`
lo reemplaza por un **índice único parcial** (`WHERE status <> 'CANCELLED'`), creado a mano porque Prisma no sabe
expresar índices parciales. Si `prisma migrate dev` detecta drift sobre ese índice, es esperable: no lo borres.

## Límites conocidos

- Hoy todos los servicios duran lo mismo (`AppointmentSettings.slotMinutes`). El chequeo "el servicio entra en el hueco"
  ya está implementado y usará `metadata.durationMinutes` del servicio si algún día se carga.
- Un aviso vencido (`EXPIRED`) no vuelve a la lista: la persona puede anotarse de nuevo.
