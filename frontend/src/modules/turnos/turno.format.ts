import { shiftIso } from '../../lib/format';
import type { Turno } from './turnos.types';

const LARGO = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const CORTO = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric' });

function aFecha(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** "Jueves 17 de diciembre" */
export function diaLargo(iso: string): string {
  return capitalizar(LARGO.format(aFecha(iso)));
}

/** "Hoy", "Mañana" o "Vie 18". */
export function etiquetaDia(iso: string, hoy: string): string {
  if (iso === hoy) return 'Hoy';
  if (iso === shiftIso(hoy, 1)) return 'Mañana';
  return capitalizar(CORTO.format(aFecha(iso)).replace('.', ''));
}

/** Hoy, mañana y los dos días siguientes: lo que se elige casi siempre. */
export function diasRapidos(hoy: string): string[] {
  return [0, 1, 2, 3].map((n) => shiftIso(hoy, n));
}

/** Cuándo, en una frase para un mensaje: "hoy", "mañana" o "el jueves 17". */
export function cuandoTexto(iso: string, hoy: string): string {
  if (iso === hoy) return 'hoy';
  if (iso === shiftIso(hoy, 1)) return 'mañana';
  return `el ${LARGO.format(aFecha(iso)).split(' de ')[0]}`;
}

// Mensajes de WhatsApp que se mandan a mano (el cliente los abre en su app y
// toca enviar: la app nunca manda nada sola).
export function mensajeConfirmacion(turno: Turno, negocio: string, hoy: string): string {
  return `Hola ${turno.clienteNombre}! Te confirmamos tu turno en ${negocio} ${cuandoTexto(turno.fecha, hoy)} a las ${turno.hora} con ${turno.barberoNombre.split(' ')[0]}. ¡Te esperamos!`;
}

export function mensajePedidoConfirmacion(turno: Turno, negocio: string, hoy: string): string {
  return `Hola ${turno.clienteNombre}! Te escribimos de ${negocio}: tenés turno ${cuandoTexto(turno.fecha, hoy)} a las ${turno.hora} con ${turno.barberoNombre.split(' ')[0]}. ¿Nos confirmás que venís?`;
}

export function nombreCompleto(turno: Turno): string {
  return `${turno.clienteNombre} ${turno.clienteApellido}`.trim();
}
