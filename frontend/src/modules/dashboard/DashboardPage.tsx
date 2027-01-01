import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  deleteTurnoRequest,
  getAppointmentSettingsRequest,
  listHorariosRequest,
  listTurnosRequest,
  updateTurnoEstadoRequest,
  type CobroExtra,
} from '../turnos/turnos.api';
import { listActiveCatalogItemsRequest } from '../catalogs/catalogs.api';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { CobrarDialog } from '../turnos/CobrarDialog';
import { TurnoDetalle } from '../turnos/TurnoDetalle';
import { listBarberosRequest } from '../users/users.api';
import type { AppUser } from '../users/users.types';
import { listStockBajoRequest } from '../articulos/articulos.api';
import { listMovimientosRequest } from '../tesoreria/tesoreria.api';
import { listCortesRequest } from '../cortes/cortes.api';
import type { Horario, Turno } from '../turnos/turnos.types';
import type { Articulo } from '../articulos/articulos.types';
import { aroundTodayRange, formatCurrency, shiftIso, todayIso } from '../../lib/format';
import { addMinutes, nowMinutes, timeToMinutes } from '../turnos/agenda.utils';
import { useAuth } from '../auth/AuthContext';
import { ErrorState, Skeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';

const TODAY = todayIso();
const DATE_LABEL = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'long' })
  .format(new Date())
  .toUpperCase()
  .replace(',', '');

function initialsOf(firstName?: string, lastName?: string) {
  return `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase() || '?';
}

export function DashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canSeeStock = user?.role === 'DEV' || user?.role === 'ENCARGADO';
  const canSeeCaja = user?.role === 'DEV' || user?.role === 'ENCARGADO';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [turnosHoy, setTurnosHoy] = useState<Turno[]>([]);
  const [stockBajo, setStockBajo] = useState<Articulo[]>([]);
  const [totalCobrado, setTotalCobrado] = useState(0);
  const [cobrosCount, setCobrosCount] = useState(0);
  const [cortesHoyCount, setCortesHoyCount] = useState(0);
  const [cortesEquipo, setCortesEquipo] = useState<{ nombre: string; cantidad: number }[]>([]);
  const [slotMinutos, setSlotMinutos] = useState(30);
  const [tiposCorte, setTiposCorte] = useState<CatalogItem[]>([]);
  const [turnoAbierto, setTurnoAbierto] = useState<Turno | null>(null);
  const [cobro, setCobro] = useState<Turno | null>(null);
  // Para reprogramar / cambiar de barbero desde el detalle del turno.
  const [turnosRango, setTurnosRango] = useState<Turno[]>([]);
  const [horarios, setHorarios] = useState<Horario[]>([]);
  const [barberos, setBarberos] = useState<AppUser[]>([]);

  // silent: refresca KPIs y turnos despues de cobrar / eliminar sin volver al
  // skeleton de carga.
  async function load(silent = false) {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [turnos, articulosStockBajo, ingresos, cortes, settings, tipos, horariosData, barberosData] = await Promise.all([
          listTurnosRequest({ desde: shiftIso(TODAY, -1), hasta: shiftIso(TODAY, 14) }),
          canSeeStock ? listStockBajoRequest() : Promise.resolve([]),
          canSeeCaja ? listMovimientosRequest({ fechaDesde: TODAY, fechaHasta: TODAY, tipo: 'ingreso' }) : Promise.resolve([]),
          listCortesRequest(aroundTodayRange()),
          getAppointmentSettingsRequest(),
          listActiveCatalogItemsRequest('tipos-corte').catch(() => [] as CatalogItem[]),
          listHorariosRequest().catch(() => [] as Horario[]),
          listBarberosRequest().catch(() => [] as AppUser[]),
        ]);
        setTiposCorte(tipos);
        setTurnosRango(turnos);
        setHorarios(horariosData);
        setBarberos(barberosData);

        setTurnosHoy(
          turnos.filter((t) => t.fecha === TODAY).sort((a, b) => a.hora.localeCompare(b.hora))
        );
        setStockBajo(articulosStockBajo);
        // Lo cobrado sale de Caja: servicios, productos y pedidos entregados. Los
        // ingresos cargados a mano no son cobros.
        const cobros = ingresos.filter((m) => m.source === 'CUT' || m.source === 'SALE');
        setTotalCobrado(cobros.reduce((sum, m) => sum + m.monto, 0));
        setCobrosCount(cobros.length);
        setSlotMinutos(settings.slotMinutos);

        const cortesHoy = cortes.filter((c) => c.fecha === TODAY);
        setCortesHoyCount(cortesHoy.length);
        const porBarbero = new Map<string, number>();
        cortesHoy.forEach((c) => porBarbero.set(c.barberoNombre, (porBarbero.get(c.barberoNombre) ?? 0) + 1));
        setCortesEquipo([...porBarbero.entries()].map(([nombre, cantidad]) => ({ nombre, cantidad })));
      } catch (err) {
        setError(toErrorMessage(err, 'No se pudo cargar el dashboard.'));
      } finally {
        setLoading(false);
      }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSeeStock, canSeeCaja]);

  // Cambios optimistas: la pantalla responde al instante y el pedido sigue en
  // segundo plano; despues se refrescan los KPIs. Si falla, se recarga lo real
  // (vuelve al estado anterior) y se avisa el motivo.
  function aplicarCambio(turno: Turno, cambio: (t: Turno) => Turno | null, request: Promise<unknown>, falla: string) {
    setTurnoAbierto(null);
    setCobro(null);
    setTurnosHoy((prev) =>
      prev.flatMap((t) => {
        if (t.id !== turno.id) return [t];
        const nuevo = cambio(t);
        return nuevo ? [nuevo] : [];
      })
    );
    request
      .then(() => load(true))
      .catch((err) => {
        toast.error(toErrorMessage(err, falla));
        load(true);
      });
  }

  async function handleCobrar(turno: Turno, cobro?: CobroExtra) {
    aplicarCambio(
      turno,
      (t) => ({ ...t, estado: 'completado' }),
      updateTurnoEstadoRequest(turno.id, 'completado', cobro),
      'No se pudo cobrar el turno, se deshizo el cambio.'
    );
  }

  async function handleConfirmar(turno: Turno) {
    aplicarCambio(
      turno,
      (t) => ({ ...t, estado: 'confirmado' }),
      updateTurnoEstadoRequest(turno.id, 'confirmado'),
      'No se pudo confirmar el turno, se deshizo el cambio.'
    );
  }

  async function handleEliminar(turno: Turno) {
    aplicarCambio(
      turno,
      () => null,
      deleteTurnoRequest(turno.id),
      'No se pudo eliminar el turno, se deshizo el cambio.'
    );
  }

  if (error) {
    return (
      <div>
        <div className="page-header">
          <h1>Inicio</h1>
        </div>
        <ErrorState message={error} />
      </div>
    );
  }

  if (loading) {
    return (
      <div>
        <div className="dash-kpi-row">
          <Skeleton style={{ height: 84, flex: 1 }} />
          <Skeleton style={{ height: 84, flex: 1 }} />
        </div>
        <Skeleton style={{ height: 150, marginBottom: 20 }} />
        <Skeleton style={{ height: 60, marginBottom: 9 }} />
        <Skeleton style={{ height: 60, marginBottom: 9 }} />
        <Skeleton style={{ height: 60 }} />
      </div>
    );
  }

  const activos = turnosHoy.filter((t) => t.estado !== 'cancelado');
  const completados = turnosHoy.filter((t) => t.estado === 'completado').length;
  const pendientesConfirmar = turnosHoy.filter((t) => t.estado === 'pendiente').length;
  const nowM = nowMinutes();

  const turnoEnCurso = activos.find((t) => {
    const inicio = timeToMinutes(t.hora);
    return t.estado !== 'completado' && nowM >= inicio && nowM < inicio + slotMinutos;
  });

  const siguientes = activos
    .filter((t) => t.id !== turnoEnCurso?.id && timeToMinutes(t.hora) >= nowM)
    .slice(0, 3);

  // Turnos de hoy cuya hora ya paso y siguen sin cerrar (ni cobrados ni
  // eliminados): tipicamente los que reservaron por la web y no vinieron. Se
  // resuelven con un toque desde aca para que no ensucien la agenda.
  const sinCerrar = activos.filter(
    (t) =>
      t.id !== turnoEnCurso?.id &&
      (t.estado === 'pendiente' || t.estado === 'confirmado') &&
      timeToMinutes(t.hora) + slotMinutos <= nowM
  );

  // Tarjeta principal: lo que se esta atendiendo o, si no hay nada en curso, lo proximo.
  const heroTurno = turnoEnCurso ?? siguientes[0];
  const heroEsProximo = !turnoEnCurso && !!heroTurno;
  const restoSiguientes = siguientes.filter((t) => t.id !== heroTurno?.id);

  const progresoPct = turnoEnCurso
    ? Math.min(100, Math.max(0, ((nowM - timeToMinutes(turnoEnCurso.hora)) / slotMinutos) * 100))
    : 0;

  const kpis = [
    {
      key: 'turnos',
      label: 'Turnos hoy',
      value: String(turnosHoy.length),
      sub: `${completados} atendidos`,
      primary: true,
    },
    canSeeCaja
      ? { key: 'ventas', label: 'Cobrado hoy', value: formatCurrency(totalCobrado), sub: `${cobrosCount} ${cobrosCount === 1 ? 'cobro' : 'cobros'}` }
      : null,
    { key: 'cortes', label: 'Servicios hoy', value: String(cortesHoyCount), sub: 'registrados' },
    canSeeStock
      ? {
          key: 'stock',
          label: 'Alertas de stock',
          value: String(stockBajo.length),
          sub: stockBajo.length ? 'revisar stock' : 'todo en orden',
        }
      : null,
  ].filter((kpi): kpi is { key: string; label: string; value: string; sub: string; primary?: boolean } => kpi !== null);

  const maxCortes = Math.max(1, ...cortesEquipo.map((item) => item.cantidad));

  function renderCurrentCard() {
    if (!heroTurno) return null;
    return (
      <div className="dash-current">
        <div className="dash-current-head">
          <span className="dash-current-label">{heroEsProximo ? 'Proximo' : 'En curso'}</span>
          <span className="dash-current-time font-mono">
            {heroTurno.hora} - {addMinutes(heroTurno.hora, slotMinutos)}
          </span>
        </div>
        <div className="dash-current-name">
          {heroTurno.clienteNombre} {heroTurno.clienteApellido}
        </div>
        <div className="dash-current-service">
          {heroTurno.tipoCorteNombre} · {heroTurno.barberoNombre}
        </div>
        {!heroEsProximo && (
          <div className="dash-progress">
            <div className="dash-progress-fill" style={{ width: `${progresoPct}%` }} />
          </div>
        )}
        <div className="dash-current-actions">
          <button type="button" className="button-primary" onClick={() => setCobro(heroTurno)}>
            Cobrar
          </button>
        </div>
      </div>
    );
  }

  function renderQuickActions() {
    return (
      <div className="dash-quick-actions">
        <Link to="/admin/turnos?nuevo=1" className="button-primary" title="Nuevo turno (N)">
          + Turno
        </Link>
        <Link to="/admin/cortes?nuevo=1" className="button-secondary" title="Corte rápido (C)">
          + Corte rapido
        </Link>
      </div>
    );
  }

  function renderSinCerrar() {
    if (sinCerrar.length === 0) return null;
    return (
      <>
        <div className="dash-section-title">
          <h2>Sin cerrar ({sinCerrar.length})</h2>
        </div>
        <div className="dash-rows">
          {sinCerrar.map((turno) => (
            <div
              key={turno.id}
              className="dash-row overdue dash-row-clickable"
              role="button"
              tabIndex={0}
              onClick={() => setTurnoAbierto(turno)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setTurnoAbierto(turno);
                }
              }}
            >
              <span className="dash-row-time">{turno.hora}</span>
              <div>
                <div className="dash-row-name">
                  {turno.clienteNombre} {turno.clienteApellido}
                </div>
                <div className="dash-row-sub">
                  {turno.tipoCorteNombre} · cobrar o marcar "no vino"
                </div>
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  function rowClassFor(turno: Turno) {
    if (turno.id === turnoEnCurso?.id) return 'dash-row current dash-row-clickable';
    if (turno.estado === 'pendiente') return 'dash-row pending dash-row-clickable';
    return 'dash-row dash-row-clickable';
  }

  // Props comunes de una fila tocable: abre la hoja del turno (cobrar / no vino).
  function rowProps(turno: Turno) {
    return {
      role: 'button' as const,
      tabIndex: 0,
      onClick: () => setTurnoAbierto(turno),
      onKeyDown: (event: React.KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setTurnoAbierto(turno);
        }
      },
    };
  }

  return (
    <div>
      <div className="dash-mobile-only">
        <div className="dash-greeting">
          <div>
            <div className="dash-greeting-date">{DATE_LABEL}</div>
            <div className="dash-greeting-name">Hola, {user?.firstName}</div>
          </div>
          <div className="dash-avatar">{initialsOf(user?.firstName, user?.lastName)}</div>
        </div>

        <div className="dash-kpi-row">
          <div className="dash-kpi primary">
            <div className="dash-kpi-label">Turnos hoy</div>
            <div className="dash-kpi-value">{turnosHoy.length}</div>
            <div className="dash-kpi-sub">{completados} atendidos</div>
          </div>
          <div className="dash-kpi">
            <div className="dash-kpi-label">{canSeeCaja ? 'Cobrado' : 'Servicios hoy'}</div>
            <div className="dash-kpi-value">{canSeeCaja ? formatCurrency(totalCobrado) : cortesHoyCount}</div>
            <div className="dash-kpi-sub">
              {canSeeCaja ? `${cobrosCount} ${cobrosCount === 1 ? 'cobro' : 'cobros'}` : 'registrados hoy'}
            </div>
          </div>
        </div>

        {renderQuickActions()}

        {renderCurrentCard()}

        {renderSinCerrar()}

        <div className="dash-section-title">
          <h2>Siguientes</h2>
          <Link to="/admin/turnos">Ver agenda</Link>
        </div>
        {restoSiguientes.length === 0 ? (
          <p className="text-muted" style={{ marginBottom: 20 }}>
            No hay mas turnos agendados para hoy.
          </p>
        ) : (
          <div className="dash-rows">
            {restoSiguientes.map((turno) => (
              <div key={turno.id} className={rowClassFor(turno)} {...rowProps(turno)}>
                <span className="dash-row-time">{turno.hora}</span>
                <div>
                  <div className="dash-row-name">
                    {turno.clienteNombre} {turno.clienteApellido}
                  </div>
                  <div className="dash-row-sub">
                    {turno.tipoCorteNombre} · {turno.barberoNombre}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {canSeeStock && stockBajo.length > 0 && (
          <div className="dash-alert">
            <span className="dash-alert-dot" aria-hidden="true" />
            <span className="dash-alert-text">
              {stockBajo.length} articulo{stockBajo.length === 1 ? '' : 's'} bajo stock minimo
            </span>
            <Link to="/admin/articulos" className="dash-alert-link">
              Ver
            </Link>
          </div>
        )}
      </div>

      <div className="dash-desktop-only">
        <div className="page-header">
          <h1>Inicio</h1>
          {renderQuickActions()}
        </div>

        <div className="dash-kpi-grid">
          {kpis.map((kpi) => (
            <div key={kpi.key} className={`dash-kpi${kpi.primary ? ' primary' : ''}`}>
              <div className="dash-kpi-label">{kpi.label}</div>
              <div className="dash-kpi-value">{kpi.value}</div>
              <div className="dash-kpi-sub">{kpi.sub}</div>
            </div>
          ))}
        </div>

        <div className="dash-desktop-layout">
          <div>
            {renderSinCerrar()}
            <div className="dash-section-title">
              <h2>Agenda del día</h2>
              <Link to="/admin/turnos">Ver agenda</Link>
            </div>
            {turnosHoy.length === 0 ? (
              <p className="text-muted">No hay turnos agendados para hoy.</p>
            ) : (
              <div className="dash-rows">
                {turnosHoy.map((turno) => (
                  <div key={turno.id} className={rowClassFor(turno)} {...rowProps(turno)}>
                    <span className="dash-row-time">{turno.hora}</span>
                    <div>
                      <div className="dash-row-name">
                        {turno.clienteNombre} {turno.clienteApellido}
                      </div>
                      <div className="dash-row-sub">
                        {turno.tipoCorteNombre} · {turno.barberoNombre}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="dash-side-card">
              <h2>Pendientes</h2>
              <div className="dash-pending-rows">
                <div className="dash-pending-row">
                  <span>Turnos a confirmar</span>
                  <strong>{pendientesConfirmar}</strong>
                </div>
                {canSeeStock && (
                  <div className="dash-pending-row">
                    <span>Artículos bajo mínimo</span>
                    <strong className="danger">{stockBajo.length}</strong>
                  </div>
                )}
              </div>
            </div>

            <div className="dash-side-card">
              <h2>Equipo hoy</h2>
              {cortesEquipo.length === 0 ? (
                <p className="text-muted" style={{ marginTop: 12 }}>
                  Todavia no hay cortes registrados hoy.
                </p>
              ) : (
                <div className="dash-team-rows">
                  {cortesEquipo.map((item) => (
                    <div key={item.nombre}>
                      <div className="dash-team-row-head">
                        <span>{item.nombre}</span>
                        <strong>{item.cantidad}</strong>
                      </div>
                      <div className="dash-team-bar-track">
                        <div
                          className="dash-team-bar-fill"
                          style={{ width: `${(item.cantidad / maxCortes) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {turnoAbierto && (
        <TurnoDetalle
          turno={turnoAbierto}
          barberos={barberos}
          horarios={horarios}
          turnos={turnosRango}
          slotMinutos={slotMinutos}
          tiposCorte={tiposCorte}
          hoy={TODAY}
          ahoraMin={nowMinutes()}
          puedeCambiarBarbero={user?.role !== 'BARBERO'}
          onClose={() => setTurnoAbierto(null)}
          onConfirmar={handleConfirmar}
          onCobrar={(turno) => {
            setTurnoAbierto(null);
            setCobro(turno);
          }}
          onEliminar={handleEliminar}
          onActualizado={() => load(true)}
        />
      )}

      {cobro && (
        <CobrarDialog turno={cobro} tiposCorte={tiposCorte} onClose={() => setCobro(null)} onCobrar={handleCobrar} />
      )}
    </div>
  );
}
