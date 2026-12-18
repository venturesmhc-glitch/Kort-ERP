import { useEffect, useState, type FormEvent } from 'react';
import {
  createHorarioRequest,
  deleteHorarioRequest,
  getAppointmentSettingsRequest,
  listHorariosRequest,
  updateAppointmentSettingsRequest,
  updateHorarioRequest,
} from './turnos.api';
import { HorarioForm } from './HorarioForm';
import { DIA_LABELS, type Horario, type HorarioInput } from './turnos.types';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, Skeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';
import { useConfirm } from '../../components/confirm/ConfirmProvider';

// Horarios de atencion de cada barbero + duracion global del turno. Antes era
// una pestaña de la Agenda; ahora vive en Equipo (/admin/equipo/horarios).
export function HorariosPage() {
  const toast = useToast();
  const confirmAction = useConfirm();
  const { user } = useAuth();
  const canManage = user?.role === 'DEV' || user?.role === 'ENCARGADO';

  const [horarios, setHorarios] = useState<Horario[]>([]);
  const [slotMinutos, setSlotMinutos] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingHorario, setEditingHorario] = useState<Horario | null>(null);
  const [savingSlot, setSavingSlot] = useState(false);

  async function load() {
    setError(null);
    try {
      const [horariosData, settings] = await Promise.all([listHorariosRequest(), getAppointmentSettingsRequest()]);
      setHorarios(horariosData);
      setSlotMinutos(settings.slotMinutos);
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudieron cargar los horarios.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSlotMinutosSubmit(event: FormEvent) {
    event.preventDefault();
    if (!slotMinutos) return;
    setSavingSlot(true);
    try {
      await updateAppointmentSettingsRequest(slotMinutos);
      toast.success('Duracion del turno guardada.');
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo guardar la duracion del turno.'));
    } finally {
      setSavingSlot(false);
    }
  }

  async function handleCreateHorario(values: HorarioInput) {
    await createHorarioRequest(values);
    setShowForm(false);
    await load();
  }

  async function handleUpdateHorario(values: HorarioInput) {
    if (!editingHorario) return;
    await updateHorarioRequest(editingHorario.id, values);
    setEditingHorario(null);
    await load();
  }

  async function handleDeleteHorario(id: string) {
    if (!(await confirmAction({ title: 'Eliminar horario', message: 'El profesional deja de atender en ese horario.', confirmLabel: 'Eliminar', danger: true }))) return;
    try {
      await deleteHorarioRequest(id);
      await load();
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo eliminar el horario.'));
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Horarios de atencion</h1>
        </div>
        <div className="page-header-actions">
          {canManage && !showForm && !editingHorario && (
            <button type="button" className="button-primary" onClick={() => setShowForm(true)}>
              Nuevo horario
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div>
          <Skeleton style={{ height: 60, marginBottom: 9 }} />
          <Skeleton style={{ height: 60, marginBottom: 9 }} />
          <Skeleton style={{ height: 60 }} />
        </div>
      ) : error ? (
        <ErrorState message={error} />
      ) : (
        <div>
          {canManage && slotMinutos !== null && (
            <form className="client-form" onSubmit={handleSlotMinutosSubmit} style={{ marginBottom: '1.5rem' }}>
              <label htmlFor="slotMinutos">Duracion del turno para todos los barberos (minutos)</label>
              <input
                id="slotMinutos"
                type="number"
                min="10"
                step="5"
                value={slotMinutos}
                onChange={(e) => setSlotMinutos(Number(e.target.value))}
              />
              <div className="client-form-actions">
                <button type="submit" disabled={savingSlot}>
                  {savingSlot ? 'Guardando...' : 'Guardar duracion'}
                </button>
              </div>
            </form>
          )}

          {showForm && <HorarioForm onSubmit={handleCreateHorario} onCancel={() => setShowForm(false)} />}
          {editingHorario && (
            <HorarioForm
              initialValues={{
                barberoId: editingHorario.barberoId,
                barberoNombre: editingHorario.barberoNombre,
                dia: editingHorario.dia,
                horaInicio: editingHorario.horaInicio,
                horaFin: editingHorario.horaFin,
              }}
              onSubmit={handleUpdateHorario}
              onCancel={() => setEditingHorario(null)}
            />
          )}

          <div className="table-wrap table-wrap--cards">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Barbero</th>
                  <th>Dia</th>
                  <th>Horario</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {horarios.map((horario) => (
                  <tr key={horario.id}>
                    <td data-label="Barbero">{horario.barberoNombre}</td>
                    <td data-label="Dia">{DIA_LABELS[horario.dia]}</td>
                    <td data-label="Horario" className="font-mono">
                      {horario.horaInicio} - {horario.horaFin}
                    </td>
                    <td className="data-table-actions" data-label="">
                      {canManage && (
                        <>
                          <button type="button" onClick={() => setEditingHorario(horario)}>
                            Editar
                          </button>
                          <button type="button" onClick={() => handleDeleteHorario(horario.id)}>
                            Eliminar
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {horarios.length === 0 && (
                  <tr>
                    <td colSpan={4} data-label="">
                      <EmptyState message="No hay horarios cargados todavia." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
