import { useEffect, useState, type FormEvent } from 'react';
import { getProfileRequest, updateProfileRequest, type ClientProfile } from './clientRecords.api';
import type { Client } from '../clients/clients.types';
import { ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';

interface DatosTabProps {
  client: Client & { email?: string | null };
}

// Datos basicos (solo lectura: se editan desde el listado de Clientes) mas los
// campos nuevos de la ficha: fecha de nacimiento, preferencias y etiquetas.
export function DatosTab({ client }: DatosTabProps) {
  const toast = useToast();
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getProfileRequest(client.id)
      .then(setProfile)
      .catch((err) => setError(toErrorMessage(err, 'No se pudo cargar la ficha.')));
  }, [client.id]);

  if (error) return <ErrorState message={error} />;
  if (!profile) return <PageSkeleton />;

  function addTag() {
    const tag = tagInput.trim();
    if (!tag || !profile || profile.tags.includes(tag) || profile.tags.length >= 20) return;
    setProfile({ ...profile, tags: [...profile.tags, tag] });
    setTagInput('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      // Si quedo una etiqueta escrita sin confirmar, se incluye.
      const pending = tagInput.trim();
      const tags = pending && !profile.tags.includes(pending) ? [...profile.tags, pending] : profile.tags;
      setProfile(await updateProfileRequest(client.id, { ...profile, tags }));
      setTagInput('');
      toast.success('Datos guardados.');
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudieron guardar los datos.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="client-form" onSubmit={handleSubmit}>
      <p>
        <strong>
          {client.firstName} {client.lastName}
        </strong>
        <br />
        <span className="text-muted">
          {client.phone}
          {client.email ? ` · ${client.email}` : ''}
        </span>
      </p>

      <label htmlFor="birthDate">Fecha de nacimiento (opcional)</label>
      <input
        id="birthDate"
        type="date"
        value={profile.birthDate ?? ''}
        onChange={(e) => setProfile({ ...profile, birthDate: e.target.value || null })}
      />

      <label htmlFor="preferences">Preferencias</label>
      <textarea
        id="preferences"
        rows={3}
        maxLength={2000}
        placeholder="Ej: le gusta el degradé bajo, no usa gel, café sin azúcar"
        value={profile.preferences ?? ''}
        onChange={(e) => setProfile({ ...profile, preferences: e.target.value || null })}
      />

      <label htmlFor="tag">Etiquetas</label>
      <div className="quick-chips" style={{ marginBottom: 8 }}>
        {profile.tags.map((tag) => (
          <button
            key={tag}
            type="button"
            className="quick-chip active"
            title="Quitar etiqueta"
            onClick={() => setProfile({ ...profile, tags: profile.tags.filter((t) => t !== tag) })}
          >
            {tag} ×
          </button>
        ))}
        {profile.tags.length === 0 && <span className="text-muted">Sin etiquetas</span>}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          id="tag"
          value={tagInput}
          maxLength={30}
          placeholder="Ej: VIP, barba, alergia al látex"
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTag();
            }
          }}
        />
        <button type="button" onClick={addTag}>
          Agregar
        </button>
      </div>

      <div className="client-form-actions">
        <button type="submit" disabled={saving}>
          {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}
