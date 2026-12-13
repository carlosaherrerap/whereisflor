import * as Dialog from '@radix-ui/react-dialog';
import { Printer, FileDown, X, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  formatPen,
  formatQty,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '@donde-flor/shared';
import type { SaleDto, StoreConfigDto } from '../types';
import { downloadTicketPdf } from '../lib/ticket-pdf';

interface ReceiptDialogProps {
  sale: SaleDto | null;
  storeConfig: StoreConfigDto | null;
  open: boolean;
  onClose: () => void;
}

export function ReceiptDialog({ sale, storeConfig, open, onClose }: ReceiptDialogProps) {
  if (!sale) return null;

  const formattedDate = new Date(sale.serverCreatedAt).toLocaleString('es-PE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const paymentLabel =
    PAYMENT_METHOD_LABELS[sale.metodoPago as PaymentMethod] ?? sale.metodoPago;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="fixed inset-0 z-40 no-print"
          style={{ backgroundColor: 'rgba(54, 45, 41, 0.38)' }}
        />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[94vw] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border p-5 outline-none"
          style={{ backgroundColor: 'var(--df-base)', borderColor: '#E2D7C5' }}
        >
          <div className="mb-3 flex items-center justify-between no-print">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5" style={{ color: 'var(--df-sage)' }} />
              <Dialog.Title className="font-display text-xl font-extrabold text-[#362D29]">
                Ticket Emitido
              </Dialog.Title>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-[#6B625B] transition-colors duration-150 ease-linear hover:bg-[#E7E1D3] cursor-pointer"
              aria-label="Cerrar ventana"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div
            id="ticket-print-area"
            className="rounded-2xl border p-4 font-tabular text-sm"
            style={{ backgroundColor: 'var(--df-surface-paper)', borderColor: '#E5DAC8' }}
          >
            <div className="border-b border-dashed border-[#CFC7B8] pb-3 text-center">
              <div className="font-display text-2xl font-extrabold text-[#362D29]">
                {storeConfig?.nombreComercial || 'Donde Flor'}
              </div>
              {storeConfig?.ruc ? (
                <p className="text-xs text-[#6B625B]">RUC: {storeConfig.ruc}</p>
              ) : (
                <p className="text-xs text-[#6B625B]">Comprobante Interno de Compra</p>
              )}
              {storeConfig?.direccion ? (
                <p className="text-xs text-[#6B625B]">{storeConfig.direccion}</p>
              ) : null}
              <p className="mt-1.5 text-sm font-extrabold text-[#362D29]">
                TICKET {sale.numeroComprobante}
              </p>
              <p className="text-xs text-[#6B625B]">
                {formattedDate} | Caja {sale.terminalPrefijo} | {sale.cajero.nombreCompleto}
              </p>
              {sale.clienteNombre && (
                <p className="mt-1 text-xs font-bold text-[#362D29]">
                  Cliente: {sale.clienteNombre}
                </p>
              )}
              <p
                className="mt-1 inline-block rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold"
                style={{ backgroundColor: '#F5EFE6', color: '#362D29' }}
              >
                Pago: {paymentLabel}
              </p>
            </div>

            {sale.tieneAlertaStock ? (
              <div
                className="mt-3 flex items-start gap-2 rounded-xl p-2.5 text-xs"
                style={{ backgroundColor: 'var(--df-ochre-tint)', color: '#362D29' }}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--df-ochre)' }} />
                <div>
                  <span className="font-bold">Venta registrada bajo alerta de stock:</span>{' '}
                  {sale.notaAlerta || 'Conciliacion pendiente.'}
                </div>
              </div>
            ) : null}

            <div className="mt-3 space-y-2.5 border-b border-dashed border-[#CFC7B8] pb-3">
              {sale.items.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[#362D29]">{item.nombreSnapshot}</div>
                    <div className="text-[11px] font-medium text-[#6B625B]">
                      {item.detalleSnapshot || item.codigoSnapshot} ({item.codigoSnapshot})
                    </div>
                    <div className="text-xs text-[#6B625B]">
                      {formatQty(item.cantidad, true)} {item.unidadSnapshot} x{' '}
                      {formatPen(item.precioUnitario)}
                    </div>
                  </div>
                  <div className="shrink-0 font-bold text-[#362D29]">
                    {formatPen(item.subtotal)}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between text-[#6B625B]">
                <span>Subtotal</span>
                <span>{formatPen(sale.subtotal)}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-[#362D29]">
                <span>TOTAL ({paymentLabel})</span>
                <span className="font-display text-xl">{formatPen(sale.total)}</span>
              </div>

              {sale.metodoPago === 'EFECTIVO' ? (
                <>
                  <div className="flex justify-between pt-1 text-xs text-[#6B625B]">
                    <span>Efectivo recibido</span>
                    <span>{formatPen(sale.efectivoRecibido)}</span>
                  </div>
                  <div
                    className="flex justify-between text-sm font-bold"
                    style={{ color: 'var(--df-sage)' }}
                  >
                    <span>Vuelto</span>
                    <span>{formatPen(sale.vuelto)}</span>
                  </div>
                </>
              ) : (
                <div
                  className="flex justify-between pt-1 text-xs font-bold"
                  style={{ color: 'var(--df-sage)' }}
                >
                  <span>Cobro verificado ({paymentLabel})</span>
                  <span>{formatPen(sale.total)}</span>
                </div>
              )}
            </div>

            <p className="mt-4 text-center text-[11px] text-[#6B625B]">
              Gracias por comprar en {storeConfig?.nombreComercial || 'Donde Flor'}.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 no-print">
            <button
              type="button"
              onClick={() => downloadTicketPdf(sale, storeConfig)}
              className="flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-extrabold text-[#362D29] transition-colors duration-150 ease-linear hover:bg-[#EFE7DA] cursor-pointer"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#DDD2C0' }}
            >
              <FileDown className="h-4 w-4 text-[#FF714E]" />
              Descargar PDF 80mm
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-extrabold text-[#362D29] transition-colors duration-150 ease-linear hover:bg-[#EFE7DA] cursor-pointer"
              style={{ backgroundColor: '#FAF4EB', borderColor: '#DDD2C0' }}
            >
              <Printer className="h-4 w-4" />
              Imprimir
            </button>
            <button
              type="button"
              onClick={onClose}
              className="font-display col-span-2 rounded-xl px-4 py-3 text-sm font-extrabold text-white transition-opacity duration-150 ease-linear hover:opacity-95 cursor-pointer"
              style={{ backgroundColor: 'var(--df-accent)' }}
            >
              Nueva Venta
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
