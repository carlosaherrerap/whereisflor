import { jsPDF } from 'jspdf';
import {
  formatPen,
  formatQty,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '@donde-flor/shared';
import type { SaleDto, StoreConfigDto } from '../types';

/**
 * Genera y descarga un ticket simple en formato termico de 80mm (PDF).
 * Funciona 100% offline en navegador.
 */
export function downloadTicketPdf(sale: SaleDto, storeConfig: StoreConfigDto | null): void {
  const widthMm = 80;
  const margin = 5;
  const contentWidth = widthMm - margin * 2;

  // Estimar altura dinamica segun cantidad de items
  const estimatedHeight = Math.max(120, 82 + sale.items.length * 14 + (sale.clienteNombre ? 8 : 0));

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, estimatedHeight],
  });

  let y = 8;

  const drawDivider = () => {
    doc.setDrawColor(160, 152, 142);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(margin, y, widthMm - margin, y);
    doc.setLineDashPattern([], 0);
    y += 4;
  };

  // Cabecera tienda
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(storeConfig?.nombreComercial || 'Donde Flor', widthMm / 2, y, { align: 'center' });
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (storeConfig?.ruc) {
    doc.text(`RUC: ${storeConfig.ruc}`, widthMm / 2, y, { align: 'center' });
    y += 3.8;
  } else {
    doc.text('Comprobante Interno de Compra', widthMm / 2, y, { align: 'center' });
    y += 3.8;
  }
  if (storeConfig?.direccion) {
    const addrLines = doc.splitTextToSize(storeConfig.direccion, contentWidth) as string[];
    doc.text(addrLines, widthMm / 2, y, { align: 'center' });
    y += addrLines.length * 3.5;
  }

  y += 1;
  drawDivider();

  // Metadatos del ticket
  const formattedDate = new Date(sale.serverCreatedAt).toLocaleString('es-PE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const paymentLabel =
    PAYMENT_METHOD_LABELS[sale.metodoPago as PaymentMethod] ?? sale.metodoPago;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`TICKET: ${sale.numeroComprobante}`, margin, y);
  y += 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Fecha: ${formattedDate}   Caja: ${sale.terminalPrefijo}`, margin, y);
  y += 3.8;
  doc.text(`Cajero: ${sale.cajero.nombreCompleto}`, margin, y);
  y += 3.8;

  if (sale.clienteNombre) {
    const clientLines = doc.splitTextToSize(`Cliente: ${sale.clienteNombre}`, contentWidth) as string[];
    doc.text(clientLines, margin, y);
    y += clientLines.length * 3.8;
  }

  doc.setFont('helvetica', 'bold');
  doc.text(`Metodo de pago: ${paymentLabel}`, margin, y);
  y += 4.2;

  drawDivider();

  // Encabezado de detalle
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('PRODUCTO / DETALLE', margin, y);
  doc.text('IMPORTE', widthMm - margin, y, { align: 'right' });
  y += 4;

  // Items
  for (const item of sale.items) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    const titleLines = doc.splitTextToSize(item.nombreSnapshot, contentWidth - 18) as string[];
    doc.text(titleLines, margin, y);
    doc.text(formatPen(item.subtotal), widthMm - margin, y, { align: 'right' });
    y += titleLines.length * 3.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const techDetail = item.detalleSnapshot || item.codigoSnapshot;
    const detailLines = doc.splitTextToSize(
      `${techDetail} (${item.codigoSnapshot})`,
      contentWidth,
    ) as string[];
    doc.text(detailLines, margin, y);
    y += detailLines.length * 3.3;

    doc.text(
      `${formatQty(item.cantidad, true)} ${item.unidadSnapshot} x ${formatPen(item.precioUnitario)}`,
      margin,
      y,
    );
    y += 4.3;
  }

  drawDivider();

  // Totales
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Subtotal:', margin, y);
  doc.text(formatPen(sale.subtotal), widthMm - margin, y, { align: 'right' });
  y += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TOTAL:', margin, y);
  doc.text(formatPen(sale.total), widthMm - margin, y, { align: 'right' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (sale.metodoPago === 'EFECTIVO') {
    doc.text('Efectivo recibido:', margin, y);
    doc.text(formatPen(sale.efectivoRecibido), widthMm - margin, y, { align: 'right' });
    y += 3.8;
    doc.setFont('helvetica', 'bold');
    doc.text('Vuelto:', margin, y);
    doc.text(formatPen(sale.vuelto), widthMm - margin, y, { align: 'right' });
    y += 4.5;
  } else {
    doc.text(`Pagado via ${paymentLabel}:`, margin, y);
    doc.text(formatPen(sale.total), widthMm - margin, y, { align: 'right' });
    y += 4.5;
  }

  drawDivider();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    `Gracias por su compra en ${storeConfig?.nombreComercial || 'Donde Flor'}.`,
    widthMm / 2,
    y,
    { align: 'center' },
  );

  doc.save(`ticket-${sale.numeroComprobante}.pdf`);
}
