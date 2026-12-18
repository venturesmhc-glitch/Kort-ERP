import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  deletePhotoRequest,
  getProfileRequest,
  listPhotosRequest,
  openPrivateFile,
  photoFilePath,
  updateProfileRequest,
  uploadPhotoRequest,
  type ClientPhoto,
  type ClientProfile,
  type PhotoKind,
} from './clientRecords.api';
import { PrivateImage } from './PrivateImage';
import { EmptyState, ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';
import { formatDate } from '../../lib/format';

const KIND_LABELS: Record<PhotoKind, string> = { BEFORE: 'Antes', AFTER: 'Despues', OTHER: 'Otra' };

export function NotasFotosTab({ clientId }: { clientId: string }) {
  const toast = useToast();
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [photos, setPhotos] = useState<ClientPhoto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [kind, setKind] = useState<PhotoKind>('AFTER');
  const [photoNote, setPhotoNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const [p, list] = await Promise.all([getProfileRequest(clientId), listPhotosRequest(clientId)]);
      setProfile(p);
      setPhotos(list);
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudo cargar la ficha.'));
    }
  }, [clientId]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState message={error} />;
  if (!profile || !photos) return <PageSkeleton />;

  async function saveNotes(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingNotes(true);
    try {
      setProfile(await updateProfileRequest(clientId, profile));
      toast.success('Notas guardadas.');
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudieron guardar las notas.'));
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleUpload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await uploadPhotoRequest(clientId, file, { kind, note: photoNote.trim() || undefined });
      setPhotoNote('');
      if (fileRef.current) fileRef.current.value = '';
      setPhotos(await listPhotosRequest(clientId));
      toast.success('Foto agregada.');
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo subir la foto.'));
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(photo: ClientPhoto) {
    if (!confirm('¿Eliminar esta foto?')) return;
    try {
      await deletePhotoRequest(photo.id);
      setPhotos((prev) => prev?.filter((p) => p.id !== photo.id) ?? null);
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo eliminar la foto.'));
    }
  }

  return (
    <div>
      <form className="client-form" onSubmit={saveNotes}>
        <label htmlFor="notes">Notas internas</label>
        <textarea
          id="notes"
          rows={4}
          maxLength={4000}
          placeholder="Solo las ve el equipo. Ej: llega siempre tarde, prefiere que le avisen por WhatsApp"
          value={profile.notes ?? ''}
          onChange={(e) => setProfile({ ...profile, notes: e.target.value || null })}
        />
        <div className="client-form-actions">
          <button type="submit" disabled={savingNotes}>
            {savingNotes ? 'Guardando...' : 'Guardar notas'}
          </button>
        </div>
      </form>

      <h2>Fotos de trabajos</h2>
      <div className="client-form" style={{ marginBottom: '1rem' }}>
        <label htmlFor="photoFile">Agregar foto</label>
        <input id="photoFile" ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" />
        <div className="quick-chips" role="group" aria-label="Tipo de foto">
          {(Object.keys(KIND_LABELS) as PhotoKind[]).map((k) => (
            <button
              key={k}
              type="button"
              className={`quick-chip${kind === k ? ' active' : ''}`}
              onClick={() => setKind(k)}
            >
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
        <input
          aria-label="Nota de la foto"
          placeholder="Nota (opcional)"
          maxLength={500}
          value={photoNote}
          onChange={(e) => setPhotoNote(e.target.value)}
        />
        <div className="client-form-actions">
          <button type="button" onClick={handleUpload} disabled={uploading}>
            {uploading ? 'Subiendo...' : 'Subir foto'}
          </button>
        </div>
      </div>

      {photos.length === 0 ? (
        <EmptyState message="Todavia no hay fotos de este cliente." />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
          {photos.map((photo) => (
            <figure key={photo.id} style={{ margin: 0 }}>
              <PrivateImage
                path={photoFilePath(photo.id)}
                alt={`Foto ${KIND_LABELS[photo.kind].toLowerCase()}`}
                onClick={() => openPrivateFile(photoFilePath(photo.id)).catch((err) => toast.error(toErrorMessage(err, 'No se pudo abrir la foto.')))}
              />
              <figcaption className="text-muted" style={{ fontSize: 13 }}>
                <strong>{KIND_LABELS[photo.kind]}</strong> · {formatDate((photo.cutAt ?? photo.createdAt).slice(0, 10))}
                {photo.tipoCorteNombre ? ` · ${photo.tipoCorteNombre}` : ''}
                {photo.note ? <><br />{photo.note}</> : null}
                {photo.canDelete && (
                  <>
                    <br />
                    <button type="button" className="client-picker-link" onClick={() => handleDelete(photo)}>
                      Eliminar
                    </button>
                  </>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
