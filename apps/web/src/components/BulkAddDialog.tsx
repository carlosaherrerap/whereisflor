import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Scale, Coins, X } from 'lucide-react';
import { calcLineSubtotal, calcQtyFromAmount, formatPen, formatQty } from '@donde-flor/shared';
import type { ProductDto } from '../types';
import { MatteFloatingInput } from './MatteFloatingInput';

interface BulkAddDialogProps {
  product: ProductDto | null;
  open: boolean;
  onClose: () => void;
  onConfirm: (product: ProductDto, qty: number) => void;
}

export function BulkAddDialog({ product, open, onClose, onConfirm }: BulkAddDialogProps) {
  const [mode, setMode] = useState<'qty' | 'amount'>('qty');
  const [rawValue, setRawValue] = useState('0.500');

  useEffect(() => {
    if (product && open) {
      setMode('qty');
      setRawValue(product.permiteDecimal ? '0.500' : '1');
    }
  }, [product, open]);

  if (!product) return null;

  const numericVal = Number(rawValue);
  const validNum = Number.isFinite(numericVal) && numericVal > 0;

  let calculatedQty = 0;
  let calculatedTotal = 0;

  if (validNum) {
    if (mode === 'qty') {
      calculatedQty = product.permiteDecimal ? Number(numericVal.toFixed(3)) : Math.round(numericVal);
      calculatedTotal = calcLineSubtotal(calculatedQty, product.precioVenta);
    } else {
      calculatedQty = calcQtyFromAmount(numericVal, product.precioVenta);
      calculatedTotal = calcLineSubtotal(calculatedQty, product.precioVenta);
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validNum || calculatedQty <= 0) return;
    onConfirm(product, calculatedQty);
    onClose();
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="fixed inset-0 z-40"
          style={{ backgroundColor: 'rgba(54, 45, 41, 0.35)' }}
        />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl p-6 outline-none"
          style={{ backgroundColor: 'var(--df-base)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="font-display text-2xl font-bold text-[#362D29]">
                {product.nombre}
              </Dialog.Title>
              <p className="text-xs text-[#6B625B]">
                {formatPen(product.precioVenta)} por {product.unidadStockSimbolo} · Stock:{' '}
                {formatQty(product.stockActual, product.permiteDecimal)} {product.unidadStockSimbolo}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#6B625B] hover:bg-[#E7E1D3]"
              aria-label="Cerrar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {product.permiteVentaPorMonto ? (
            <div
              className="mt-4 grid grid-cols-2 gap-1 rounded-xl p-1"
              style={{ backgroundColor: 'var(--df-surface)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setMode('qty');
                  setRawValue('0.250');
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors duration-150 df-linear"
                style={{
                  backgroundColor: mode === 'qty' ? 'var(--df-accent)' : 'transparent',
                  color: 'var(--df-ink)',
                }}
              >
                <Scale className="h-3.5 w-3.5" />
                Por medida ({product.unidadStockSimbolo})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('amount');
                  setRawValue('1.50');
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors duration-150 df-linear"
                style={{
                  backgroundColor: mode === 'amount' ? 'var(--df-accent)' : 'transparent',
                  color: 'var(--df-ink)',
                }}
              >
                <Coins className="h-3.5 w-3.5" />
                Por monto (S/)
              </button>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <MatteFloatingInput
              label={
                mode === 'qty'
                  ? `Cantidad en ${product.unidadStockSimbolo}`
                  : 'Monto solicitado en Soles (S/)'
              }
              type="number"
              step={mode === 'qty' && product.permiteDecimal ? '0.001' : '0.10'}
              min="0.001"
              autoFocus
              value={rawValue}
              onChange={setRawValue}
            />

            <div className="flex flex-wrap gap-1.5">
              {(mode === 'qty' ? ['0.250', '0.500', '1', '2'] : ['1.00', '1.50', '2.00', '5.00']).map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRawValue(preset)}
                    className="rounded-lg px-3 py-1.5 text-xs font-bold font-tabular text-[#362D29] transition-colors duration-150 df-linear"
                    style={{ backgroundColor: 'var(--df-surface)' }}
                  >
                    {mode === 'qty' ? `${preset} ${product.unidadStockSimbolo}` : `S/ ${preset}`}
                  </button>
                ),
              )}
            </div>

            <div
              className="flex items-center justify-between rounded-xl px-4 py-3 font-tabular"
              style={{ backgroundColor: 'var(--df-surface)' }}
            >
              <div>
                <div className="text-[11px] uppercase tracking-wide text-[#6B625B]">Cantidad</div>
                <div className="text-base font-bold text-[#362D29]">
                  {formatQty(calculatedQty, product.permiteDecimal)} {product.unidadStockSimbolo}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-wide text-[#6B625B]">Subtotal</div>
                <div className="font-display text-xl font-bold text-[#362D29]">
                  {formatPen(calculatedTotal)}
                </div>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl py-2.5 text-sm font-semibold text-[#362D29]"
                style={{ backgroundColor: 'var(--df-surface-alt)' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!validNum || calculatedQty <= 0}
                className="flex-1 rounded-xl py-2.5 text-sm font-bold text-[#362D29] disabled:opacity-50"
                style={{ backgroundColor: 'var(--df-accent)' }}
              >
                Agregar al Ticket
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
