import ExcelJS from 'exceljs';
import {
  applyExcelBranding,
  drawPdfHeader,
  drawPdfTable,
  loadReportBranding,
  styleExcelTable,
  type PdfTableColumn,
} from '../reports/report-branding.js';
import { currencyFormatter, renderPdf } from '../reports/reports.service.js';
import type { getLiquidationView } from './commissions.service.js';

type LiquidationView = Awaited<ReturnType<typeof getLiquidationView>>;

interface ExportRow {
  barbero: string;
  estado: string;
  servicesCount: number;
  servicesTotal: number;
  servicesCommission: number;
  productsTotal: number;
  productsCommission: number;
  tipsTotal: number;
  totalToPay: number;
}

function formatDay(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

// Pendientes (calculados hoy) y pagadas (foto del cierre) en una sola tabla.
function toRows(view: LiquidationView): ExportRow[] {
  const pending = view.pending
    .filter((r) => r.servicesCount > 0 || r.productsCount > 0)
    .map((r) => ({ barbero: r.barberoNombre, estado: 'Pendiente', ...r }));
  const closed = view.closed.map((l) => ({
    barbero: l.barberoNombre,
    estado: `Pagada ${formatDay(l.paidAt.toISOString().slice(0, 10))}`,
    ...l,
  }));
  return [...pending, ...closed].map((r) => ({
    barbero: r.barbero,
    estado: r.estado,
    servicesCount: r.servicesCount,
    servicesTotal: r.servicesTotal,
    servicesCommission: r.servicesCommission,
    productsTotal: r.productsTotal,
    productsCommission: r.productsCommission,
    tipsTotal: r.tipsTotal,
    totalToPay: r.totalToPay,
  }));
}

export async function buildLiquidationExcel(view: LiquidationView) {
  const rows = toRows(view);
  const branding = await loadReportBranding();

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Liquidacion');
  const columns = [
    { header: 'Barbero', key: 'barbero', width: 26 },
    { header: 'Estado', key: 'estado', width: 18 },
    { header: 'Servicios', key: 'servicesCount', width: 11 },
    { header: 'Facturado servicios', key: 'servicesTotal', width: 19 },
    { header: 'Comision servicios', key: 'servicesCommission', width: 19 },
    { header: 'Venta productos', key: 'productsTotal', width: 16 },
    { header: 'Comision productos', key: 'productsCommission', width: 19 },
    { header: 'Propinas', key: 'tipsTotal', width: 13 },
    { header: 'Total a pagar', key: 'totalToPay', width: 15 },
  ];
  sheet.columns = columns;
  for (const row of rows) sheet.addRow(row);
  for (const key of ['servicesTotal', 'servicesCommission', 'productsTotal', 'productsCommission', 'tipsTotal', 'totalToPay']) {
    sheet.getColumn(key).numFmt = '"$"#,##0';
  }

  const { headerRowNumber } = applyExcelBranding(
    workbook,
    sheet,
    branding,
    `Liquidacion ${formatDay(view.desde)} a ${formatDay(view.hasta)}`,
    columns.length
  );
  styleExcelTable(sheet, headerRowNumber, columns.length);
  return workbook.xlsx.writeBuffer();
}

const PDF_COLUMNS: PdfTableColumn[] = [
  { header: 'Barbero', width: 92 },
  { header: 'Estado', width: 68 },
  { header: 'Serv.', width: 32, align: 'right' },
  { header: 'Facturado', width: 62, align: 'right' },
  { header: 'Com. serv.', width: 58, align: 'right' },
  { header: 'Com. prod.', width: 58, align: 'right' },
  { header: 'Propinas', width: 54, align: 'right' },
  { header: 'A pagar', width: 62, align: 'right' },
];

export async function buildLiquidationPdf(view: LiquidationView) {
  const rows = toRows(view);
  const branding = await loadReportBranding();

  return renderPdf((doc) => {
    const y = drawPdfHeader(
      doc,
      branding,
      'Liquidacion de comisiones',
      `Periodo: ${formatDay(view.desde)} a ${formatDay(view.hasta)}`
    );
    if (rows.length === 0) {
      doc
        .font('Helvetica')
        .fontSize(10)
        .fillColor('#111111')
        .text('No hay cortes ni ventas en el periodo.', doc.page.margins.left, y);
      return;
    }
    drawPdfTable(
      doc,
      PDF_COLUMNS,
      rows.map((r) => [
        r.barbero,
        r.estado,
        String(r.servicesCount),
        currencyFormatter.format(r.servicesTotal),
        currencyFormatter.format(r.servicesCommission),
        currencyFormatter.format(r.productsCommission),
        currencyFormatter.format(r.tipsTotal),
        currencyFormatter.format(r.totalToPay),
      ]),
      y
    );
  });
}
