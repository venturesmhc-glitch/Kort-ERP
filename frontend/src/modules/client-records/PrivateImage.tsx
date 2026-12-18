import { useEffect, useState } from 'react';
import { apiFetchBlob } from '../../lib/apiClient';

interface PrivateImageProps {
  path: string;
  alt: string;
  onClick?: () => void;
}

// Imagen del storage privado: se pide con la sesion (un <img src> directo no
// puede) y se muestra como object URL. No existe una URL publica del archivo.
export function PrivateImage({ path, alt, onClick }: PrivateImageProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    apiFetchBlob(path)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  const box = {
    width: '100%',
    aspectRatio: '1 / 1',
    objectFit: 'cover' as const,
    borderRadius: 8,
    background: 'rgba(128,128,128,0.15)',
    display: 'block',
  };

  if (failed) return <div style={{ ...box, display: 'grid', placeItems: 'center' }} role="img" aria-label={alt}>No se pudo cargar</div>;
  if (!src) return <div style={box} aria-busy="true" />;
  return (
    <img
      src={src}
      alt={alt}
      style={{ ...box, cursor: onClick ? 'zoom-in' : undefined }}
      onClick={onClick}
    />
  );
}
