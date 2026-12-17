import type { ReactNode } from 'react';
import { formatCurrency } from '../../lib/format';
import type { AppUser } from '../users/users.types';
import type { Turno } from './turnos.types';
import type { EnSilla, HuecoFila } from './agenda.groups';
import { BarberoAvatar } from './BarberoAvatar';
import { barberoInicial } from '../../lib/barberoColors';

export interface FilaCtx {
  colores: Map<string, string>;
  barberos: Map<string, AppUser>;
  precioDe: (turno: Turno) => number | undefined;
  // Turno con una accion en curso (se deshabilitan sus botones).
  ocupadoId: string | null;
}

function primerNombre(turno: Turno, ctx: FilaCtx): string {
  return ctx.barberos.get(turno.barberoId)?.firstName ?? turno.barberoNombre.split(' ')[0];
}

function avatarDe(turno: Turno, ctx: FilaCtx, inverso = false) {
  return (
    <BarberoAvatar
      inicial={barberoInicial(primerNombre(turno, ctx))}
      color={ctx.colores.get(turno.barberoId) ?? 'var(--barber-1)'}
      inverso={inverso}
    />
  );
}

function cobrarLabel(precio?: number) {
  return precio ? `Cobrar ${formatCurrency(precio)}` : 'Cobrar';
}

// --- En silla ---------------------------------------------------------------

interface FilaEnSillaProps {
  item: EnSilla;
  ctx: FilaCtx;
  onAbrir: (turno: Turno) => void;
  onCobrar: (turno: Turno) => void;
}

export function FilaEnSilla({ item, ctx, onAbrir, onCobrar }: FilaEnSillaProps) {
  const { turno } = item;
  return (
    <div className="agd-row agd-row--silla">
      <button type="button" className="agd-row-main" onClick={() => onAbrir(turno)}>
        <span className="agd-time agd-time--lg">{turno.hora}</span>
        {avatarDe(turno, ctx, true)}
        <span className="agd-who">
          <span className="agd-name agd-name--lg">
            {turno.clienteNombre} {turno.clienteApellido}
          </span>
          <span className="agd-sub">
            {turno.tipoCorteNombre} · con {primerNombre(turno, ctx)}
          </span>
        </span>
        <span className="agd-progress">
          <span className="agd-sub">Quedan {item.restanMin} min</span>
          <span
            className="agd-progress-track"
            role="progressbar"
            aria-label="Avance del turno"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(item.progresoPct)}
          >
            <span style={{ width: `${item.progresoPct}%` }} />
          </span>
        </span>
      </button>
      <button
        type="button"
        className="agd-btn agd-btn--accent"
        disabled={ctx.ocupadoId === turno.id}
        onClick={() => onCobrar(turno)}
      >
        {cobrarLabel(ctx.precioDe(turno))}
      </button>
    </div>
  );
}

// --- Fila de turno (proximos) ----------------------------------------------

interface FilaTurnoProps {
  turno: Turno;
  ctx: FilaCtx;
  onAbrir: (turno: Turno) => void;
  onConfirmar: (turno: Turno) => void;
}

export function FilaTurno({ turno, ctx, onAbrir, onConfirmar }: FilaTurnoProps) {
  const sinConfirmar = turno.estado === 'pendiente';
  return (
    <div className={`agd-row${sinConfirmar ? ' agd-row--pendiente' : ' agd-row--confirmado'}`}>
      <button type="button" className="agd-row-main" onClick={() => onAbrir(turno)}>
        <span className="agd-time">{turno.hora}</span>
        {avatarDe(turno, ctx)}
        <span className="agd-who">
          <span className="agd-name">
            {turno.clienteNombre} {turno.clienteApellido}
          </span>
          <span className="agd-sub">
            {turno.tipoCorteNombre} · con {primerNombre(turno, ctx)}
          </span>
        </span>
        {/* El estado va siempre con texto, no solo con color. */}
        <span className={`agd-chip${sinConfirmar ? ' agd-chip--pendiente' : ''}`}>
          {sinConfirmar ? 'Sin confirmar' : 'Confirmado'}
        </span>
      </button>
      {sinConfirmar ? (
        <button
          type="button"
          className="agd-btn agd-btn--primary"
          disabled={ctx.ocupadoId === turno.id}
          onClick={() => onConfirmar(turno)}
        >
          Confirmar
        </button>
      ) : (
        <span aria-hidden="true" />
      )}
    </div>
  );
}

// --- Atrasado (paso la hora y sigue abierto) --------------------------------

interface FilaAtrasadoProps {
  turno: Turno;
  ctx: FilaCtx;
  onAbrir: (turno: Turno) => void;
  onCobrar: (turno: Turno) => void;
  onNoVino: (turno: Turno) => void;
}

export function FilaAtrasado({ turno, ctx, onAbrir, onCobrar, onNoVino }: FilaAtrasadoProps) {
  const ocupado = ctx.ocupadoId === turno.id;
  return (
    <div className="agd-row agd-row--atrasado">
      <button type="button" className="agd-row-main" onClick={() => onAbrir(turno)}>
        <span className="agd-time">{turno.hora}</span>
        {avatarDe(turno, ctx)}
        <span className="agd-who">
          <span className="agd-name">
            {turno.clienteNombre} {turno.clienteApellido}
          </span>
          <span className="agd-sub">
            {turno.tipoCorteNombre} · con {primerNombre(turno, ctx)}
          </span>
        </span>
        <span className="agd-chip agd-chip--atrasado">Sin cobrar</span>
      </button>
      <span className="agd-actions">
        <button type="button" className="agd-btn agd-btn--accent" disabled={ocupado} onClick={() => onCobrar(turno)}>
          Cobrar
        </button>
        <button type="button" className="agd-btn" disabled={ocupado} onClick={() => onNoVino(turno)}>
          No vino
        </button>
      </span>
    </div>
  );
}

// --- Hueco libre -------------------------------------------------------------

const NUMEROS = ['', 'Un', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis'];

interface FilaHuecoProps {
  fila: HuecoFila;
  ctx: FilaCtx;
  slotMinutos: number;
  // Con varios barberos libres no se fija ninguno: se carga como "Cualquiera".
  onCargar: (barberoId: string | undefined, hora: string) => void;
}

export function FilaHueco({ fila, ctx, slotMinutos, onCargar }: FilaHuecoProps) {
  const nombres = fila.barberoIds.map((id) => ctx.barberos.get(id)?.firstName ?? 'Barbero');
  const titulo =
    nombres.length === 1
      ? `${nombres[0]} está libre`
      : nombres.length <= 3
        ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]} libres`
        : `${nombres.length} barberos libres`;
  const detalle =
    nombres.length === 1
      ? `Desde las ${fila.hora} · ${slotMinutos} min`
      : `${NUMEROS[nombres.length] ?? nombres.length} huecos de ${slotMinutos} min`;
  return (
    <button
      type="button"
      className="agd-row agd-row--hueco"
      onClick={() => onCargar(fila.barberoIds.length === 1 ? fila.barberoIds[0] : undefined, fila.hora)}
    >
      <span className="agd-row-main agd-row-main--static">
        <span className="agd-time">{fila.hora}</span>
        <span className="agd-avatar agd-avatar--hueco" aria-hidden="true">
          +
        </span>
        <span className="agd-who">
          <span className="agd-name">{titulo}</span>
          <span className="agd-sub">{detalle}</span>
        </span>
        <span />
      </span>
      <span className="agd-btn agd-btn--ghost">Cargar turno</span>
    </button>
  );
}

// --- Acordeon y titulos -------------------------------------------------------

interface AcordeonProps {
  id: string;
  titulo: string;
  derecha?: ReactNode;
  abierto: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export function Acordeon({ id, titulo, derecha, abierto, onToggle, children }: AcordeonProps) {
  return (
    <div className="agd-accordion">
      <button
        type="button"
        className="agd-accordion-head"
        aria-expanded={abierto}
        aria-controls={id}
        onClick={onToggle}
      >
        <svg className="agd-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span className="agd-accordion-title">{titulo}</span>
        {derecha && <span className="agd-mono">{derecha}</span>}
      </button>
      {abierto && (
        <div id={id} className="agd-accordion-body">
          {children}
        </div>
      )}
    </div>
  );
}

export function TituloSeccion({ children, ahora }: { children: ReactNode; ahora?: string }) {
  return (
    <div className="agd-section-title">
      {ahora && <span className="agd-now-pill">{ahora}</span>}
      <span className="agd-eyebrow">{children}</span>
      <span className={`agd-rule${ahora ? ' agd-rule--now' : ''}`} />
    </div>
  );
}
