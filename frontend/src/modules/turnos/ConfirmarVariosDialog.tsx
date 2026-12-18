import { useMemo, useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { whatsappLink } from '../../lib/whatsapp';
import { mensajeConfirmacion, mensajePedidoConfirmacion, nombreCompleto } from './turno.format';
import type { Turno } from './turnos.types';

interface ConfirmarVariosDialogProps {
  turnos: Turno[];
  negocio: string;
  hoy: string;
  // 'confirmar': elegir, confirmar y (opcional) avisar. 'avisar': solo pedir confirmacion por WhatsApp.
  modo: 'confirmar' | 'avisar';
  onConfirmar: (ids: string[]) => Promise<void>;
  onClose: () => void;
}

// Confirmar varios turnos de una: se tildan los que corresponden y se confirma
// (con o sin aviso). Los avisos se mandan de a uno, abriendo WhatsApp con el
// mensaje ya escrito: la app nunca manda nada sola.
export function ConfirmarVariosDialog({ turnos, negocio, hoy, modo, onConfirmar, onClose }: ConfirmarVariosDialogProps) {
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set(turnos.map((t) => t.id)));
  const [paso, setPaso] = useState<'elegir' | 'avisar'>(modo === 'avisar' ? 'avisar' : 'elegir');
  const [aConfirmar, setAConfirmar] = useState<Turno[]>(modo === 'avisar' ? turnos : []);
  const [avisados, setAvisados] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const lista = useMemo(() => turnos.filter((t) => elegidos.has(t.id)), [turnos, elegidos]);
  const mensaje = modo === 'avisar' ? mensajePedidoConfirmacion : mensajeConfirmacion;
  const ejemplo = lista[0] ?? turnos[0];

  function alternar(id: string) {
    setElegidos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function confirmar(avisar: boolean) {
    if (busy || lista.length === 0) return;
    setBusy(true);
    try {
      await onConfirmar(lista.map((t) => t.id));
      if (avisar) {
        setAConfirmar(lista);
        setPaso('avisar');
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      label={paso === 'avisar' ? 'Avisar por WhatsApp' : 'Confirmar turnos'}
      variant="modal"
      width={680}
      onClose={onClose}
      className="dialog--stack"
    >
      <div className="dr-header">
        <div>
          <span className="agd-eyebrow">{paso === 'avisar' ? 'AVISAR POR WHATSAPP' : 'CONFIRMAR TURNOS'}</span>
          <h2 className="dr-title">
            {paso === 'avisar' ? 'Avisá a cada cliente' : `${turnos.length} turnos sin confirmar`}
          </h2>
        </div>
        <button type="button" className="dr-close" onClick={onClose} aria-label="Cerrar">
          ×
        </button>
      </div>

      {paso === 'elegir' ? (
        <>
          <div className="dr-body">
            <ul className="cv-list">
              {turnos.map((turno) => (
                <li key={turno.id}>
                  <label className="cv-item">
                    <input type="checkbox" checked={elegidos.has(turno.id)} onChange={() => alternar(turno.id)} />
                    <span className="agd-time">{turno.hora}</span>
                    <span className="cv-item-who">
                      <strong>{nombreCompleto(turno)}</strong>
                      <span className="text-muted">
                        {turno.tipoCorteNombre} · con {turno.barberoNombre.split(' ')[0]}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {ejemplo && (
              <div className="cv-sample">
                <span className="dr-label">Así le llega el mensaje</span>
                <p>{mensaje(ejemplo, negocio, hoy)}</p>
              </div>
            )}
          </div>
          <div className="dr-footer dr-footer--row">
            <button type="button" className="dr-btn dr-btn--ghost" disabled={busy || lista.length === 0} onClick={() => confirmar(false)}>
              Solo confirmar {lista.length}
            </button>
            <button type="button" className="dr-btn dr-btn--primary" disabled={busy || lista.length === 0} onClick={() => confirmar(true)}>
              {busy ? 'Confirmando...' : 'Confirmar y avisar por WhatsApp'}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="dr-body">
            {modo === 'confirmar' && <p className="text-muted">Listo, quedaron confirmados. Avisales de a uno:</p>}
            <ul className="cv-list">
              {aConfirmar.map((turno) => {
                const hecho = avisados.has(turno.id);
                return (
                  <li key={turno.id} className="cv-item cv-item--aviso">
                    <span className="agd-time">{turno.hora}</span>
                    <span className="cv-item-who">
                      <strong>{nombreCompleto(turno)}</strong>
                      <span className="text-muted">{turno.clienteTelefono}</span>
                    </span>
                    <a
                      className={`agd-btn ${hecho ? 'agd-btn--ghost' : 'agd-btn--primary'}`}
                      href={whatsappLink(turno.clienteTelefono, mensaje(turno, negocio, hoy))}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setAvisados((prev) => new Set(prev).add(turno.id))}
                    >
                      {hecho ? 'Avisado ✓' : 'Avisar'}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="dr-footer dr-footer--row">
            <button type="button" className="dr-btn dr-btn--primary" onClick={onClose}>
              Listo
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
