import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  consentFilePath,
  deleteConsentRequest,
  getAestheticRequest,
  listConsentsRequest,
  openPrivateFile,
  updateAestheticRequest,
  uploadConsentRequest,
  type AestheticRecord,
  type ClientConsent,
} from './clientRecords.api';
import { EmptyState, ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';
import { formatDate, todayIso } from '../../lib/format';

// DATOS DE SALUD: el backend solo responde a Encargado/Dev y al profesional que
// atendio al cliente; esta pestana ni se muestra a quien no tiene acceso.
export function EsteticaTab({ clientId }: { clientId: string }) {
  const toast = useToast();
  const [record, setRecord] = useState<AestheticRecord | null>(null);
  const [consents, setConsents] = useState<ClientConsent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [treatment, setTreatment] = useState('');
  const [signedAt, setSignedAt] = useState(todayIso);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([getAestheticRequest(clientId), listConsentsRequest(clientId)]);
      setRecord(r);
      setConsents(c);
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudieron cargar los datos de Estetica.'));
    }
  }, [clientId]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState message={error} />;
  if (!record || !consents) return <PageSkeleton />;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!record) return;
    setSaving(true);
    try {
      setRecord(await updateAestheticRequest(clientId, record));
      toast.success('Antecedentes guardados.');
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudieron guardar los antecedentes.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleUpload() {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      toast.error('Elegi el PDF o la foto del consentimiento.');
      return;
    }
    if (!treatment.trim()) {
      toast.error('Indica el tratamiento.');
      return;
    }
    setUploading(true);
    try {
      await uploadConsentRequest(clientId, file, treatment.trim(), signedAt);
      setTreatment('');
      if (fileRef.current) fileRef.current.value = '';
      setConsents(await listConsentsRequest(clientId));
      toast.success('Consentimiento cargado.');
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo cargar el consentimiento.'));
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(consent: ClientConsent) {
    if (!confirm(`¿Eliminar el consentimiento de ${consent.treatment}?`)) return;
    try {
      await deleteConsentRequest(consent.id);
      setConsents((prev) => prev?.filter((c) => c.id !== consent.id) ?? null);
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo eliminar el consentimiento.'));
    }
  }

  function field(key: keyof AestheticRecord, label: string, placeholder: string) {
    return (
      <>
        <label htmlFor={`est-${key}`}>{label}</label>
        <textarea
          id={`est-${key}`}
          rows={3}
          maxLength={4000}
          placeholder={placeholder}
          value={record?.[key] ?? ''}
          onChange={(e) => setRecord((prev) => (prev ? { ...prev, [key]: e.target.value || null } : prev))}
        />
      </>
    );
  }

  return (
    <div>
      <p className="text-muted">
        Datos de salud: solo los ven el Encargado, el Dev y el profesional que atendio a este cliente.
      </p>

      <form className="client-form" onSubmit={handleSave}>
        {field('allergies', 'Alergias', 'Ej: látex, níquel, tintura con PPD')}
        {field('previousTreatments', 'Tratamientos previos', 'Ej: alisado hace 3 meses')}
        {field('contraindications', 'Contraindicaciones', 'Ej: no aplicar químicos por dermatitis')}
        {field('notes', 'Observaciones', '')}
        <div className="client-form-actions">
          <button type="submit" disabled={saving}>
            {saving ? 'Guardando...' : 'Guardar antecedentes'}
          </button>
        </div>
      </form>

      <h2>Consentimientos firmados</h2>
      <div className="client-form" style={{ marginBottom: '1rem' }}>
        <label htmlFor="consentTreatment">Tratamiento</label>
        <input
          id="consentTreatment"
          value={treatment}
          maxLength={120}
          onChange={(e) => setTreatment(e.target.value)}
          placeholder="Ej: Alisado, Tintura, Botox capilar"
        />
        <label htmlFor="consentDate">Fecha de firma</label>
        <input id="consentDate" type="date" value={signedAt} onChange={(e) => setSignedAt(e.target.value)} />
        <label htmlFor="consentFile">Archivo (PDF o foto)</label>
        <input id="consentFile" ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" />
        <div className="client-form-actions">
          <button type="button" onClick={handleUpload} disabled={uploading}>
            {uploading ? 'Subiendo...' : 'Cargar consentimiento'}
          </button>
        </div>
      </div>

      {consents.length === 0 ? (
        <EmptyState message="No hay consentimientos cargados." />
      ) : (
        <div className="table-wrap table-wrap--cards">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tratamiento</th>
                <th>Firmado el</th>
                <th>Archivo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {consents.map((consent) => (
                <tr key={consent.id}>
                  <td data-label="Tratamiento">{consent.treatment}</td>
                  <td data-label="Firmado el">{formatDate(consent.signedAt)}</td>
                  <td data-label="Archivo">{consent.mimeType === 'application/pdf' ? 'PDF' : 'Foto'}</td>
                  <td className="data-table-actions" data-label="">
                    <button
                      type="button"
                      onClick={() =>
                        openPrivateFile(consentFilePath(consent.id)).catch((err) =>
                          toast.error(toErrorMessage(err, 'No se pudo abrir el archivo.'))
                        )
                      }
                    >
                      Ver
                    </button>
                    <button type="button" onClick={() => handleDelete(consent)}>
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
