// Color por barbero: paleta de 6 (--barber-1..6 en theme.css, con variante
// oscura) asignada por indice sobre los ids ordenados, asi cada barbero
// conserva su color en todas las pantallas y dispositivos mientras el equipo
// no cambie. Con mas de 6 barberos los colores se reciclan.
const PALETTE_SIZE = 6;

export function barberoColorMap(barberoIds: string[]): Map<string, string> {
  const sorted = [...new Set(barberoIds)].sort();
  return new Map(sorted.map((id, index) => [id, `var(--barber-${(index % PALETTE_SIZE) + 1})`]));
}

export function barberoInicial(firstName?: string): string {
  return (firstName?.trim()[0] ?? '?').toUpperCase();
}
