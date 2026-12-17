import { lazy } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { LazyRoute as Lazy } from '../../components/LazyRoute';

const TurnosPage = lazy(() => import('./TurnosPage').then((m) => ({ default: m.TurnosPage })));

// "Horarios" salio de las pestañas de la Agenda y paso a Equipo: el enlace viejo
// (/admin/turnos?tab=horarios) sigue funcionando y redirige a la ruta nueva.
export function TurnosRoute() {
  const [params] = useSearchParams();
  if (params.get('tab') === 'horarios') return <Navigate to="/admin/equipo/horarios" replace />;
  return (
    <Lazy>
      <TurnosPage />
    </Lazy>
  );
}
