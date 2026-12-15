import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X, Upload } from 'lucide-react';
import { productInputSchema } from '@donde-flor/shared';
import type { CategoryDto, ProductDto, UnitDto } from '../types';
import { MatteFloatingInput } from './MatteFloatingInput';
import { apiRequest, ApiError } from '../lib/api';
import { normalizeBarcodeInput, useBarcodeAutoScan, useScannerConfig } from '../lib/scanner-config';

interface ProductFormDialogProps {
  open: boolean;
  product: ProductDto | null;
  categories: CategoryDto[];
  units: UnitDto[];
  canEditCost: boolean;
  initialBarcode?: string | null;
  onClose: () => void;
  onSaved: () => void;
}

export function ProductFormDialog({
  open,
  product,
  categories,
  units,
  canEditCost,
  initialBarcode,
  onClose,
  onSaved,
}: ProductFormDialogProps) {
  const [scannerConfig] = useScannerConfig();
  const [barcodeFeedback, setBarcodeFeedback] = useState<string | null>(null);
  const [codigoInterno, setCodigoInterno] = useState('');
  const [codigoBarras, setCodigoBarras] = useState('');
  const [nombre, setNombre] = useState('');
  const [presentacion, setPresentacion] = useState('');
  const [contenidoNeto, setContenidoNeto] = useState('');
  const [unidadContenido, setUnidadContenido] = useState('');
  const [variante, setVariante] = useState('');
  const [categoriaId, setCategoriaId] = useState<number>(1);
  const [unidadStockId, setUnidadStockId] = useState<number>(1);
  const [permiteDecimal, setPermiteDecimal] = useState(false);
  const [permiteVentaPorMonto, setPermiteVentaPorMonto] = useState(false);
  const [precioVenta, setPrecioVenta] = useState('');
  const [costoReferencia, setCostoReferencia] = useState('');
  const [stockActual, setStockActual] = useState('0');
  const [stockMinimo, setStockMinimo] = useState('5');
  const [stockPendienteAprobacion, setStockPendienteAprobacion] = useState('0');
  const [tipoAfectacionIgv, setTipoAfectacionIgv] = useState<'GRAVADO_18' | 'EXONERADO' | 'INAFECTO'>(
    'GRAVADO_18',
  );
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSelectedFiles([]);
    if (product) {
      setCodigoInterno(product.codigoInterno);
      setCodigoBarras(product.codigoBarras || '');
      setNombre(product.nombre);
      setPresentacion(product.presentacion || '');
      setContenidoNeto(product.contenidoNeto !== null ? String(product.contenidoNeto) : '');
      setUnidadContenido(product.unidadContenido || '');
      setVariante(product.variante || '');
      setCategoriaId(product.categoriaId);
      setUnidadStockId(product.unidadStockId);
      setPermiteDecimal(product.permiteDecimal);
      setPermiteVentaPorMonto(product.permiteVentaPorMonto);
      setPrecioVenta(String(product.precioVenta));
      setCostoReferencia(product.costoReferencia !== null ? String(product.costoReferencia) : '');
      setStockActual(String(product.stockActual));
      setStockMinimo(String(product.stockMinimo));
      setStockPendienteAprobacion(String(product.stockPendienteAprobacion));
      setTipoAfectacionIgv(
        (product.tipoAfectacionIgv as 'GRAVADO_18' | 'EXONERADO' | 'INAFECTO') || 'GRAVADO_18',
      );
      setBarcodeFeedback(null);
    } else {
      setCodigoInterno('');
      const seeded = initialBarcode ? normalizeBarcodeInput(initialBarcode) : '';
      setCodigoBarras(seeded);
      setBarcodeFeedback(seeded ? `Codigo listo: ${seeded}` : null);
      setNombre('');
      setPresentacion('');
      setContenidoNeto('');
      setUnidadContenido('');
      setVariante('');
      setCategoriaId(categories[0]?.id ?? 1);
      const defaultUnit = units[0];
      setUnidadStockId(defaultUnit?.id ?? 1);
      setPermiteDecimal(Boolean(defaultUnit?.permiteDecimal));
      setPermiteVentaPorMonto(Boolean(defaultUnit?.permiteDecimal));
      setPrecioVenta('');
      setCostoReferencia('');
      setStockActual('0');
      setStockMinimo('5');
      setStockPendienteAprobacion('0');
      setTipoAfectacionIgv('GRAVADO_18');
    }
  }, [open, product, categories, units, initialBarcode]);

  const { handleTextChange: handleBarcodeAutoChange, resetBurst: resetBarcodeBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig.triggerMode,
      allowSlowInput: true,
      onAutoScan: (code) => {
        setCodigoBarras(code);
        setBarcodeFeedback(`Lectura automatica detectada: ${code}`);
      },
    });

  const handleUnitChange = (newUnitId: number) => {
    setUnidadStockId(newUnitId);
    const found = units.find((u) => u.id === newUnitId);
    if (found) {
      setPermiteDecimal(found.permiteDecimal);
      if (!found.permiteDecimal) {
        setPermiteVentaPorMonto(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const payload = {
      codigoInterno: codigoInterno.trim() || null,
      codigoBarras: codigoBarras.trim() || null,
      nombre,
      presentacion: presentacion || null,
      contenidoNeto: contenidoNeto || null,
      unidadContenido: unidadContenido || null,
      variante: variante || null,
      categoriaId,
      unidadStockId,
      permiteDecimal,
      permiteVentaPorMonto,
      precioVenta,
      costoReferencia: canEditCost && costoReferencia ? costoReferencia : null,
      stockActual,
      stockMinimo,
      stockPendienteAprobacion,
      tipoAfectacionIgv,
      visibleEcommerce: true,
      activo: product ? product.activo : true,
    };

    const parsed = productInputSchema.safeParse(payload);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Revisa los campos ingresados.');
      return;
    }

    setSaving(true);
    try {
      let savedProductId = product?.id ?? null;
      if (product) {
        await apiRequest(`/api/products/${product.id}`, {
          method: 'PUT',
          body: JSON.stringify(parsed.data),
        });
      } else {
        const res = await apiRequest<{ product: ProductDto }>('/api/products', {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        });
        savedProductId = res.product.id;
      }

      if (savedProductId && selectedFiles.length > 0) {
        const formData = new FormData();
        selectedFiles.slice(0, 10).forEach((file) => {
          formData.append('files', file);
        });
        await apiRequest(`/api/products/${savedProductId}/images`, {
          method: 'POST',
          body: formData,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo guardar el producto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="fixed inset-0 z-40"
          style={{ backgroundColor: 'rgba(54, 45, 41, 0.35)' }}
        />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[95vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl p-6 outline-none"
          style={{ backgroundColor: 'var(--df-base)' }}
        >
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="font-display text-2xl font-bold text-[#362D29]">
              {product ? 'Editar Producto' : 'Nuevo Producto en Catalogo'}
            </Dialog.Title>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#6B625B] hover:bg-[#E7E1D3]"
              aria-label="Cerrar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {errorMsg ? (
            <div
              className="mb-4 rounded-xl px-4 py-2.5 text-sm font-medium"
              style={{ backgroundColor: 'var(--df-danger-tint)', color: 'var(--df-danger)' }}
            >
              {errorMsg}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <MatteFloatingInput
                label="Codigo Interno (opcional)"
                value={codigoInterno}
                onChange={setCodigoInterno}
                helperText="Si lo dejas vacio, se asigna automatico."
              />
              <MatteFloatingInput
                label="Nombre (ej. Leche / Papa)"
                value={nombre}
                onChange={setNombre}
                containerClassName="sm:col-span-2"
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <MatteFloatingInput
                label="Detalle / Envase (ej. Tarro azul chico)"
                value={presentacion}
                onChange={setPresentacion}
              />
              <MatteFloatingInput
                label="Contenido Neto (ej. 500)"
                type="number"
                step="0.001"
                value={contenidoNeto}
                onChange={setContenidoNeto}
              />
              <MatteFloatingInput
                label="Unidad Contenido (ml, g)"
                value={unidadContenido}
                onChange={setUnidadContenido}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <MatteFloatingInput
                label="Variante / Marca"
                value={variante}
                onChange={setVariante}
              />
              <MatteFloatingInput
                label="Codigo de Barras (opcional · escanear)"
                value={codigoBarras}
                onChange={(val) => {
                  const clean = normalizeBarcodeInput(val);
                  setCodigoBarras(clean);
                  setBarcodeFeedback(null);
                  handleBarcodeAutoChange(clean);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    resetBarcodeBurst();
                    const clean = normalizeBarcodeInput(codigoBarras);
                    setCodigoBarras(clean);
                    if (clean) {
                      setBarcodeFeedback(`Codigo escaneado (+Enter): ${clean}`);
                    }
                  }
                }}
                helperText={barcodeFeedback ?? undefined}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl px-3.5 py-2.5" style={{ backgroundColor: 'var(--df-surface)' }}>
                <label className="block text-[11px] font-semibold text-[#6B625B]">Categoria</label>
                <select
                  value={categoriaId}
                  onChange={(e) => setCategoriaId(Number(e.target.value))}
                  className="mt-0.5 w-full bg-transparent text-sm font-semibold text-[#362D29] outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl px-3.5 py-2.5" style={{ backgroundColor: 'var(--df-surface)' }}>
                <label className="block text-[11px] font-semibold text-[#6B625B]">
                  Unidad de Inventario
                </label>
                <select
                  value={unidadStockId}
                  onChange={(e) => handleUnitChange(Number(e.target.value))}
                  className="mt-0.5 w-full bg-transparent text-sm font-semibold text-[#362D29] outline-none"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre} ({u.simbolo})
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl px-3.5 py-2.5" style={{ backgroundColor: 'var(--df-surface)' }}>
                <label className="block text-[11px] font-semibold text-[#6B625B]">Afectacion IGV</label>
                <select
                  value={tipoAfectacionIgv}
                  onChange={(e) =>
                    setTipoAfectacionIgv(e.target.value as 'GRAVADO_18' | 'EXONERADO' | 'INAFECTO')
                  }
                  className="mt-0.5 w-full bg-transparent text-sm font-semibold text-[#362D29] outline-none"
                >
                  <option value="GRAVADO_18">Gravado 18%</option>
                  <option value="EXONERADO">Exonerado (Frescos)</option>
                  <option value="INAFECTO">Inafecto</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <MatteFloatingInput
                label="Precio Venta (S/)"
                type="number"
                step="0.01"
                value={precioVenta}
                onChange={setPrecioVenta}
                required
              />
              {canEditCost ? (
                <MatteFloatingInput
                  label="Costo Ref (S/)"
                  type="number"
                  step="0.01"
                  value={costoReferencia}
                  onChange={setCostoReferencia}
                />
              ) : null}
              <MatteFloatingInput
                label="Stock Actual"
                type="number"
                step={permiteDecimal ? '0.001' : '1'}
                value={stockActual}
                onChange={setStockActual}
                required
              />
              <MatteFloatingInput
                label="Stock Minimo"
                type="number"
                step={permiteDecimal ? '0.001' : '1'}
                value={stockMinimo}
                onChange={setStockMinimo}
                required
              />
            </div>

            <div
              className="flex flex-wrap items-center gap-5 rounded-xl px-4 py-3 text-sm"
              style={{ backgroundColor: 'var(--df-surface)' }}
            >
              <label className="flex items-center gap-2 font-medium text-[#362D29]">
                <input
                  type="checkbox"
                  checked={permiteDecimal}
                  onChange={(e) => setPermiteDecimal(e.target.checked)}
                />
                Admite peso o medida decimal (kg, L, m)
              </label>

              <label className="flex items-center gap-2 font-medium text-[#362D29]">
                <input
                  type="checkbox"
                  checked={permiteVentaPorMonto}
                  onChange={(e) => setPermiteVentaPorMonto(e.target.checked)}
                />
                Permitir venta por monto S/
              </label>
            </div>

            <div
              className="rounded-xl border border-dashed px-4 py-3 text-sm"
              style={{ backgroundColor: 'var(--df-surface)', borderColor: '#D8CEBE' }}
            >
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-semibold text-[#362D29]">
                  <Upload className="h-4 w-4 text-[#FF714E]" />
                  <span>
                    {selectedFiles.length > 0
                      ? `${selectedFiles.length} foto(s) lista(s) para subir`
                      : 'Adjuntar fotos del producto (opcional, hasta 5+ fotos)'}
                  </span>
                </div>
                <span className="rounded-lg bg-[#FFFDF9] px-3 py-1 text-xs font-bold text-[#362D29]">
                  Elegir archivos
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  className="hidden"
                  onChange={(e) => setSelectedFiles(Array.from(e.target.files ?? []))}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-5 py-2.5 text-sm font-semibold text-[#362D29] cursor-pointer"
                style={{ backgroundColor: 'var(--df-surface-alt)' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl px-6 py-2.5 text-sm font-extrabold text-white disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: 'var(--df-accent)' }}
              >
                {saving ? 'Guardando...' : product ? 'Guardar Cambios' : 'Crear Producto'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
