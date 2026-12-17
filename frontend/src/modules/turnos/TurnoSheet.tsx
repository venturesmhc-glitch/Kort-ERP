import { useState } from 'react';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { TURNO_ESTADO_LABELS, type Turno } from './turnos.types';
import { formatCurrency, formatDate } from '../../lib/format';
import { getLastMetodoPago, rememberMetodoPago, type MetodoPago } from '../../lib/metodoPago';
import { MetodoPagoChips } from '../../components/MetodoPagoChips';
import type { CobroExtra } from './turnos.api';

interface TurnoSheetProps {
  turno: Turno;
  tiposCorte: CatalogItem[];
  onClose: () => void;
  onConfirmar: (turno: Turno) => Promise<void>;
  onCobrar: (turno: Turno, cobro?: CobroExtra) => Promise<void>;
  onEliminar: (turno: Turno) => Promise<void>;
}

// Hoja del turno: pensada para el momento de atender. Servicio ajustable con un
// toque (ej. el cliente pidio corte y se hizo corte + barba), "Cobrar" registra
// el corte, y "No vino" elimina el turno (libera el horario). Sin estados
// sueltos para elegir: cada accion es una cosa concreta.
export function TurnoSheet({ turno, tiposCorte, onClose, onConfirmar, onCobrar, onEliminar }: TurnoSheetProps) {
  const [tipoCorteId, setTipoCorteId] = useState(turno.tipoCorteId);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>(getLastMetodoPago);
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false);
  const [busy, setBusy] = useState(false);

  const abierto = turno.estado === 'pendiente' || turno.estado === 'confirmado';
  const precio = tiposCorte.find((t) => t.id === tipoCorteId)?.precio;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="sheet quick-turno" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <span className="sidebar-account-name">
            {turno.clienteNombre} {turno.clienteApellido}
          </span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </div>

        <div className="turno-sheet-meta text-muted">
          {formatDate(turno.fecha)} · {turno.hora} · {turno.barberoNombre}
          <br />
          {turno.clienteTelefono} · <span className="font-mono">{turno.codigo}</span>
          {!abierto && ` · ${TURNO_ESTADO_LABELS[turno.estado]}`}
        </div>

        {abierto ? (
          <>
            <div className="quick-field">
              <label>Servicio</label>
              <div className="quick-chips">
                {tiposCorte.map((tipo) => (
                  <button
                    key={tipo.id}
                    type="button"
                    className={`quick-chip${tipoCorteId === tipo.id ? ' active' : ''}`}
                    onClick={() => setTipoCorteId(tipo.id)}
                  >
                    {tipo.nombre}
                    {tipo.precio ? <span className="quick-chip-price"> {formatCurrency(tipo.precio)}</span> : null}
                  </button>
                ))}
              </div>
              {tipoCorteId !== turno.tipoCorteId && (
                <span className="text-muted">Reservado: {turno.tipoCorteNombre}</span>
              )}
            </div>

            <MetodoPagoChips value={metodoPago} onChange={setMetodoPago} />

            <button
              type="button"
              className="button-primary button-block"
              disabled={busy}
              onClick={() => {
                rememberMetodoPago(metodoPago);
                return run(() =>
                  onCobrar(turno, {
                    tipoCorteId: tipoCorteId !== turno.tipoCorteId ? tipoCorteId : undefined,
                    metodoPago,
                  })
                );
              }}
            >
              {busy ? 'Guardando...' : `Cobrar${precio ? ` · ${formatCurrency(precio)}` : ''}`}
            </button>

            {turno.estado === 'pendiente' && (
              <button
                type="button"
                className="button-secondary button-block"
                disabled={busy}
                onClick={() => run(() => onConfirmar(turno))}
              >
                Confirmar turno
              </button>
            )}

            {confirmandoEliminar ? (
              <div className="turno-sheet-delete">
                <span>¿Eliminar este turno? Se libera el horario.</span>
                <button type="button" className="turno-sheet-danger" disabled={busy} onClick={() => run(() => onEliminar(turno))}>
                  Si, no vino
                </button>
                <button type="button" className="client-picker-link" onClick={() => setConfirmandoEliminar(false)}>
                  Volver
                </button>
              </div>
            ) : (
              <button type="button" className="turno-sheet-danger-link" onClick={() => setConfirmandoEliminar(true)}>
                No vino / eliminar turno
              </button>
            )}
          </>
        ) : (
          <span className="text-muted">
            {turno.tipoCorteNombre}
            {turno.estado === 'completado' ? ' · ya cobrado' : ''}
          </span>
        )}
      </div>
    </div>
  );
}
