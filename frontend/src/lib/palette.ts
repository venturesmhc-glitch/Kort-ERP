// Colores del negocio ("Datos del negocio") sobre la paleta base de
// theme/theme.css. De los dos que se eligen (primario y acento) salen el resto
// de las variantes, ajustadas para que el texto siempre se lea (AA).

type Rgb = [number, number, number];
export type PaletteTheme = 'light' | 'dark';

// Paleta de Kort. theme.css ya la trae afinada a mano para claro y oscuro: si el
// negocio usa estos colores no hay nada que recalcular.
export const KORT_COLORS = { primary: '#1f2a5a', secondary: '#2a3770', accent: '#f26b4f' };

function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function mix(from: Rgb, to: Rgb, t: number): Rgb {
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
}

const WHITE: Rgb = [255, 255, 255];
const INK: Rgb = [23, 23, 43]; // --color-text claro

// surface: la tarjeta sobre la que se apoya el color. toward: hacia donde se lo
// corre si no contrasta.
const THEMES: Record<PaletteTheme, { surface: Rgb; toward: Rgb }> = {
  light: { surface: WHITE, toward: [0, 0, 0] },
  dark: { surface: [23, 26, 46], toward: WHITE },
};

function ensureContrast(rgb: Rgb, surface: Rgb, toward: Rgb, min: number): Rgb {
  let current = rgb;
  for (let step = 0; step < 20 && contrastRatio(current, surface) < min; step++) {
    current = mix(current, toward, 0.1);
  }
  return current;
}

function textOn(background: Rgb): string {
  return toHex(contrastRatio(background, INK) >= contrastRatio(background, WHITE) ? INK : WHITE);
}

// Relleno (botones, riel): 3:1 contra la tarjeta. Tinta (texto): 4,5:1.
function variants(hex: string, kortHex: string, theme: PaletteTheme) {
  const rgb = parseHex(hex);
  if (!rgb || hex.toLowerCase() === kortHex) return null;
  const { surface, toward } = THEMES[theme];
  const fill = ensureContrast(rgb, surface, toward, 3);
  // La tinta tambien se usa sobre el fondo suave, que es el caso mas exigente.
  const background = mix(surface, fill, 0.12);
  return {
    fill: toHex(fill),
    onFill: textOn(fill),
    ink: toHex(ensureContrast(rgb, background, toward, 4.5)),
    background: toHex(background),
    border: toHex(mix(surface, fill, 0.4)),
  };
}

/** Variables CSS a pisar sobre theme.css. Vacio si el negocio usa la paleta de Kort. */
export function paletteOverrides(
  colors: { primary: string; accent: string },
  theme: PaletteTheme
): Record<string, string> {
  const primary = variants(colors.primary, KORT_COLORS.primary, theme);
  const accent = variants(colors.accent, KORT_COLORS.accent, theme);
  return {
    ...(primary && {
      '--color-primary': primary.fill,
      '--color-primary-contrast': primary.onFill,
      '--color-primary-soft': primary.onFill,
      '--color-primary-ink': primary.ink,
      '--chart-color-1': primary.ink,
    }),
    ...(accent && {
      '--color-accent': accent.fill,
      '--color-accent-contrast': accent.onFill,
      '--color-accent-ink': accent.ink,
      '--color-accent-bg': accent.background,
      '--color-accent-border': accent.border,
      '--chart-color-2': accent.fill,
    }),
  };
}
