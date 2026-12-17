// Arma el link de WhatsApp (wa.me) para un telefono guardado tal como lo
// cargaron (ej. "11 5555-0101", "011 15 5555 0101" o "+54 9 11 5555 0101").
// Sin codigo de pais se asume Argentina (54 9 + area + numero).
export function whatsappLink(phone: string, message?: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (!digits.startsWith('54')) {
    digits = digits.replace(/^0+/, '');
    // "15" de celular despues del codigo de area: wa.me no lo lleva. Un numero
    // nacional (area + abonado) tiene 10 digitos; solo si hay de mas se trata
    // de ese "15" - si no, un "15" dentro de un numero valido se mutilaria.
    if (digits.length > 10) {
      digits = digits.replace(/^(\d{2,4})15(\d{6,8})$/, '$1$2');
    }
    digits = `549${digits}`;
  }
  const text = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${digits}${text}`;
}
