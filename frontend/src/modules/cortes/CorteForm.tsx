import { BarberoChips } from '../../components/BarberoChips';
import { getLastMetodoPago, rememberMetodoPago, type MetodoPago } from '../../lib/metodoPago';
import { MetodoPagoChips } from '../../components/MetodoPagoChips';
import { PropinaField } from '../../components/PropinaField';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { corteFormSchema, type CorteFormValues } from './cortes.schema';
import { listBarberosRequest } from '../users/users.api';
import type { AppUser } from '../users/users.types';
import { listActiveCatalogItemsRequest } from '../catalogs/catalogs.api';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { ClientPicker, isClientSelectionComplete, type ClientSelection } from '../clients/ClientPicker';
import { listTurnosRequest } from '../turnos/turnos.api';
import type { Turno } from '../turnos/turnos.types';
import { useAuth } from '../auth/AuthContext';
import { aroundTodayRange, formatCurrency, todayIso } from '../../lib/format';
import { useToast } from '../../components/toast/ToastProvider';
import { ApiError } from '../../lib/apiClient';
import { getErrorMessage, getFieldError, type FieldIssue } from '../../lib/apiErrors';

interface CorteFormProps {
  /** foto: archivo opcional que queda en la ficha del cliente (solo con cliente). */
  onSubmit: (values: CorteFormValues, foto: File | null) => Promise<void>;
  onCancel: () => void;
}

const TODAY = todayIso();
const LAST_TIPO_KEY = 'kort.lastTipoCorteId';

// Corte rapido: lo habitual (cliente + tipo de corte) esta a la vista y el
// resto (barbero para Encargado/Dev, fecha, vincular turno) queda en "Mas
// opciones". El Barbero registra siempre a su nombre, asi que no elige.
export function CorteForm({ onSubmit, onCancel }: CorteFormProps) {
  const toast = useToast();
  const { user } = useAuth();
  const lockedBarberoId = user?.role === 'BARBERO' ? user.id : undefined;

  const [barberos, setBarberos] = useState<AppUser[]>([]);
  const [tiposCorte, setTiposCorte] = useState<CatalogItem[]>([]);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [client, setClient] = useState<ClientSelection | null>(null);
  const [barberoId, setBarberoId] = useState(lockedBarberoId ?? '');
  const [tipoCorteId, setTipoCorteId] = useState('');
  const [precio, setPrecio] = useState(0);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>(getLastMetodoPago);
  const [nota, setNota] = useState('');
  const [foto, setFoto] = useState<File | null>(null);
  const [propina, setPropina] = useState(0);
  // null = sigue al medio de pago del corte hasta que se elija otro a mano.
  const [propinaMetodoElegido, setPropinaMetodoElegido] = useState<MetodoPago | null>(null);
  const [fecha, setFecha] = useState(TODAY);
  const [appointmentId, setAppointmentId] = useState('');
  const [issues, setIssues] = useState<FieldIssue[] | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listBarberosRequest()
      .then((data) => {
        setBarberos(data);
        // Por defecto, quien esta usando el sistema si atiende; si no, el primero.
        setBarberoId((prev) => prev || data.find((b) => b.id === user?.id)?.id || data[0]?.id || '');
      })
      .catch(() => setBarberos([]));

    listActiveCatalogItemsRequest('tipos-corte').then((data) => {
      setTiposCorte(data);
      const last = localStorage.getItem(LAST_TIPO_KEY);
      const initial = data.find((t) => t.id === last) ?? data[0];
      if (initial) {
        setTipoCorteId(initial.id);
        setPrecio(initial.precio ?? 0);
      }
    });

    listTurnosRequest(aroundTodayRange())
      .then(setTurnos)
      .catch(() => setTurnos([]));
  }, []);

  const turnosDelDia = useMemo(
    () =>
      turnos.filter(
        (t) =>
          t.barberoId === barberoId && t.fecha === TODAY && (t.estado === 'pendiente' || t.estado === 'confirmado')
      ),
    [turnos, barberoId]
  );

  // Si el cliente elegido tiene un turno hoy con este barbero, se ofrece
  // vincularlo con un toque (asi el turno queda completado y no duplica).
  const turnoDelCliente = client?.phone ? turnosDelDia.find((t) => t.clienteTelefono === client.phone) : undefined;

  function selectTipo(tipo: CatalogItem) {
    setTipoCorteId(tipo.id);
    if (tipo.precio) setPrecio(tipo.precio);
  }

  function linkTurno(turno: Turno | undefined) {
    if (!turno) {
      setAppointmentId('');
      return;
    }
    setAppointmentId(turno.id);
    setClient({
      firstName: turno.clienteNombre,
      lastName: turno.clienteApellido,
      phone: turno.clienteTelefono,
    });
    const tipo = tiposCorte.find((t) => t.id === turno.tipoCorteId);
    if (tipo) selectTipo(tipo);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setIssues(undefined);

    // Sin cliente = corte "al paso". Pero si empezo a cargar uno nuevo y quedo
    // a medias, se avisa en vez de guardar el corte sin cliente sin querer.
    if (client && !isClientSelectionComplete(client)) {
      setIssues([
        { path: ['clienteNombre'], message: 'Completá nombre, apellido y teléfono, o quita el cliente' },
      ]);
      return;
    }

    const barbero = barberos.find((b) => b.id === barberoId);
    const tipo = tiposCorte.find((t) => t.id === tipoCorteId);
    const parsed = corteFormSchema.safeParse({
      clienteNombre: client?.firstName.trim() ?? '',
      clienteApellido: client?.lastName.trim() ?? '',
      clienteTelefono: client?.phone.trim() ?? '',
      barberoId,
      barberoNombre: barbero ? `${barbero.firstName} ${barbero.lastName}` : user ? `${user.firstName} ${user.lastName}` : '',
      tipoCorteId,
      tipoCorteNombre: tipo?.nombre ?? '',
      precio,
      metodoPago,
      nota,
      propina,
      propinaMetodo: propinaMetodoElegido ?? metodoPago,
      fecha,
      appointmentId,
    });
    if (!parsed.success) {
      setIssues(parsed.error.issues);
      return;
    }

    setSaving(true);
    try {
      await onSubmit(parsed.data, client ? foto : null);
      localStorage.setItem(LAST_TIPO_KEY, tipoCorteId);
      rememberMetodoPago(metodoPago);
    } catch (err) {
      if (err instanceof ApiError && err.issues) {
        setIssues(err.issues);
      }
      toast.error(getErrorMessage(err, 'No se pudo registrar el corte'));
    } finally {
      setSaving(false);
    }
  }

  const clientError =
    getFieldError(issues, 'clienteNombre') ??
    getFieldError(issues, 'clienteApellido') ??
    getFieldError(issues, 'clienteTelefono');

  return (
    <form className="client-form quick-corte-form" onSubmit={handleSubmit}>
      <div className="quick-field">
        <label>Cliente <span className="text-muted">(opcional)</span></label>
        <ClientPicker value={client} onChange={setClient} />
        {clientError && <p className="form-error">{clientError}</p>}
        {turnoDelCliente && appointmentId !== turnoDelCliente.id && (
          <button type="button" className="client-picker-link" onClick={() => linkTurno(turnoDelCliente)}>
            Tiene turno hoy a las {turnoDelCliente.hora}: vincularlo
          </button>
        )}
        {appointmentId && (
          <span className="text-muted">
            Vinculado al turno de hoy.{' '}
            <button type="button" className="client-picker-link" onClick={() => linkTurno(undefined)}>
              Quitar
            </button>
          </span>
        )}
      </div>

      <div className="quick-field">
        <label>Tipo de corte</label>
        <div className="quick-chips">
          {tiposCorte.map((tipo) => (
            <button
              key={tipo.id}
              type="button"
              className={`quick-chip${tipoCorteId === tipo.id ? ' active' : ''}`}
              onClick={() => selectTipo(tipo)}
            >
              {tipo.nombre}
              {tipo.precio ? <span className="quick-chip-price"> {formatCurrency(tipo.precio)}</span> : null}
            </button>
          ))}
          {tiposCorte.length === 0 && <span className="text-muted">Sin tipos de corte parametrizados</span>}
        </div>
        {getFieldError(issues, 'tipoCorteId') && <p className="form-error">{getFieldError(issues, 'tipoCorteId')}</p>}
      </div>

      <div className="quick-field">
        <label htmlFor="precio">Precio</label>
        <input
          id="precio"
          type="number"
          min="0"
          step="1"
          value={precio}
          onChange={(e) => setPrecio(Number(e.target.value))}
        />
        {getFieldError(issues, 'precio') && <p className="form-error">{getFieldError(issues, 'precio')}</p>}
      </div>

      {!lockedBarberoId && (
        <>
          <BarberoChips
            barberos={barberos}
            value={barberoId}
            label="Quien lo hace"
            onChange={(id) => {
              setBarberoId(id);
              // El turno vinculado es de otro barbero: se desvincula.
              setAppointmentId('');
            }}
          />
          {getFieldError(issues, 'barberoId') && <p className="form-error">{getFieldError(issues, 'barberoId')}</p>}
        </>
      )}

      <MetodoPagoChips value={metodoPago} onChange={setMetodoPago} />

      <PropinaField
        amount={propina}
        onAmountChange={setPropina}
        method={propinaMetodoElegido ?? metodoPago}
        onMethodChange={setPropinaMetodoElegido}
      />

      <details className="quick-more">
        <summary>Más opciones</summary>
        <div className="quick-field">
          <label htmlFor="nota">Nota del servicio</label>
          <input
            id="nota"
            value={nota}
            maxLength={500}
            placeholder="Ej: degradé bajo, sin tijera"
            onChange={(e) => setNota(e.target.value)}
          />
          {getFieldError(issues, 'nota') && <p className="form-error">{getFieldError(issues, 'nota')}</p>}
        </div>

        <div className="quick-field">
          <label htmlFor="foto">Foto del trabajo</label>
          <input
            id="foto"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            disabled={!client}
            onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
          />
          {!client && <span className="text-muted">Elegi un cliente para guardar la foto en su ficha.</span>}
        </div>

        <div className="quick-field">
          <label htmlFor="turno">Vincular turno de hoy</label>
          <select
            id="turno"
            value={appointmentId}
            onChange={(e) => linkTurno(turnosDelDia.find((t) => t.id === e.target.value))}
          >
            <option value="">Sin vincular (sin turno)</option>
            {turnosDelDia.map((turno) => (
              <option key={turno.id} value={turno.id}>
                {turno.hora} · {turno.clienteNombre} {turno.clienteApellido} ({turno.codigo})
              </option>
            ))}
          </select>
        </div>

        <div className="quick-field">
          <label htmlFor="fecha">Fecha</label>
          <input id="fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          {getFieldError(issues, 'fecha') && <p className="form-error">{getFieldError(issues, 'fecha')}</p>}
        </div>
      </details>

      <div className="client-form-actions">
        <button type="button" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
        <button type="submit" disabled={saving}>
          {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}
