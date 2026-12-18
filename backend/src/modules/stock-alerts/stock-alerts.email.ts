// Armado de los emails de alertas de stock. Sin dependencias: HTML simple y
// con los textos escapados (los nombres de articulo los carga el negocio).

export interface AlertEmailArticle {
  name: string;
  stock: number;
  stockMinimo: number | null;
  stockCritico: number | null;
  level: 'critico' | 'bajo';
  daysRemaining?: number | null;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function daysLabel(days: number | null | undefined): string {
  if (days === undefined) return '';
  if (days === null) return ' · sin ventas en 30 dias';
  if (days === 0) return ' · se agoto';
  return ` · alcanza para ~${days} dia${days === 1 ? '' : 's'}`;
}

function listHtml(items: AlertEmailArticle[]): string {
  return `<ul>${items
    .map(
      (a) =>
        `<li><strong>${escapeHtml(a.name)}</strong>: quedan ${a.stock}` +
        `${a.stockCritico !== null ? ` (critico: ${a.stockCritico})` : ''}${daysLabel(a.daysRemaining)}</li>`
    )
    .join('')}</ul>`;
}

export function buildCriticalEmail(businessName: string, items: AlertEmailArticle[]) {
  return {
    subject: `${items.length === 1 ? '1 articulo llego' : `${items.length} articulos llegaron`} a stock critico - ${businessName}`,
    html:
      `<p>Hola! En <strong>${escapeHtml(businessName)}</strong> estos articulos cruzaron el stock critico:</p>` +
      `${listHtml(items)}<p>Revisa el centro de alertas de Kort para armar la orden de compra.</p>`,
  };
}

export function buildDigestEmail(businessName: string, items: AlertEmailArticle[]) {
  const critical = items.filter((i) => i.level === 'critico');
  const low = items.filter((i) => i.level === 'bajo');
  return {
    subject: `Resumen de stock: ${critical.length} critico${critical.length === 1 ? '' : 's'}, ${low.length} en minimo - ${businessName}`,
    html:
      `<p>Resumen diario de stock de <strong>${escapeHtml(businessName)}</strong>.</p>` +
      (critical.length ? `<h3>Criticos</h3>${listHtml(critical)}` : '') +
      (low.length ? `<h3>Por debajo del minimo</h3>${listHtml(low)}` : '') +
      '<p>Podes crear las ordenes de compra desde el centro de alertas de Kort.</p>',
  };
}
