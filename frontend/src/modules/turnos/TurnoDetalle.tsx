import { useEffect, useMemo, useState } from 'react';
import type { AppUser } from '../users/users.types';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { listClientVisitsRequest, type ClientVisit } from '../clients/clients.api';
import { useBusinessSettings } from '../business-settings/BusinessSettingsContext';
import { reprogramarTurnoRequest } from './turnos.api';
import { slotsDelDia } from './agenda.slots';
import { DiaChips, HoraChips } from './TurnoPickers';
import { diaLargo, mensajeConfirmacion, mensajePedidoConfirmacion, nombreCompleto } from './turno.format';
import type { Horario, Turno } from './turnos.types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/toast/ToastProvider';
import { toErrorMessage } from '../../components/AsyncState';
import { formatCurrency } from '../../lib/format';
import { whatsappLink } from '../../lib/whatsapp';

interface TurnoDetalleProps {
  turno: Turno;
  barberos: AppUser[];
  horarios: Horario[];
  turnos: Turno[];
  slotMinutos: number;
  tiposCorte: CatalogItem[];
  hoy: string;
  ahoraMin: number;
  // El Barbero no puede pasar sus turnos a otro.
  puedeCambiarBarbero: boolean;
  onClose: () => void;
  onConfirmar: (turno: Turno) => Promise<void> | void;
  onCobrar: (turno: Turno) => void;
  onEliminar: (turno: Turno) => Promise<void> | void;
  onActualizado: (turno: Turno) => void;
}

type Vista = 'detalle' | 'reprogramar' | 'barbero';
type Confirmacion = 'no-vino' | 'cancelar' | null;

const ESTADO_CHIP: Record<Turno['estado'], string> = {
  pendiente: 'Sin confirmar',
  confirmado: 'Confirmado',
  completado: 'Cobrado',
  cancelado: 'Cancelado',
};

// "Casi siempre con X": el barbero que se repite en las ultimas visitas.
function barberoHabitual(visitas: ClientVisit[]): string | null {
  if (visitas.length < 2) return null;
  const cuenta = new Map<string, { nombre: string; n: number }>();
  for (const v of visitas) {
    const actual = cuenta.get(v.barberoId) ?? { nombre: v.barberoNombre, n: 0 };
    actual.n += 1;
    cuenta.set(v.barberoId, actual);
  }
  const top = [...cuenta.values()].sort((a, b) => b.n - a.n)[0];
  return top.n >= 2 && top.n / visitas.length >= 0.66 ? top.nombre : null;
}

const FECHA_CORTA = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' });

// Detalle del turno (drawer en escritorio, hoja inferior en celular): lo que
// hay que saber del turno y las acciones, sin salir de la agenda.
export function TurnoDetalle({
  turno,
  barberos,
  horarios,
  turnos,
  slotMinutos,
  tiposCorte,
  hoy,
  ahoraMin,
  puedeCambiarBarbero,
  onClose,
  onConfirmar,
  onCobrar,
  onEliminar,
  onActualizado,
}: TurnoDetalleProps) {
  const toast = useToast();
  const { settings } = useBusinessSettings();
  const [vista, setVista] = useState<Vista>('detalle');
  const [confirmacion, setConfirmacion] = useState<Confirmacion>(null);
  const [visitas, setVisitas] = useState<ClientVisit[] | null>(null);
  const [busy, setBusy] = useState(false);

  const abierto = turno.estado === 'pendiente' || turno.estado === 'confirmado';
  const precio = tiposCorte.find((t) => t.id === turno.tipoCorteId)?.precio;

  useEffect(() => {
    if (!turno.clienteId) return;
    let cancelado = false;
    listClientVisitsRequest(turno.clienteId, 3)
      .then((data) => !cancelado && setVisitas(data))
      .catch(() => !cancelado && setVisitas([]));
    return () => {
      cancelado = true;
    };
  }, [turno.clienteId]);

  async function run(accion: () => Promise<unknown> | void) {
    if (busy) return;
    setBusy(true);
    try {
      await accion();
    } finally {
      setBusy(false);
    }
  }

  const habitual = visitas ? barberoHabitual(visitas) : null;
  const mensaje =
    turno.estado === 'pendiente'
      ? mensajePedidoConfirmacion(turno, settings.name, hoy)
      : mensajeConfirmacion(turno, settings.name, hoy);

  return (
    <>
      <Dialog
        label={`Turno de ${nombreCompleto(turno)}`}
        variant="drawer"
        width={460}
        className="dialog--stack"
        onClose={onClose}
      >
        {vista === 'detalle' && (
          <>
            <div className="dr-header">
              <div className="dr-header-main">
                <span className="agd-eyebrow">TURNO · {turno.codigo}</span>
                <h2 className="dr-title">{nombreCompleto(turno)}</h2>
                <span className={`agd-chip${turno.estado === 'pendiente' ? ' agd-chip--pendiente' : ''}`}>
                  {ESTADO_CHIP[turno.estado]}
                </span>
              </div>
              <button type="button" className="dr-close" onClick={onClose} aria-label="Cerrar">
                ×
              </button>
            </div>

            <div className="dr-body">
              <dl className="det-grid">
                <div>
                  <dt>Cuándo</dt>
                  <dd>
                    {diaLargo(turno.fecha)} · <span className="agd-mono">{turno.hora}</span>
                  </dd>
                </div>
                <div>
                  <dt>Barbero</dt>
                  <dd>{turno.barberoNombre}</dd>
                </div>
                <div>
                  <dt>Servicio</dt>
                  <dd>{turno.tipoCorteNombre}</dd>
                </div>
                <div>
                  <dt>Precio</dt>
                  <dd className="agd-mono">{precio ? formatCurrency(precio) : '—'}</dd>
                </div>
                <div>
                  <dt>Teléfono</dt>
                  <dd className="agd-mono">{turno.clienteTelefono}</dd>
                </div>
              </dl>

              {abierto && (
                <div className="det-main-actions">
                  {turno.estado === 'pendiente' && (
                    <button
                      type="button"
                      className="dr-btn dr-btn--primary"
                      disabled={busy}
                      onClick={() => run(() => onConfirmar(turno))}
                    >
                      Confirmar turno
                    </button>
                  )}
                  <button type="button" className="dr-btn dr-btn--accent" onClick={() => onCobrar(turno)}>
                    Cobrar{precio ? ` · ${formatCurrency(precio)}` : ''}
                  </button>
                </div>
              )}

              <a
                className="dr-btn dr-btn--ghost"
                href={whatsappLink(turno.clienteTelefono, mensaje)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {turno.estado === 'pendiente' ? 'Pedir confirmación por WhatsApp' : 'Escribir por WhatsApp'}
              </a>

              <section className="det-section" aria-label="Historial del cliente">
                <span className="dr-label">Últimas visitas</span>
                {visitas === null ? (
                  <span className="text-muted">Cargando...</span>
                ) : visitas.length === 0 ? (
                  <span className="text-muted">Todavía no tiene visitas registradas.</span>
                ) : (
                  <>
                    <ul className="det-visits">
                      {visitas.map((v) => (
                        <li key={v.id}>
                          <span className="agd-mono">{FECHA_CORTA.format(new Date(v.fecha)).replace('.', '')}</span>
                          <span className="det-visit-what">
                            {v.tipoCorteNombre} · {v.barberoNombre}
                          </span>
                          <span className="agd-mono">{formatCurrency(v.precio)}</span>
                        </li>
                      ))}
                    </ul>
                    {habitual && <span className="text-muted">Casi siempre con {habitual}.</span>}
                  </>
                )}
              </section>

              {turno.notas && (
                <section className="det-section" aria-label="Nota">
                  <span className="dr-label">Nota</span>
                  <p className="det-note">{turno.notas}</p>
                </section>
              )}

              {abierto && (
                <div className="det-secondary">
                  <button type="button" className="dr-btn dr-btn--ghost" onClick={() => setVista('reprogramar')}>
                    Reprogramar
                  </button>
                  {puedeCambiarBarbero && barberos.length > 1 && (
                    <button type="button" className="dr-btn dr-btn--ghost" onClick={() => setVista('barbero')}>
                      Cambiar barbero
                    </button>
                  )}
                  <button type="button" className="dr-btn dr-btn--danger" onClick={() => setConfirmacion('no-vino')}>
                    No vino
                  </button>
                  <button type="button" className="dr-btn dr-btn--danger" onClick={() => setConfirmacion('cancelar')}>
                    Cancelar turno
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {vista !== 'detalle' && (
          <MoverTurno
            vista={vista}
            turno={turno}
            barberos={barberos}
            horarios={horarios}
            turnos={turnos}
            slotMinutos={slotMinutos}
            hoy={hoy}
            ahoraMin={ahoraMin}
            onVolver={() => setVista('detalle')}
            onClose={onClose}
            onGuardado={(actualizado) => {
              onActualizado(actualizado);
              toast.success(vista === 'barbero' ? 'Barbero cambiado.' : 'Turno reprogramado. Quedó sin confirmar.');
              onClose();
            }}
          />
        )}
      </Dialog>

      {confirmacion && (
        <ConfirmDialog
          danger
          title={confirmacion === 'no-vino' ? '¿Marcar que no vino?' : '¿Cancelar este turno?'}
          message={
            confirmacion === 'no-vino'
              ? `Se elimina el turno de ${nombreCompleto(turno)} de las ${turno.hora} y se libera el horario.`
              : `Se elimina el turno de ${nombreCompleto(turno)} del ${diaLargo(turno.fecha).toLowerCase()} a las ${turno.hora} y se libera el horario.`
          }
          confirmLabel={confirmacion === 'no-vino' ? 'Sí, no vino' : 'Sí, cancelar turno'}
          cancelLabel="Volver"
          onCancel={() => setConfirmacion(null)}
          onConfirm={async () => {
            setConfirmacion(null);
            await onEliminar(turno);
          }}
        />
      )}
    </>
  );
}

interface MoverTurnoProps {
  vista: 'reprogramar' | 'barbero';
  turno: Turno;
  barberos: AppUser[];
  horarios: Horario[];
  turnos: Turno[];
  slotMinutos: number;
  hoy: string;
  ahoraMin: number;
  onVolver: () => void;
  onClose: () => void;
  onGuardado: (turno: Turno) => void;
}

// Reprogramar (otro dia/hora, mismo barbero) y Cambiar barbero (mismo dia y
// hora, otro barbero). El servidor revalida la disponibilidad y el turno vuelve
// a quedar sin confirmar, porque el cliente todavia no sabe del cambio.
function MoverTurno({
  vista,
  turno,
  barberos,
  horarios,
  turnos,
  slotMinutos,
  hoy,
  ahoraMin,
  onVolver,
  onClose,
  onGuardado,
}: MoverTurnoProps) {
  const toast = useToast();
  const [fecha, setFecha] = useState(turno.fecha);
  const [hora, setHora] = useState(turno.hora);
  const [nuevoBarbero, setNuevoBarbero] = useState('');
  const [saving, setSaving] = useState(false);

  const slots = useMemo(
    () =>
      slotsDelDia({
        horarios,
        turnos,
        barberoIds: [turno.barberoId],
        fecha,
        slotMinutos,
        hoy,
        ahoraMin,
        ignorarTurnoId: turno.id,
      }),
    [horarios, turnos, turno.barberoId, turno.id, fecha, slotMinutos, hoy, ahoraMin]
  );

  // Para "Cambiar barbero": quien esta libre a la misma fecha y hora.
  const disponibilidad = useMemo(() => {
    const mapa = new Map<string, boolean>();
    for (const b of barberos) {
      if (b.id === turno.barberoId) continue;
      const slot = slotsDelDia({
        horarios,
        turnos,
        barberoIds: [b.id],
        fecha: turno.fecha,
        slotMinutos,
        hoy,
        ahoraMin: 0,
      }).find((s) => s.hora === turno.hora);
      mapa.set(b.id, !!slot?.libre);
    }
    return mapa;
  }, [barberos, horarios, turnos, turno, slotMinutos, hoy]);

  const cambio = vista === 'reprogramar' ? fecha !== turno.fecha || hora !== turno.hora : !!nuevoBarbero;
  const valido = vista === 'reprogramar' ? !!slots.find((s) => s.hora === hora && s.libre) : !!nuevoBarbero;

  async function guardar() {
    if (saving || !cambio || !valido) return;
    setSaving(true);
    try {
      const actualizado = await reprogramarTurnoRequest(turno.id, {
        fecha: vista === 'reprogramar' ? fecha : turno.fecha,
        hora: vista === 'reprogramar' ? hora : turno.hora,
        barberoId: vista === 'barbero' ? nuevoBarbero : undefined,
      });
      onGuardado(actualizado);
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo guardar el cambio.'));
      setSaving(false);
    }
  }

  return (
    <>
      <div className="dr-header">
        <div className="dr-header-main">
          <button type="button" className="dr-link" onClick={onVolver}>
            ← Volver al turno
          </button>
          <h2 className="dr-title">{vista === 'reprogramar' ? 'Reprogramar turno' : 'Cambiar barbero'}</h2>
        </div>
        <button type="button" className="dr-close" onClick={onClose} aria-label="Cerrar">
          ×
        </button>
      </div>

      <div className="dr-body">
        <p className="text-muted">
          {nombreCompleto(turno)} · {diaLargo(turno.fecha)} {turno.hora} · con {turno.barberoNombre.split(' ')[0]}
        </p>

        {vista === 'reprogramar' ? (
          <>
            <div className="dr-field">
              <span className="dr-label">Día</span>
              <DiaChips value={fecha} hoy={hoy} onChange={setFecha} />
            </div>
            <div className="dr-field">
              <span className="dr-label">Horario</span>
              <HoraChips slots={slots} value={hora} onChange={setHora} />
            </div>
          </>
        ) : (
          <div className="dr-field">
            <span className="dr-label">Pasarlo a</span>
            <div className="tp-chips" role="group" aria-label="Barbero">
              {barberos
                .filter((b) => b.id !== turno.barberoId)
                .map((b) => {
                  const libre = disponibilidad.get(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      disabled={!libre}
                      aria-pressed={nuevoBarbero === b.id}
                      className={`tp-chip${nuevoBarbero === b.id ? ' active' : ''}${libre ? '' : ' taken'}`}
                      onClick={() => setNuevoBarbero(b.id)}
                    >
                      {b.firstName}
                      {!libre && <span className="tp-chip-price">ocupado</span>}
                    </button>
                  );
                })}
            </div>
          </div>
        )}
        <p className="text-muted">El turno vuelve a quedar sin confirmar, para avisarle al cliente del cambio.</p>
      </div>

      <div className="dr-footer">
        <button type="button" className="dr-btn dr-btn--primary" disabled={!cambio || !valido || saving} onClick={guardar}>
          {saving ? 'Guardando...' : vista === 'reprogramar' ? 'Guardar nuevo horario' : 'Pasar el turno'}
        </button>
      </div>
    </>
  );
}
