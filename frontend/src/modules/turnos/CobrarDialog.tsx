import { useState } from 'react';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { Dialog } from '../../components/Dialog';
import { MetodoPagoChips } from '../../components/MetodoPagoChips';
import { PropinaField } from '../../components/PropinaField';
import { formatCurrency } from '../../lib/format';
import { getLastMetodoPago, rememberMetodoPago, type MetodoPago } from '../../lib/metodoPago';
import type { CobroExtra } from './turnos.api';
import { nombreCompleto } from './turno.format';
import type { Turno } from './turnos.types';

interface CobrarDialogProps {
  turno: Turno;
  tiposCorte: CatalogItem[];
  onClose: () => void;
  onCobrar: (turno: Turno, cobro: CobroExtra) => Promise<void> | void;
}

// Cobrar: el precio del servicio ya viene cargado, asi que el caso comun es
// un toque en "Confirmar cobro". El servicio se puede cambiar si se hizo otra
// cosa (corte + barba) y, en efectivo, se calcula el vuelto.
export function CobrarDialog({ turno, tiposCorte, onClose, onCobrar }: CobrarDialogProps) {
  const [tipoCorteId, setTipoCorteId] = useState(turno.tipoCorteId);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>(getLastMetodoPago);
  const [recibe, setRecibe] = useState('');
  const [propina, setPropina] = useState(0);
  const [propinaMetodoElegido, setPropinaMetodoElegido] = useState<MetodoPago | null>(null);
  const [cambiando, setCambiando] = useState(false);
  const [busy, setBusy] = useState(false);

  const tipo = tiposCorte.find((t) => t.id === tipoCorteId);
  const total = tipo?.precio ?? 0;
  const sinPrecio = !tipo?.precio;
  const recibido = Number(recibe.replace(/\D/g, '')) || 0;
  const vuelto = recibido - total;

  async function confirmar() {
    if (busy || sinPrecio) return;
    setBusy(true);
    rememberMetodoPago(metodoPago);
    try {
      await onCobrar(turno, {
        tipoCorteId: tipoCorteId !== turno.tipoCorteId ? tipoCorteId : undefined,
        metodoPago,
        propina,
        propinaMetodo: propinaMetodoElegido ?? metodoPago,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog label="Cobrar turno" variant="modal" width={580} onClose={onClose} className="dialog--stack">
      <div className="dr-header">
        <div>
          <span className="agd-eyebrow">COBRAR</span>
          <h2 className="dr-title">{nombreCompleto(turno)}</h2>
        </div>
        <button type="button" className="dr-close" onClick={onClose} aria-label="Cerrar">
          ×
        </button>
      </div>

      <div className="dr-body">
        <div className="cobro-line">
          <div className="cobro-line-main">
            <strong>{tipo?.nombre ?? turno.tipoCorteNombre}</strong>
            <span className="text-muted">
              {turno.hora} · con {turno.barberoNombre.split(' ')[0]}
            </span>
          </div>
          <span className="agd-mono cobro-line-price">{total ? formatCurrency(total) : 'Sin precio'}</span>
        </div>

        {cambiando ? (
          <div className="dr-field">
            <span className="dr-label">Servicio realizado</span>
            <div className="tp-chips" role="group" aria-label="Servicio realizado">
              {tiposCorte.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={tipoCorteId === t.id}
                  className={`tp-chip${tipoCorteId === t.id ? ' active' : ''}`}
                  onClick={() => {
                    setTipoCorteId(t.id);
                    setCambiando(false);
                  }}
                >
                  {t.nombre}
                  {t.precio ? <span className="tp-chip-price">{formatCurrency(t.precio)}</span> : null}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button type="button" className="dr-link" onClick={() => setCambiando(true)}>
            Se hizo otro servicio
          </button>
        )}

        <MetodoPagoChips value={metodoPago} onChange={setMetodoPago} />

        <PropinaField
          amount={propina}
          onAmountChange={setPropina}
          method={propinaMetodoElegido ?? metodoPago}
          onMethodChange={setPropinaMetodoElegido}
        />

        {metodoPago === 'CASH' && !sinPrecio && (
          <div className="cobro-cash">
            <label className="cobro-cash-field">
              <span className="dr-label">Recibe</span>
              <input
                inputMode="numeric"
                className="dr-input agd-mono"
                placeholder={formatCurrency(total)}
                value={recibe}
                onChange={(event) => setRecibe(event.target.value)}
              />
            </label>
            <div className="cobro-cash-field">
              <span className="dr-label">Vuelto</span>
              <span className="cobro-vuelto agd-mono" aria-live="polite">
                {recibido === 0 ? '—' : vuelto >= 0 ? formatCurrency(vuelto) : `Faltan ${formatCurrency(-vuelto)}`}
              </span>
            </div>
          </div>
        )}

        {sinPrecio && (
          <p className="cobro-warning" role="alert">
            Este servicio no tiene precio cargado. Cargalo en Cortes, pestaña Tipos de corte, para poder cobrar.
          </p>
        )}
      </div>

      <div className="dr-footer">
        <div className="dr-summary">
          <span className="dr-summary-text">Total</span>
          <strong className="cobro-total agd-mono">{formatCurrency(total)}</strong>
        </div>
        <button type="button" className="dr-btn dr-btn--accent" disabled={busy || sinPrecio} onClick={confirmar} data-autofocus>
          {busy ? 'Guardando...' : `Confirmar cobro · ${formatCurrency(total)}`}
        </button>
      </div>
    </Dialog>
  );
}
