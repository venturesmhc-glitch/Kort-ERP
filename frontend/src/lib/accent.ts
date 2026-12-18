// Acento del negocio para el rediseno (ver styles/ui-v2.css): del color
// principal de "Datos del negocio" salen --ac (acento), --acon (texto sobre el
// acento) y se ajusta cada variante (claro/oscuro) para cumplir contraste AA.

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE: [number, number, number] = [255, 255, 255];
const INK_LIGHT: [number, number, number] = [31, 27, 22]; // --tx claro
const INK_DARK: [number, number, number] = [27, 23, 16]; // --acon oscuro
// Superficies sobre las que se apoya el acento: tarjeta clara y tarjeta oscura.
const SURFACE_LIGHT: [number, number, number] = [255, 255, 255];
const SURFACE_DARK: [number, number, number] = [30, 27, 23];

function mix(from: [number, number, number], to: [number, number, number], t: number): [number, number, number] {
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
}

// Acerca el color hacia `toward` hasta lograr `min` de contraste contra `surface`.
function ensureContrast(
  rgb: [number, number, number],
  surface: [number, number, number],
  toward: [number, number, number],
  min: number
): [number, number, number] {
  let current = rgb;
  for (let step = 0; step < 20 && contrastRatio(current, surface) < min; step++) {
    current = mix(current, toward, 0.1);
  }
  return current;
}

// Texto sobre el acento: la tinta oscura o el blanco, el que mas contraste dé.
function onColor(bg: [number, number, number], ink: [number, number, number]) {
  return contrastRatio(bg, ink) >= contrastRatio(bg, WHITE) ? ink : WHITE;
}

export interface AccentVariables {
  '--biz-ac-l': string;
  '--biz-acon-l': string;
  '--biz-ac-d': string;
  '--biz-acon-d': string;
}

// null = color invalido: se usan los acentos por defecto de ui-v2.css.
export function accentVariables(primary: string): AccentVariables | null {
  const rgb = parseHex(primary);
  if (!rgb) return null;
  const light = ensureContrast(rgb, SURFACE_LIGHT, [0, 0, 0], 4.5);
  const dark = ensureContrast(rgb, SURFACE_DARK, [255, 255, 255], 4.5);
  return {
    '--biz-ac-l': toHex(light),
    '--biz-acon-l': toHex(onColor(light, INK_LIGHT)),
    '--biz-ac-d': toHex(dark),
    '--biz-acon-d': toHex(onColor(dark, INK_DARK)),
  };
}
