// Cliente.phone es texto libre (ver clients.schema.ts) - normaliza a "solo
// digitos, con codigo de pais" para la API de WhatsApp. Best-effort: si el
// numero ya trae codigo de pais lo respeta, si no le antepone el default.
export function normalizePhone(phone: string, defaultCountryCode: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.startsWith(defaultCountryCode) ? digits : `${defaultCountryCode}${digits}`;
}

// Argentina: WhatsApp entrega los moviles como "549XXXXXXXXXX" (con el 9) pero
// la gente los carga como "54XXXXXXXXXX". Para COMPARAR un numero entrante
// contra uno cargado a mano se quita ese 9 de los moviles argentinos.
export function comparablePhone(phone: string, defaultCountryCode: string): string {
  const normalized = normalizePhone(phone, defaultCountryCode);
  if (defaultCountryCode === '54' && normalized.startsWith('549')) {
    return `54${normalized.slice(3)}`;
  }
  return normalized;
}

export function samePhone(a: string, b: string, defaultCountryCode: string): boolean {
  return comparablePhone(a, defaultCountryCode) === comparablePhone(b, defaultCountryCode);
}
