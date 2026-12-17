import { useEffect, useMemo, useState } from 'react';
import type { AppUser } from '../users/users.types';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { ClientPicker, isClientSelectionComplete, type ClientSelection } from '../clients/ClientPicker';
import { crearTurnoPanelRequest } from './turnos.api';
import { diaSemanaFromIso, freeSlots, nowMinutes, timeToMinutes } from './agenda.utils';
import type { Horario, Turno } from './turnos.types';
import { formatCurrency, todayIso } from '../../lib/format';
import { useToast } from '../../components/toast/ToastProvider';
import { toErrorMessage } from '../../components/AsyncState';

const LAST_TIPO_KEY = 'kort.lastTipoCorteId';

interface QuickTurnoSheetProps {
  barberos: AppUser[];
  horarios: Horario[];
  turnos: Turno[];
  slotMinutos: number;
  tiposCorte: CatalogItem[];
  // Rol Barbero: solo puede cargar turnos propios, no se muestra el selector.
  lockedBarberoId?: string;
  initial: { barberoId: string; fecha: string; hora?: string };
  onClose: () => void;
  onCreated: (turno: Turno) => void;
}

export function QuickTurnoSheet({
  barberos,
  horarios,
  turnos,
  slotMinutos,
  tiposCorte,
  lockedBarberoId,
  initial,
  onClose,
  onCreated,
}: QuickTurnoSheetProps) {
  const toast = useToast();
  const [barberoId, setBarberoId] = useState(lockedBarberoId ?? initial.barberoId);
  const [fecha, setFecha] = useState(initial.fecha);
  const [hora, setHora] = useState(initial.hora ?? '');
  const [tipoCorteId, setTipoCorteId] = useState(() => {
    const last = localStorage.getItem(LAST_TIPO_KEY);
    return tiposCorte.find((t) => t.id === last)?.id ?? tiposCorte[0]?.id ?? '';
  });
  const [client, setClient] = useState<ClientSelection | null>(null);
  const [saving, setSaving] = useState(false);

  const slots = useMemo(() => {
    const horario = horarios.find((h) => h.barberoId === barberoId && h.dia === diaSemanaFromIso(fecha));
    const delDia = turnos.filter((t) => t.barberoId === barberoId && t.fecha === fecha);
    return freeSlots(horario, delDia, slotMinutos);
  }, [horarios, turnos, barberoId, fecha, slotMinutos]);

  // Si la hora elegida ya no esta libre (cambio de barbero/fecha), se
  // pre-selecciona la proxima libre: hoy, la primera que todavia no paso.
  useEffect(() => {
    if (hora && slots.includes(hora)) return;
    const upcoming = fecha === todayIso() ? slots.find((s) => timeToMinutes(s) + slotMinutos > nowMinutes()) : slots[0];
    setHora(upcoming ?? slots[0] ?? '');
  }, [slots, hora, fecha, slotMinutos]);

  const canSave = !!barberoId && !!hora && !!tipoCorteId && isClientSelectionComplete(client) && !saving;

  async function handleSave() {
    if (!canSave || !client) return;
    setSaving(true);
    try {
      const creado = await crearTurnoPanelRequest({
        clientId: client.id,
        firstName: client.id ? undefined : client.firstName.trim(),
        lastName: client.id ? undefined : client.lastName.trim(),
        phone: client.id ? undefined : client.phone.trim(),
        barberoId,
        tipoCorteId,
        fecha,
        hora,
      });
      localStorage.setItem(LAST_TIPO_KEY, tipoCorteId);
      toast.success(`Turno cargado: ${hora} · ${client.firstName} ${client.lastName}`);
      onCreated(creado);
      onClose();
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo cargar el turno.'));
      setSaving(false);
    }
  }

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className="sheet quick-turno"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          // Enter guarda desde cualquier campo (los botones conservan su accion).
          if (event.key === 'Enter' && (event.target as HTMLElement).tagName !== 'BUTTON') {
            event.preventDefault();
            handleSave();
          }
        }}
      >
        <div className="sheet-handle" />
        <div className="sheet-header">
          <span className="sidebar-account-name">Nuevo turno</span>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </div>

        <div className="quick-field">
          <label>Cliente</label>
          <ClientPicker value={client} onChange={setClient} autoFocus />
        </div>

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
            {tiposCorte.length === 0 && <span className="text-muted">No hay tipos de corte cargados.</span>}
          </div>
        </div>

        <div className="quick-field">
          <label>Hora</label>
          <div className="quick-chips">
            {slots.map((slot) => (
              <button
                key={slot}
                type="button"
                className={`quick-chip font-mono${hora === slot ? ' active' : ''}`}
                onClick={() => setHora(slot)}
              >
                {slot}
              </button>
            ))}
            {slots.length === 0 && (
              <span className="text-muted">Sin horarios libres ese dia. Proba otra fecha o barbero.</span>
            )}
          </div>
        </div>

        <div className="quick-row">
          {!lockedBarberoId && barberos.length > 1 && (
            <div className="quick-field">
              <label htmlFor="quickBarbero">Barbero</label>
              <select id="quickBarbero" value={barberoId} onChange={(e) => setBarberoId(e.target.value)}>
                {barberos.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.firstName} {b.lastName}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="quick-field">
            <label htmlFor="quickFecha">Fecha</label>
            <input id="quickFecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </div>
        </div>

        <button type="button" className="button-primary button-block" disabled={!canSave} onClick={handleSave}>
          {saving ? 'Guardando...' : 'Cargar turno'}
        </button>
      </div>
    </div>
  );
}
