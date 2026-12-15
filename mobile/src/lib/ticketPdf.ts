import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { PAYMENT_LABELS, type PaymentMethod, type SaleRecord, type StoreConfigItem } from '../types';
import { formatPen, formatQty } from './uuid';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildThermalTicketHtml(
  sale: SaleRecord,
  storeConfig: StoreConfigItem | null,
): string {
  const storeName = escapeHtml(storeConfig?.nombreComercial || 'Donde Flor');
  const formattedDate = new Date(sale.serverCreatedAt).toLocaleString('es-PE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const paymentLabel = escapeHtml(
    PAYMENT_LABELS[sale.metodoPago as PaymentMethod] ?? sale.metodoPago,
  );

  const itemsHtml = sale.items
    .map((item) => {
      const detail = escapeHtml(
        `${item.detalleSnapshot || item.codigoSnapshot} (${item.codigoSnapshot})`,
      );
      return `
        <tr>
          <td style="padding: 4px 0; vertical-align: top;">
            <div style="font-weight: 700; font-size: 11px;">${escapeHtml(item.nombreSnapshot)}</div>
            <div style="font-size: 9px; color: #555;">${detail}</div>
            <div style="font-size: 10px; color: #444;">
              ${formatQty(item.cantidad, true)} ${escapeHtml(item.unidadSnapshot)} x ${formatPen(item.precioUnitario)}
            </div>
          </td>
          <td style="padding: 4px 0; text-align: right; font-weight: 700; font-size: 11px; white-space: nowrap; vertical-align: top;">
            ${formatPen(item.subtotal)}
          </td>
        </tr>
      `;
    })
    .join('');

  const paymentBlock =
    sale.metodoPago === 'EFECTIVO'
      ? `
        <div class="row"><span>Efectivo recibido</span><span>${formatPen(sale.efectivoRecibido)}</span></div>
        <div class="row bold"><span>Vuelto</span><span>${formatPen(sale.vuelto)}</span></div>
      `
      : `
        <div class="row bold"><span>Cobro verificado (${paymentLabel})</span><span>${formatPen(sale.total)}</span></div>
      `;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    @page { margin: 4mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      color: #222;
      margin: 0 auto;
      padding: 6px;
      max-width: 74mm;
    }
    .center { text-align: center; }
    .title { font-size: 16px; font-weight: 800; margin: 0; }
    .sub { font-size: 10px; color: #555; margin: 2px 0; }
    .ticket-no { font-size: 12px; font-weight: 800; margin: 6px 0 2px; }
    .sep { border-top: 1px dashed #888; margin: 8px 0; }
    table { width: 100%; border-collapse: collapse; }
    .row { display: flex; justify-content: space-between; font-size: 11px; margin: 3px 0; }
    .total { font-size: 14px; font-weight: 800; margin: 6px 0; }
    .bold { font-weight: 700; }
    .alert { background: #F7EEDB; border: 1px solid #E3D1AE; padding: 5px; font-size: 9px; margin: 6px 0; }
  </style>
</head>
<body>
  <div class="center">
    <p class="title">${storeName}</p>
    ${storeConfig?.ruc ? `<p class="sub">RUC: ${escapeHtml(storeConfig.ruc)}</p>` : '<p class="sub">Comprobante Interno de Compra</p>'}
    ${storeConfig?.direccion ? `<p class="sub">${escapeHtml(storeConfig.direccion)}</p>` : ''}
    ${storeConfig?.telefono ? `<p class="sub">Tel: ${escapeHtml(storeConfig.telefono)}</p>` : ''}
    <p class="ticket-no">TICKET ${escapeHtml(sale.numeroComprobante)}</p>
    <p class="sub">${escapeHtml(formattedDate)} | Caja ${escapeHtml(sale.terminalPrefijo)} | ${escapeHtml(sale.cajero.nombreCompleto)}</p>
    ${sale.clienteNombre ? `<p class="sub bold">Cliente: ${escapeHtml(sale.clienteNombre)}</p>` : ''}
    <p class="sub bold">Pago: ${paymentLabel}</p>
  </div>

  ${
    sale.tieneAlertaStock
      ? `<div class="alert"><strong>Venta bajo alerta de stock:</strong> ${escapeHtml(sale.notaAlerta || 'Conciliacion pendiente.')}</div>`
      : ''
  }

  <div class="sep"></div>
  <table>${itemsHtml}</table>
  <div class="sep"></div>

  <div class="row"><span>Subtotal</span><span>${formatPen(sale.subtotal)}</span></div>
  <div class="row total"><span>TOTAL (${paymentLabel})</span><span>${formatPen(sale.total)}</span></div>
  ${paymentBlock}

  <div class="sep"></div>
  <p class="center sub">Gracias por comprar en ${storeName}.</p>
</body>
</html>`;
}

export async function printThermalTicket(
  sale: SaleRecord,
  storeConfig: StoreConfigItem | null,
): Promise<void> {
  const html = buildThermalTicketHtml(sale, storeConfig);
  await Print.printAsync({ html });
}

export async function shareThermalTicketPdf(
  sale: SaleRecord,
  storeConfig: StoreConfigItem | null,
): Promise<void> {
  const html = buildThermalTicketHtml(sale, storeConfig);
  const estimatedHeight = Math.max(420, 280 + sale.items.length * 52);

  let pdfUri: string;
  try {
    const res = await Print.printToFileAsync({
      html,
      width: 226,
      height: estimatedHeight,
    });
    pdfUri = res.uri;
  } catch {
    // Fallback con tamano de pagina estandar Android si el motor WebView rechaza ancho 80mm
    const res = await Print.printToFileAsync({ html });
    pdfUri = res.uri;
  }

  // Copiar a un nombre legible Ticket_<numero>.pdf dentro de cache si es posible
  let shareUri = pdfUri;
  try {
    const safeName = `Ticket_${sale.numeroComprobante.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    const src = new File(pdfUri);
    const dst = new File(Paths.cache, safeName);
    if (dst.exists) {
      dst.delete();
    }
    src.copy(dst);
    shareUri = dst.uri;
  } catch {
    shareUri = pdfUri;
  }

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(shareUri, {
      mimeType: 'application/pdf',
      dialogTitle: `Ticket ${sale.numeroComprobante}`,
      UTI: 'com.adobe.pdf',
    });
  } else {
    await Print.printAsync({ html });
  }
}
