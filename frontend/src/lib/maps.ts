// Ubicacion de la barberia en el sitio publico. El dueño puede pegar:
//  - el link de "Compartir" de Google Maps (maps.app.goo.gl/... o google.com/maps/...)
//  - o el codigo de "Insertar un mapa" (<iframe ... src="...">): se extrae el src.
// Con un link largo se saca el punto exacto (coordenadas) para el mapa
// incrustado; un link corto (maps.app.goo.gl) no se puede resolver desde el
// navegador, asi que ahi el mapa incrustado sigue buscando por direccion y el
// boton "Como llegar" abre el link exacto.

/** Si pegaron el codigo de "Insertar un mapa", se queda con la URL del src. */
export function normalizeMapInput(raw: string): string {
  const text = raw.trim();
  if (!/<iframe/i.test(text)) return text;
  const src = text.match(/src\s*=\s*["']([^"']+)["']/i);
  return src ? src[1].replace(/&amp;/g, '&') : text;
}

function coordsFromUrl(url: string): { lat: string; lng: string } | null {
  const patterns: RegExp[] = [
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, // link largo de un lugar
    /!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/, // embed (orden lng, lat)
    /@(-?\d+\.\d+),(-?\d+\.\d+)/, // centro de la vista
    /[?&](?:q|query|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/,
  ];
  for (let i = 0; i < patterns.length; i += 1) {
    const match = url.match(patterns[i]);
    if (match) {
      // El patron 2 viene como (lng, lat): se invierte.
      return i === 1 ? { lat: match[2], lng: match[1] } : { lat: match[1], lng: match[2] };
    }
  }
  return null;
}

const mapsSearch = (query: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
const mapsEmbed = (query: string) => `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`;

export interface MapLinks {
  /** src del iframe del mapa incrustado (null = no hay nada para mostrar). */
  embedSrc: string | null;
  /** Enlace "Como llegar" (null = no hay nada para abrir). */
  href: string | null;
}

export function resolveMapLinks(mapUrl: string | undefined, address: string | undefined): MapLinks {
  const link = mapUrl?.trim();
  const addr = address?.trim();

  if (link) {
    const coords = coordsFromUrl(link);
    const isEmbed = /\/maps\/embed/.test(link);
    const point = coords ? `${coords.lat},${coords.lng}` : null;
    return {
      embedSrc: isEmbed ? link : point ? mapsEmbed(point) : addr ? mapsEmbed(addr) : null,
      href: isEmbed ? (point ? mapsSearch(point) : addr ? mapsSearch(addr) : null) : link,
    };
  }
  return { embedSrc: addr ? mapsEmbed(addr) : null, href: addr ? mapsSearch(addr) : null };
}
