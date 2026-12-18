import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppUser } from '../users/users.types';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { ClientPicker, isClientSelectionComplete, type ClientSelection } from '../clients/ClientPicker';
import { useBusinessSettings } from '../business-settings/BusinessSettingsContext';
import { crearTurnoPanelRequest } from './turnos.api';
import { slotsDelDia } from './agenda.slots';
import { DiaChips, HoraChips } from './TurnoPickers';
import { etiquetaDia, mensajeConfirmacion } from './turno.format';
import type { Horario, Turno } from './turnos.types';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/toast/ToastProvider';
import { toErrorMessage } from '../../components/AsyncState';
import { formatCurrency } from '../../lib/format';
import { whatsappLink } from '../../lib/whatsapp';

const LAST_TIPO_KEY = 'kort.lastTipoCorteId';
const CUALQUIERA = 'cualquiera';

interface NuevoTurnoDrawerProps {
  barberos: AppUser[];
  horarios: Horario[];
  turnos: Turno[];
  slotMinutos: number;
  tiposCorte: CatalogItem[];
  hoy: string;
  ahoraMin: number;
  // Rol Barbero: solo puede cargar turnos propios, no se muestra el selector.
  lockedBarberoId?: string;
  initial: { barberoId?: string; fecha: string; hora?: string };
  onClose: () => void;
  onCreated: (turno: Turno) => void;
}

// Nuevo turno: un solo panel con todo a la vista (cliente, servicio, barbero,
// dia, horario). Abierto desde un hueco de la lista llega con barbero y hora
// ya elegidos. En celular ocupa toda la pantalla con el pie fijo.
export function NuevoTurnoDrawer({
  barberos,
  horarios,
  turnos,
  slotMinutos,
  tiposCorte,
  hoy,
  ahoraMin,
  lockedBarberoId,
  initial,
  onClose,
  onCreated,
}: NuevoTurnoDrawerProps) {
  const toast = useToast();
  const { settings } = useBusinessSettings();
  const [client, setClient] = useState<ClientSelection | null>(null);
  const [tipoCorteId, setTipoCorteId] = useState(() => {
    const last = localStorage.getItem(LAST_TIPO_KEY);
    return tiposCorte.find((t) => t.id === last)?.id ?? tiposCorte[0]?.id ?? '';
  });
  const [barbero, setBarbero] = useState<string>(lockedBarberoId ?? initial.barberoId ?? CUALQUIERA);
  const [fecha, setFecha] = useState(initial.fecha);
  const [hora, setHora] = useState(initial.hora ?? '');
  const [notas, setNotas] = useState('');
  const [verNota, setVerNota] = useState(false);
  const [saving, setSaving] = useState<'guardar' | 'avisar' | null>(null);

  const barberoIds = useMemo(
    () => (barbero === CUALQUIERA ? barberos.map((b) => b.id) : [barbero]),
    [barbero, barberos]
  );
  const slots = useMemo(
    () => slotsDelDia({ horarios, turnos, barberoIds, fecha, slotMinutos, hoy, ahoraMin }),
    [horarios, turnos, barberoIds, fecha, slotMinutos, hoy, ahoraMin]
  );

  // Si la hora elegida deja de estar libre (cambio de dia o barbero) se limpia;
  // no se adivina otra: el barbero elige a conciencia.
  const slotElegido = slots.find((s) => s.hora === hora && s.libre);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    if (hora && !slotElegido) setHora('');
  }, [hora, slotElegido]);

  const tipo = tiposCorte.find((t) => t.id === tipoCorteId);
  const barberoFinalId = barbero === CUALQUIERA ? slotElegido?.barberoId : barbero;
  const barberoFinal = barberos.find((b) => b.id === barberoFinalId);
  const canSave = !!barberoFinalId && !!slotElegido && !!tipoCorteId && isClientSelectionComplete(client) && !saving;

  async function guardar(avisar: boolean) {
    if (!canSave || !client || !barberoFinalId) return;
    // La ventana de WhatsApp se abre ya, dentro del toque (si se abriera despues
    // de esperar al servidor el navegador la bloquearia como emergente).
    const ventana = avisar ? window.open('about:blank', '_blank') : null;
    if (ventana) ventana.opener = null;
    setSaving(avisar ? 'avisar' : 'guardar');
    try {
      const creado = await crearTurnoPanelRequest({
        clientId: client.id,
        firstName: client.id ? undefined : client.firstName.trim(),
        lastName: client.id ? undefined : client.lastName.trim(),
        phone: client.id ? undefined : client.phone.trim(),
        barberoId: barberoFinalId,
        tipoCorteId,
        fecha,
        hora,
        notas: notas.trim() || undefined,
      });
      localStorage.setItem(LAST_TIPO_KEY, tipoCorteId);
      toast.success(`Turno cargado: ${hora} · ${client.firstName} ${client.lastName}`);
      if (ventana) {
        ventana.location.href = whatsappLink(client.phone, mensajeConfirmacion(creado, settings.name, hoy));
      }
      onCreated(creado);
      onClose();
    } catch (err) {
      ventana?.close();
      toast.error(toErrorMessage(err, 'No se pudo cargar el turno.'));
      setSaving(null);
    }
  }

  const resumen = [
    etiquetaDia(fecha, hoy),
    hora || 'sin horario',
    barberoFinal ? `con ${barberoFinal.firstName}` : barbero === CUALQUIERA ? 'con cualquiera' : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Dialog label="Nuevo turno" variant="drawer" width={500} fullOnMobile className="dialog--stack" onClose={onClose}>
      <div className="dr-header">
        <h2 className="dr-title">Nuevo turno</h2>
        <button type="button" className="dr-close" onClick={onClose} aria-label="Cerrar">
          ×
        </button>
      </div>

      <div className="dr-body">
        <div className="dr-field">
          <span className="dr-label">Cliente</span>
          <ClientPicker value={client} onChange={setClient} autoFocus />
        </div>

        <div className="dr-field">
          <span className="dr-label">Servicio</span>
          <div className="tp-chips" role="group" aria-label="Servicio">
            {tiposCorte.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={tipoCorteId === t.id}
                className={`tp-chip${tipoCorteId === t.id ? ' active' : ''}`}
                onClick={() => setTipoCorteId(t.id)}
              >
                {t.nombre}
                {t.precio ? <span className="tp-chip-price">{formatCurrency(t.precio)}</span> : null}
              </button>
            ))}
            {tiposCorte.length === 0 && <span className="text-muted">No hay servicios cargados todavía.</span>}
          </div>
        </div>

        {!lockedBarberoId && barberos.length > 1 && (
          <div className="dr-field">
            <span className="dr-label">Barbero</span>
            <div className="tp-chips" role="group" aria-label="Barbero">
              {barberos.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={barbero === b.id}
                  className={`tp-chip${barbero === b.id ? ' active' : ''}`}
                  onClick={() => setBarbero(b.id)}
                >
                  {b.firstName}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={barbero === CUALQUIERA}
                className={`tp-chip${barbero === CUALQUIERA ? ' active' : ''}`}
                onClick={() => setBarbero(CUALQUIERA)}
              >
                Cualquiera
              </button>
            </div>
          </div>
        )}

        <div className="dr-field">
          <span className="dr-label">Día</span>
          <DiaChips value={fecha} hoy={hoy} onChange={setFecha} />
        </div>

        <div className="dr-field">
          <span className="dr-label">Horario</span>
          <HoraChips slots={slots} value={hora} onChange={setHora} />
        </div>

        <div className="dr-field">
          {verNota ? (
            <>
              <label className="dr-label" htmlFor="nt-nota">
                Nota (opcional)
              </label>
              <textarea
                id="nt-nota"
                className="dr-textarea"
                rows={2}
                maxLength={500}
                placeholder="Ej: degradé bajo, sin tijera"
                value={notas}
                onChange={(event) => setNotas(event.target.value)}
              />
            </>
          ) : (
            <button type="button" className="dr-link" onClick={() => setVerNota(true)}>
              + Agregar una nota
            </button>
          )}
        </div>
      </div>

      <div className="dr-footer">
        <div className="dr-summary">
          <span className="dr-summary-text">{resumen}</span>
          <strong className="dr-summary-total">{tipo?.precio ? formatCurrency(tipo.precio) : ''}</strong>
        </div>
        <button type="button" className="dr-btn dr-btn--primary" disabled={!canSave} onClick={() => guardar(false)}>
          {saving === 'guardar' ? 'Guardando...' : 'Guardar turno'}
        </button>
        <button type="button" className="dr-btn dr-btn--ghost" disabled={!canSave} onClick={() => guardar(true)}>
          {saving === 'avisar' ? 'Guardando...' : 'Guardar y avisar por WhatsApp'}
        </button>
      </div>
    </Dialog>
  );
}
