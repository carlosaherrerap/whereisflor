import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  X,
  Image as ImageIcon,
  Star,
  Trash2,
  Upload,
  Barcode,
  Tag,
  Layers,
  PackageCheck,
} from 'lucide-react';
import { canManageCatalog, formatPen, formatQty } from '@donde-flor/shared';
import { apiRequest, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import type { ProductDto } from '../types';

interface ProductInfoModalProps {
  product: ProductDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onProductUpdated?: (updated: ProductDto) => void;
}

const MIN_GALLERY_SLOTS = 5;

export function ProductInfoModal({
  product,
  open,
  onOpenChange,
  onProductUpdated,
}: ProductInfoModalProps) {
  const { user } = useAuth();
  const canEdit = canManageCatalog(user?.role ?? '');
  const [activeIndex, setActiveIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveIndex(0);
    setError(null);
  }, [product?.id, open]);

  if (!product) return null;

  const images = product.images ?? [];
  const totalSlots = Math.max(MIN_GALLERY_SLOTS, images.length);
  const selectedImage = images[activeIndex] ?? null;

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      Array.from(fileList).forEach((file) => {
        formData.append('files', file);
      });
      const res = await apiRequest<{ product: ProductDto }>(`/api/products/${product.id}/images`, {
        method: 'POST',
        body: formData,
      });
      onProductUpdated?.(res.product);
      setActiveIndex(0);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudieron subir las imagenes.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSetPrimary = async (imageId: number) => {
    setError(null);
    setBusyId(imageId);
    try {
      const res = await apiRequest<{ product: ProductDto }>(
        `/api/products/${product.id}/images/${imageId}/primary`,
        { method: 'PATCH' },
      );
      onProductUpdated?.(res.product);
      setActiveIndex(0);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo actualizar la foto principal.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteImage = async (imageId: number) => {
    setError(null);
    setBusyId(imageId);
    try {
      const res = await apiRequest<{ product: ProductDto }>(
        `/api/products/${product.id}/images/${imageId}`,
        { method: 'DELETE' },
      );
      onProductUpdated?.(res.product);
      setActiveIndex(0);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar la imagen.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[#362D29]/40" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[95vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border p-5 md:p-6"
          style={{ backgroundColor: '#FFFDF9', borderColor: '#E2D7C5' }}
        >
          <div className="flex items-start justify-between gap-4 border-b pb-4" style={{ borderColor: '#EAE1D3' }}>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#6B625B]">
                <span className="rounded-lg bg-[#F1EDE4] px-2 py-0.5 text-[#362D29]">
                  {product.codigoInterno}
                </span>
                <span>{product.categoriaNombre}</span>
              </div>
              <Dialog.Title className="font-display mt-1.5 text-2xl font-extrabold text-[#362D29]">
                {product.nombre}
              </Dialog.Title>
              <p className="mt-0.5 text-sm font-semibold text-[#6B625B]">
                {product.detalleComercial}
              </p>
            </div>

            <Dialog.Close asChild>
              <button
                type="button"
                className="rounded-xl p-2 text-[#6B625B] hover:bg-[#F1EDE4] cursor-pointer"
                aria-label="Cerrar detalle del producto"
              >
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          {error && (
            <div
              className="mt-4 rounded-xl px-4 py-2.5 text-sm font-semibold"
              style={{ backgroundColor: 'var(--df-danger-tint)', color: 'var(--df-danger)' }}
            >
              {error}
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12">
            {/* Galeria de 5+ fotos con skeleton */}
            <div className="md:col-span-6">
              <div
                className="relative flex aspect-square w-full flex-col items-center justify-center overflow-hidden rounded-2xl border"
                style={{ backgroundColor: '#F5EFE6', borderColor: '#E5DAC8' }}
              >
                {selectedImage ? (
                  <>
                    <img
                      src={selectedImage.url}
                      alt={selectedImage.altText || product.nombre}
                      className="h-full w-full object-cover"
                    />
                    {selectedImage.esPrincipal && (
                      <span
                        className="absolute left-3 top-3 rounded-lg px-2.5 py-1 text-[11px] font-extrabold text-white"
                        style={{ backgroundColor: 'var(--df-accent)' }}
                      >
                        Foto principal
                      </span>
                    )}
                    {canEdit && (
                      <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                        {!selectedImage.esPrincipal && (
                          <button
                            type="button"
                            disabled={busyId === selectedImage.id}
                            onClick={() => void handleSetPrimary(selectedImage.id)}
                            className="flex items-center gap-1 rounded-xl border bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-bold text-[#362D29] cursor-pointer"
                            style={{ borderColor: '#D8D0C1' }}
                          >
                            <Star className="h-3.5 w-3.5 text-[#FF714E]" />
                            Hacer principal
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === selectedImage.id}
                          onClick={() => void handleDeleteImage(selectedImage.id)}
                          className="rounded-xl border bg-[#FFFDF9] p-1.5 text-[#B3483B] cursor-pointer"
                          style={{ borderColor: '#E7C7C2' }}
                          title="Eliminar foto"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2 px-6 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#EAE1D3] text-[#8E8375]">
                      <ImageIcon className="h-8 w-8" />
                    </div>
                    <div className="h-2.5 w-28 rounded-full bg-[#E6DDD0]" />
                    <div className="h-2 w-20 rounded-full bg-[#ECE5DA]" />
                    <p className="mt-1 text-xs font-semibold text-[#7A7066]">
                      Espacio foto {activeIndex + 1} de {totalSlots} (sin imagen aun)
                    </p>
                  </div>
                )}
              </div>

              {/* Miniaturas: minimo 5 espacios visibles */}
              <div className="mt-3 grid grid-cols-5 gap-2">
                {Array.from({ length: totalSlots }).map((_, idx) => {
                  const img = images[idx];
                  const isSelected = activeIndex === idx;
                  return (
                    <button
                      key={img ? `img-${img.id}` : `slot-${idx}`}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className="relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border-2 transition-colors duration-150 ease-linear cursor-pointer"
                      style={{
                        backgroundColor: '#F4EDE3',
                        borderColor: isSelected ? 'var(--df-accent)' : '#E2D7C5',
                      }}
                      title={img ? `Foto ${idx + 1}` : `Espacio skeleton ${idx + 1}`}
                    >
                      {img ? (
                        <img
                          src={img.url}
                          alt={`${product.nombre} ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-0.5 text-[#9A8F81]">
                          <ImageIcon className="h-4 w-4" />
                          <span className="text-[10px] font-bold">{idx + 1}</span>
                        </div>
                      )}
                      {img?.esPrincipal && (
                        <span
                          className="absolute right-1 top-1 h-2 w-2 rounded-full"
                          style={{ backgroundColor: 'var(--df-accent)' }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {canEdit && (
                <div className="mt-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleUploadFiles(e.target.files)}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold text-[#362D29] transition-colors duration-150 ease-linear hover:bg-[#F1EDE4] cursor-pointer"
                    style={{ backgroundColor: '#FAF4EB', borderColor: '#DFD4C2' }}
                  >
                    <Upload className="h-4 w-4 text-[#FF714E]" />
                    {uploading
                      ? 'Subiendo fotos a PC1...'
                      : `Subir fotos (${images.length}/5+ guardadas)`}
                  </button>
                </div>
              )}
            </div>

            {/* Ficha completa del producto */}
            <div className="flex flex-col justify-between gap-4 md:col-span-6">
              <div className="space-y-3">
                <div
                  className="flex items-center justify-between rounded-2xl border p-4"
                  style={{ backgroundColor: '#FFF3EE', borderColor: '#F6C8BA' }}
                >
                  <div>
                    <div className="text-xs font-bold uppercase text-[#8A5648]">Precio de venta</div>
                    <div className="font-display font-tabular text-3xl font-extrabold text-[#362D29]">
                      {formatPen(product.precioVenta)}
                      <span className="ml-1 text-sm font-bold text-[#6B625B]">
                        /{product.unidadStockSimbolo}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-bold uppercase text-[#6B625B]">Stock actual</div>
                    <div
                      className="font-display font-tabular text-2xl font-extrabold"
                      style={{
                        color:
                          product.stockActual <= product.stockMinimo
                            ? 'var(--df-danger)'
                            : 'var(--df-sage)',
                      }}
                    >
                      {formatQty(product.stockActual, product.permiteDecimal)}{' '}
                      {product.unidadStockSimbolo}
                    </div>
                  </div>
                </div>

                <div
                  className="divide-y rounded-2xl border text-sm"
                  style={{ backgroundColor: '#FAF4EB', borderColor: '#E5DAC8' }}
                >
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="flex items-center gap-1.5 text-[#6B625B]">
                      <Tag className="h-4 w-4" /> Codigo interno
                    </span>
                    <span className="font-bold text-[#362D29]">{product.codigoInterno}</span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="flex items-center gap-1.5 text-[#6B625B]">
                      <Barcode className="h-4 w-4" /> Codigo de barras
                    </span>
                    <span className="font-bold text-[#362D29]">
                      {product.codigoBarras || 'Sin asignar'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="flex items-center gap-1.5 text-[#6B625B]">
                      <Layers className="h-4 w-4" /> Detalle boleta
                    </span>
                    <span className="font-bold text-[#362D29] text-right">
                      {product.detalleComercial}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="flex items-center gap-1.5 text-[#6B625B]">
                      <PackageCheck className="h-4 w-4" /> Stock minimo
                    </span>
                    <span className="font-tabular font-bold text-[#362D29]">
                      {formatQty(product.stockMinimo, product.permiteDecimal)}{' '}
                      {product.unidadStockSimbolo}
                    </span>
                  </div>
                  {product.stockPendienteAprobacion > 0 && (
                    <div className="flex items-center justify-between px-4 py-2.5">
                      <span className="text-[#8E6224] font-semibold">En recepcion pendiente</span>
                      <span className="font-tabular font-bold text-[#8E6224]">
                        +{formatQty(product.stockPendienteAprobacion, product.permiteDecimal)}{' '}
                        {product.unidadStockSimbolo}
                      </span>
                    </div>
                  )}
                  {product.costoReferencia !== null && (
                    <div className="flex items-center justify-between px-4 py-2.5">
                      <span className="text-[#6B625B]">Costo de compra ref.</span>
                      <span className="font-tabular font-bold text-[#362D29]">
                        {formatPen(product.costoReferencia)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-[#6B625B]">Venta a granel / monto</span>
                    <span className="font-bold text-[#362D29]">
                      {product.permiteDecimal ? 'Si (peso / medida)' : 'Por unidad entera'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
