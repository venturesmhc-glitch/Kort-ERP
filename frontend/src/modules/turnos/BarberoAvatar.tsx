import type { CSSProperties } from 'react';

interface BarberoAvatarProps {
  inicial: string;
  color: string;
  // Sobre fondo oscuro (fila "en silla"): circulo claro con la inicial de color.
  inverso?: boolean;
}

export function BarberoAvatar({ inicial, color, inverso }: BarberoAvatarProps) {
  return (
    <span
      className={`agd-avatar${inverso ? ' agd-avatar--inverso' : ''}`}
      style={{ '--agd-barber': color } as CSSProperties}
      aria-hidden="true"
    >
      {inicial}
    </span>
  );
}
