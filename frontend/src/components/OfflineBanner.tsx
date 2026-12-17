import { useEffect, useState } from 'react';

// Aviso fijo cuando el navegador pierde la conexion. Las acciones de la agenda
// son optimistas y se deshacen si el servidor no responde, asi que conviene que
// el barbero sepa por que antes de que le falle un toque.
export function OfflineBanner() {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (online) return null;
  return (
    <div className="offline-banner" role="status">
      Sin conexion. Los cambios no se guardan hasta que vuelva.
    </div>
  );
}
