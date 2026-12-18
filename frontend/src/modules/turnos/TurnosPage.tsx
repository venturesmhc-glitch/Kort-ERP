import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  deleteTurnoRequest,
  getAppointmentSettingsRequest,
  listHorariosRequest,
  listTurnosRequest,
  updateTurnoEstadoRequest,
  type CobroExtra,
} from './turnos.api';
import { AgendaDia } from './AgendaDia';
import { type Horario, type Turno, type TurnoEstado } from './turnos.types';
import { useAuth } from '../auth/AuthContext';
import { shiftIso, todayIso } from '../../lib/format';
import { ErrorState, Skeleton, toErrorMessage } from '../../components/AsyncState';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/toast/ToastProvider';

function sortTurnos(list: Turno[]): Turno[] {
  return [...list].sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}

// La agenda carga los turnos por mes (en vez de todo el historial, que crece
// sin limite y enlentece la pantalla): el mes actual + el anterior y el
// siguiente al abrir, y el resto a demanda cuando se navega a otro mes.
function shiftMonthKey(key: string, delta: number): string {
  const [year, month] = key.split('-').map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

// Un dia de margen a cada lado: el servidor filtra con su hora local y la
// pantalla filtra el dia exacto, asi un corrimiento horario no pierde turnos.
function monthRange(key: string): { desde: string; hasta: string } {
  const [year, month] = key.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return { desde: shiftIso(`${key}-01`, -1), hasta: shiftIso(`${key}-${String(lastDay).padStart(2, '0')}`, 1) };
}

export function TurnosPage() {
  const toast = useToast();
  const { user } = useAuth();
  const canManageSchedules = user?.role === 'DEV' || user?.role === 'ENCARGADO';

  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [horarios, setHorarios] = useState<Horario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [slotMinutos, setSlotMinutos] = useState<number | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadedMonths = useRef<Set<string>>(new Set());

  // silent: refresco en segundo plano (ej. tras cargar un turno) sin volver al
  // skeleton - si no, la agenda se desmonta y pierde el dia y el barbero que el
  // usuario tenia elegidos.
  async function loadAll(silent = false) {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const thisMonth = todayIso().slice(0, 7);
      const firstMonth = shiftMonthKey(thisMonth, -1);
      const lastMonth = shiftMonthKey(thisMonth, 1);
      const [turnosData, horariosData, settings] = await Promise.all([
        listTurnosRequest({ desde: monthRange(firstMonth).desde, hasta: monthRange(lastMonth).hasta }),
        listHorariosRequest(),
        getAppointmentSettingsRequest(),
      ]);
      loadedMonths.current = new Set([firstMonth, thisMonth, lastMonth]);
      setTurnos(sortTurnos(turnosData));
      setHorarios(horariosData);
      setSlotMinutos(settings.slotMinutos);
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudieron cargar los turnos.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  // Al navegar la agenda a un mes que todavia no se pidio, se trae a demanda.
  async function ensureMonthLoaded(fecha: string) {
    const key = fecha.slice(0, 7);
    if (loadedMonths.current.has(key)) return;
    loadedMonths.current.add(key);
    try {
      const extra = await listTurnosRequest(monthRange(key));
      setTurnos((prev) => {
        const byId = new Map(prev.map((t) => [t.id, t]));
        extra.forEach((t) => byId.set(t.id, t));
        return sortTurnos([...byId.values()]);
      });
    } catch {
      loadedMonths.current.delete(key);
      toast.error('No se pudieron cargar los turnos de ese mes. Volvé a intentar.');
    }
  }

  // Cambios optimistas: la agenda se actualiza al instante y el pedido sigue
  // en segundo plano. Si el servidor lo rechaza (sin conexion, tipo de corte
  // sin precio, etc.) se vuelve al estado anterior y se avisa con el motivo.
  // Devuelven true enseguida para que la hoja del turno se cierre sin esperar.
  function handleEstadoChange(id: string, estado: TurnoEstado, cobro?: CobroExtra): Promise<boolean> {
    const previo = turnos.find((t) => t.id === id);
    if (!previo) return Promise.resolve(false);

    setTurnos((prev) => prev.map((t) => (t.id === id ? { ...t, estado } : t)));
    updateTurnoEstadoRequest(id, estado, cobro)
      .then((updated) => {
        setTurnos((prev) => sortTurnos(prev.map((t) => (t.id === id ? updated : t))));
      })
      .catch((err) => {
        setTurnos((prev) => prev.map((t) => (t.id === id ? previo : t)));
        toast.error(toErrorMessage(err, 'No se pudo actualizar el turno, se deshizo el cambio.'));
      });
    return Promise.resolve(true);
  }

  function handleEliminarTurno(id: string): Promise<boolean> {
    const previo = turnos.find((t) => t.id === id);
    if (!previo) return Promise.resolve(false);

    setTurnos((prev) => prev.filter((t) => t.id !== id));
    deleteTurnoRequest(id).catch((err) => {
      setTurnos((prev) => sortTurnos([...prev, previo]));
      toast.error(toErrorMessage(err, 'No se pudo eliminar el turno, se deshizo el cambio.'));
    });
    return Promise.resolve(true);
  }

  function handleCopyBookingLink() {
    // El sitio de cada barberia vive bajo /t/:slug (ver router.tsx).
    const link = `${window.location.origin}/t/${user?.tenantSlug}/turnos`;
    navigator.clipboard
      .writeText(link)
      .then(() => setCopied(true))
      .catch(() => toast.error('No se pudo copiar el link.'));
  }

  if (loading) {
    return (
      <div className="agd-page">
        <div className="agd-header" />
        <Skeleton style={{ height: 52, marginBottom: 9 }} />
        <Skeleton style={{ height: 50, marginBottom: 9 }} />
        <Skeleton style={{ height: 50, marginBottom: 9 }} />
        <Skeleton style={{ height: 50 }} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="agd-page">
        <div className="agd-header">
          <div className="agd-header-titles">
            <h1 className="agd-title">Agenda</h1>
          </div>
        </div>
        <ErrorState message={error} />
        <div>
          <button type="button" className="button-secondary" onClick={() => loadAll()}>
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <AgendaDia
        turnos={turnos}
        horarios={horarios}
        slotMinutos={slotMinutos ?? 30}
        onEstadoChange={handleEstadoChange}
        onDelete={handleEliminarTurno}
        onCreated={(turno) => setTurnos((prev) => sortTurnos([...prev, turno]))}
        onActualizado={(turno) => setTurnos((prev) => sortTurnos(prev.map((t) => (t.id === turno.id ? turno : t))))}
        onVisibleDateChange={ensureMonthLoaded}
        onCompartir={
          canManageSchedules
            ? () => {
                setCopied(false);
                setShareOpen(true);
              }
            : undefined
        }
      />

      {shareOpen && (
        <Dialog variant="sheet" label="Link de reserva" onClose={() => setShareOpen(false)}>
          <div className="sheet-handle" />
          <div className="sheet-header">
            <span className="sidebar-account-name">Link de reserva</span>
          </div>
          <p className="text-muted">
            Los turnos los reserva el cliente desde su link de reserva. Compartilo por WhatsApp o donde prefieras.
          </p>
          <div className="sheet-actions">
            <button type="button" className="sheet-action-pill" onClick={handleCopyBookingLink}>
              {copied ? 'Link copiado' : 'Copiar link de reserva'}
            </button>
            <Link to="/admin/clientes" className="sheet-action-pill" onClick={() => setShareOpen(false)}>
              Cargar cliente nuevo
            </Link>
          </div>
        </Dialog>
      )}
    </>
  );
}
