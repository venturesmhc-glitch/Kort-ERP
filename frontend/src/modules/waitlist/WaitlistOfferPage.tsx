import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { bookOfferRequest, getOfferRequest, type BookedOffer, type WaitlistOffer } from './waitlist.api';
import { ErrorState, Skeleton, toErrorMessage } from '../../components/AsyncState';
import { useBusinessTheme } from '../../config/useBusinessTheme';

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString('es-AR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Argentina/Buenos_Aires',
  });
}

// Pagina del link del aviso de lista de espera (/t/:slug/espera/:token).
export function WaitlistOfferPage() {
  useBusinessTheme();
  const { slug, token } = useParams<{ slug: string; token: string }>();
  const [offer, setOffer] = useState<WaitlistOffer | null>(null);
  const [booked, setBooked] = useState<BookedOffer | null>(null);
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    getOfferRequest(token)
      .then(setOffer)
      .catch(() => setOffer(null))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleBook() {
    if (!token) return;
    setBooking(true);
    setError(null);
    try {
      setBooked(await bookOfferRequest(token));
    } catch (err) {
      setError(toErrorMessage(err, 'No se pudo reservar el horario.'));
    } finally {
      setBooking(false);
    }
  }

  return (
    <div className="wizard-shell">
      <div className="wizard-body">
        {loading ? (
          <Skeleton style={{ height: 120 }} />
        ) : booked ? (
          <>
            <h1>¡Turno reservado!</h1>
            <div className="wizard-summary-card">
              <div className="wizard-summary-row">
                <span className="wizard-summary-label">Cuando</span>
                <span>{formatWhen(booked.scheduledAt)}</span>
              </div>
              <div className="wizard-summary-row">
                <span className="wizard-summary-label">Con</span>
                <span>
                  {booked.barbero.firstName} {booked.barbero.lastName}
                </span>
              </div>
              <div className="wizard-summary-row">
                <span className="wizard-summary-label">Servicio</span>
                <span>{booked.tipoCorte.name}</span>
              </div>
              <div className="wizard-summary-row">
                <span className="wizard-summary-label">Código</span>
                <span>{booked.code}</span>
              </div>
            </div>
            <p className="wizard-note">Te avisamos por WhatsApp unas horas antes del turno.</p>
          </>
        ) : !offer || !offer.live || !offer.scheduledAt ? (
          <>
            <h1>Este aviso ya no está vigente</h1>
            <p className="text-muted">
              El horario venció o ya fue reservado. Podés reservar otro turno o volver a anotarte en la lista de espera.
            </p>
            <a className="button-primary wizard-cta" href={`/t/${slug}/turnos`}>
              Reservar un turno
            </a>
          </>
        ) : (
          <>
            <h1>¡Se liberó un horario, {offer.firstName}!</h1>
            {error && <ErrorState message={error} />}
            <div className="wizard-summary-card">
              <div className="wizard-summary-row">
                <span className="wizard-summary-label">Cuando</span>
                <span>{formatWhen(offer.scheduledAt)}</span>
              </div>
              {offer.barbero && (
                <div className="wizard-summary-row">
                  <span className="wizard-summary-label">Con</span>
                  <span>{offer.barbero}</span>
                </div>
              )}
              <div className="wizard-summary-row">
                <span className="wizard-summary-label">Servicio</span>
                <span>{offer.servicio}</span>
              </div>
            </div>
            <p className="wizard-note">
              Te lo guardamos hasta las{' '}
              {offer.expiresAt
                ? new Date(offer.expiresAt).toLocaleTimeString('es-AR', {
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'America/Argentina/Buenos_Aires',
                  })
                : '-'}
              . Después se ofrece a la siguiente persona.
            </p>
            <button type="button" className="button-primary wizard-cta" onClick={handleBook} disabled={booking}>
              {booking ? 'Reservando...' : 'Reservar este horario'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
