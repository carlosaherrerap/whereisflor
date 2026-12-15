import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Decimal from 'decimal.js';
import {
  Barcode,
  Truck,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Clock,
  PackagePlus,
} from 'lucide-react';
import {
  canApprovePurchases,
  formatPen,
  formatQty,
  roundMoney,
} from '@donde-flor/shared';
import { apiRequest, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import {
  findProductByScan,
  normalizeBarcodeInput,
  useBarcodeAutoScan,
  useScannerConfig,
} from '../lib/scanner-config';
import type { ProductDto, PromotionDto, PurchaseDto, SupplierDto } from '../types';

interface DraftPurchaseLine {
  key: string;
  kind: 'product' | 'promotion';
  productId?: number;
  promotionId?: number;
  nombre: string;
  unidadSimbolo: string;
  permiteDecimal: boolean;
  cantidad: number;
  costoUnitario: number;
}

export function PurchasesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [scannerConfig] = useScannerConfig();
  const isAdmin = canApprovePurchases(user?.role ?? '');

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDIENTE' | 'APROBADA' | 'RECHAZADA'>(
    'ALL',
  );
  const [supplierId, setSupplierId] = useState<string>('');
  const [proveedorNombre, setProveedorNombre] = useState('');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [observacion, setObservacion] = useState('');

  // Selector de item a agregar
  const [itemKind, setItemKind] = useState<'product' | 'promotion'>('product');
  const [productSearch, setProductSearch] = useState('');
  const [scanMatchNotice, setScanMatchNotice] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [selectedPromoId, setSelectedPromoId] = useState<string>('');
  const [lineQty, setLineQty] = useState('1');
  const [lineCost, setLineCost] = useState('');

  const [draftItems, setDraftItems] = useState<DraftPurchaseLine[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const suppliersQuery = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiRequest<{ suppliers: SupplierDto[] }>('/api/suppliers'),
  });

  const bootstrapQuery = useQuery({
    queryKey: ['catalog-bootstrap'],
    queryFn: () => apiRequest<{ promotions: PromotionDto[] }>('/api/catalog/bootstrap'),
  });

  const productsQuery = useQuery({
    queryKey: ['products', 'purchases'],
    queryFn: () => apiRequest<{ products: ProductDto[] }>('/api/products'),
  });

  const purchasesQuery = useQuery({
    queryKey: ['purchases', statusFilter],
    queryFn: () => {
      const qs = statusFilter !== 'ALL' ? `?estado=${statusFilter}` : '';
      return apiRequest<{ purchases: PurchaseDto[]; pendingCount: number }>(`/api/purchases${qs}`);
    },
    refetchInterval: 15000,
  });

  const suppliers = suppliersQuery.data?.suppliers ?? [];
  const products = productsQuery.data?.products ?? [];
  const promotions = bootstrapQuery.data?.promotions ?? [];
  const purchases = purchasesQuery.data?.purchases ?? [];
  const pendingCount = purchasesQuery.data?.pendingCount ?? 0;

  const draftTotal = useMemo(() => {
    return draftItems
      .reduce(
        (acc, item) => acc.plus(new Decimal(item.cantidad).times(new Decimal(item.costoUnitario))),
        new Decimal(0),
      )
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber();
  }, [draftItems]);

  const handleSelectSupplier = (val: string) => {
    setSupplierId(val);
    if (val) {
      const found = suppliers.find((s) => String(s.id) === val);
      if (found) setProveedorNombre(found.nombre);
    }
  };

  const handleSelectProduct = (val: string) => {
    setSelectedProductId(val);
    const found = products.find((p) => String(p.id) === val);
    if (found) {
      const suggested = found.costoReferencia ?? found.precioVenta;
      setLineCost(String(suggested));
    }
  };

  const filteredProducts = useMemo(() => {
    const term = productSearch.trim().toLowerCase();
    if (!term) return products;
    return products.filter(
      (p) =>
        p.nombre.toLowerCase().includes(term) ||
        p.codigoInterno.toLowerCase().includes(term) ||
        (p.codigoBarras?.toLowerCase().includes(term) ?? false) ||
        p.detalleComercial.toLowerCase().includes(term),
    );
  }, [products, productSearch]);

  const { handleTextChange: handlePurchaseScanChange, resetBurst: resetPurchaseScanBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig.triggerMode,
      onAutoScan: (code) => {
        const match = findProductByScan(products, code, { includeInactive: true });
        if (match) {
          handleSelectProduct(String(match.id));
          setScanMatchNotice(`Producto seleccionado: ${match.nombre} (${match.codigoInterno})`);
        }
      },
    });

  const handleSelectPromo = (val: string) => {
    setSelectedPromoId(val);
    const found = promotions.find((p) => String(p.id) === val);
    if (found) {
      setLineCost(String(found.precioPromo));
    }
  };

  const handleAddLine = () => {
    setFormError(null);
    const qty = Number(lineQty);
    const cost = Number(lineCost);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Ingresa una cantidad mayor a 0.');
      return;
    }
    if (!Number.isFinite(cost) || cost < 0) {
      setFormError('Ingresa un costo unitario valido (0 o mayor).');
      return;
    }

    if (itemKind === 'product') {
      const prod = products.find((p) => String(p.id) === selectedProductId);
      if (!prod) {
        setFormError('Selecciona un producto del catalogo.');
        return;
      }
      setDraftItems((prev) => [
        ...prev,
        {
          key: `p-${prod.id}-${Date.now()}`,
          kind: 'product',
          productId: prod.id,
          nombre: `${prod.nombre} (${prod.codigoInterno})`,
          unidadSimbolo: prod.unidadStockSimbolo,
          permiteDecimal: prod.permiteDecimal,
          cantidad: qty,
          costoUnitario: roundMoney(cost),
        },
      ]);
      setLineQty('1');
    } else {
      const promo = promotions.find((p) => String(p.id) === selectedPromoId);
      if (!promo) {
        setFormError('Selecciona un combo.');
        return;
      }
      setDraftItems((prev) => [
        ...prev,
        {
          key: `pr-${promo.id}-${Date.now()}`,
          kind: 'promotion',
          promotionId: promo.id,
          nombre: `Combo: ${promo.nombre}`,
          unidadSimbolo: 'combo',
          permiteDecimal: false,
          cantidad: Math.max(1, Math.round(qty)),
          costoUnitario: roundMoney(cost),
        },
      ]);
      setLineQty('1');
    }
  };

  const createPurchaseMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ purchase: PurchaseDto }>('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: supplierId ? Number(supplierId) : null,
          proveedorNombre: proveedorNombre.trim(),
          numeroDocumento: numeroDocumento.trim() || null,
          observacion: observacion.trim() || null,
          items: draftItems.map((item) =>
            item.kind === 'product'
              ? {
                  productId: item.productId,
                  cantidad: item.cantidad,
                  costoUnitario: item.costoUnitario,
                }
              : {
                  promotionId: item.promotionId,
                  cantidad: item.cantidad,
                  costoUnitario: item.costoUnitario,
                },
          ),
        }),
      }),
    onSuccess: (res) => {
      setDraftItems([]);
      setNumeroDocumento('');
      setObservacion('');
      setFormError(null);
      setSuccessMsg(
        res.purchase.estado === 'APROBADA'
          ? `Compra ${res.purchase.numeroCompra} aprobada y stock sumado al inventario.`
          : `Compra ${res.purchase.numeroCompra} enviada a aprobacion de la Administradora.`,
      );
      window.setTimeout(() => setSuccessMsg(null), 5000);
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-live'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'No se pudo registrar la compra.');
    },
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, accion }: { id: number; accion: 'APROBAR' | 'RECHAZAR' }) =>
      apiRequest<{ purchase: PurchaseDto }>(`/api/purchases/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ accion }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-live'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] });
    },
  });

  const handleSubmitPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (proveedorNombre.trim().length < 2) {
      setFormError('Indica el proveedor de esta compra.');
      return;
    }
    if (draftItems.length === 0) {
      setFormError('Agrega al menos un producto o combo a la lista.');
      return;
    }
    createPurchaseMutation.mutate();
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Formulario de Registro de Compra */}
      <section
        className="rounded-3xl border p-5 xl:col-span-5"
        style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: 'var(--df-accent)' }}
          >
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#362D29]">
              Registrar Compra
            </h1>
            <p className="text-xs font-semibold text-[#6B625B]">
              Abastecimiento de mercaderia a proveedores
            </p>
          </div>
        </div>

        <div
          className="mt-4 rounded-2xl px-3.5 py-2.5 text-xs font-semibold"
          style={{
            backgroundColor: isAdmin ? 'var(--df-sage-tint)' : 'var(--df-ochre-tint)',
            color: '#362D29',
          }}
        >
          {isAdmin
            ? 'Como Administradora, la compra se aprueba al instante y suma stock directamente a los productos y combos.'
            : 'Tu registro se enviara como Pendiente de aprobacion (visible en caja como "En recepcion") hasta que la Administradora lo valide.'}
        </div>

        {formError && (
          <div
            className="mt-3 rounded-xl px-3.5 py-2.5 text-xs font-bold"
            style={{ backgroundColor: 'var(--df-danger-tint)', color: 'var(--df-danger)' }}
          >
            {formError}
          </div>
        )}

        {successMsg && (
          <div
            className="mt-3 rounded-xl px-3.5 py-2.5 text-xs font-bold"
            style={{ backgroundColor: 'var(--df-sage-tint)', color: '#285C43' }}
          >
            {successMsg}
          </div>
        )}

        <form onSubmit={handleSubmitPurchase} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-extrabold uppercase text-[#6B625B]">
                Proveedor registrado
              </label>
              <select
                value={supplierId}
                onChange={(e) => handleSelectSupplier(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#362D29] outline-none"
                style={{ backgroundColor: '#FAF4EB', borderColor: '#DFD4C2' }}
              >
                <option value="">Escribir otro proveedor...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-extrabold uppercase text-[#6B625B]">
                Nombre del proveedor *
              </label>
              <input
                type="text"
                value={proveedorNombre}
                onChange={(e) => setProveedorNombre(e.target.value)}
                placeholder="Ej. Mayorista Central"
                required
                className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#362D29] outline-none focus:border-[#FF714E]"
                style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-extrabold uppercase text-[#6B625B]">
                Nro. Factura / Guia (opcional)
              </label>
              <input
                type="text"
                value={numeroDocumento}
                onChange={(e) => setNumeroDocumento(e.target.value)}
                placeholder="F001-00234"
                className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#362D29] outline-none focus:border-[#FF714E]"
                style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-extrabold uppercase text-[#6B625B]">
                Observacion (opcional)
              </label>
              <input
                type="text"
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                placeholder="Ej. Pedido semanal de lacteos"
                className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#362D29] outline-none focus:border-[#FF714E]"
                style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
              />
            </div>
          </div>

          {/* Selector de Productos / Combos a ingresar */}
          <div
            className="space-y-2.5 rounded-2xl border p-3.5"
            style={{ backgroundColor: '#FAF4EB', borderColor: '#E5DAC8' }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase text-[#6B625B]">
                Agregar mercaderia
              </span>
              <div className="flex rounded-xl border p-0.5 text-xs font-bold" style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}>
                <button
                  type="button"
                  onClick={() => setItemKind('product')}
                  className="rounded-lg px-2.5 py-1 cursor-pointer"
                  style={{
                    backgroundColor: itemKind === 'product' ? 'var(--df-accent)' : 'transparent',
                    color: itemKind === 'product' ? '#FFFFFF' : 'var(--df-ink)',
                  }}
                >
                  Producto
                </button>
                <button
                  type="button"
                  onClick={() => setItemKind('promotion')}
                  className="rounded-lg px-2.5 py-1 cursor-pointer"
                  style={{
                    backgroundColor: itemKind === 'promotion' ? 'var(--df-accent)' : 'transparent',
                    color: itemKind === 'promotion' ? '#FFFFFF' : 'var(--df-ink)',
                  }}
                >
                  Combo
                </button>
              </div>
            </div>

            {itemKind === 'product' ? (
              <div className="space-y-1.5">
                <div
                  className="flex items-center gap-2 rounded-xl border px-3 py-1.5"
                  style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
                >
                  <Barcode className="h-4 w-4 shrink-0 text-[#FF714E]" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => {
                      const clean = normalizeBarcodeInput(e.target.value);
                      setProductSearch(clean);
                      setScanMatchNotice(null);
                      handlePurchaseScanChange(clean);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        resetPurchaseScanBurst();
                        const clean = normalizeBarcodeInput(productSearch);
                        const match = findProductByScan(products, clean, { includeInactive: true });
                        if (match) {
                          handleSelectProduct(String(match.id));
                          setScanMatchNotice(
                            `Producto seleccionado: ${match.nombre} (${match.codigoInterno})`,
                          );
                        }
                      }
                    }}
                    placeholder="Escanea codigo de barras o filtra producto..."
                    className="w-full bg-transparent text-xs font-semibold text-[#362D29] placeholder:text-[#8E8479] focus:outline-none"
                  />
                </div>
                {scanMatchNotice ? (
                  <p className="text-[11px] font-bold" style={{ color: 'var(--df-sage)' }}>
                    {scanMatchNotice}
                  </p>
                ) : null}
                <select
                  value={selectedProductId}
                  onChange={(e) => handleSelectProduct(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#362D29] outline-none"
                  style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
                >
                  <option value="">
                    Selecciona producto ({filteredProducts.length})...
                  </option>
                  {filteredProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.codigoInterno} · {p.nombre} ({p.detalleComercial}) — Stock: {p.stockActual}{' '}
                      {p.unidadStockSimbolo}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <select
                value={selectedPromoId}
                onChange={(e) => handleSelectPromo(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#362D29] outline-none"
                style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
              >
                <option value="">Selecciona combo...</option>
                {promotions.map((promo) => (
                  <option key={promo.id} value={promo.id}>
                    {promo.codigo} · {promo.nombre}
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-4">
                <label className="mb-0.5 block text-[10px] font-extrabold uppercase text-[#6B625B]">
                  Cantidad
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={lineQty}
                  onChange={(e) => setLineQty(e.target.value)}
                  className="font-tabular w-full rounded-xl border px-2.5 py-2 text-sm font-bold text-[#362D29] outline-none"
                  style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
                />
              </div>
              <div className="col-span-5">
                <label className="mb-0.5 block text-[10px] font-extrabold uppercase text-[#6B625B]">
                  Costo unit. (S/)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={lineCost}
                  onChange={(e) => setLineCost(e.target.value)}
                  placeholder="0.00"
                  className="font-tabular w-full rounded-xl border px-2.5 py-2 text-sm font-bold text-[#362D29] outline-none"
                  style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
                />
              </div>
              <div className="col-span-3 flex items-end">
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="flex w-full items-center justify-center gap-1 rounded-xl py-2 text-xs font-extrabold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--df-accent)' }}
                >
                  <Plus className="h-4 w-4" />
                  Sumar
                </button>
              </div>
            </div>
          </div>

          {/* Lista de lineas agregadas */}
          <div className="space-y-1.5">
            {draftItems.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                style={{ backgroundColor: '#FAF6EF', borderColor: '#E5DAC8' }}
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[#362D29] truncate">{item.nombre}</div>
                  <div className="font-tabular text-[#6B625B]">
                    {formatQty(item.cantidad, item.permiteDecimal)} {item.unidadSimbolo} x{' '}
                    {formatPen(item.costoUnitario)}
                  </div>
                </div>
                <div className="font-tabular font-extrabold text-[#362D29]">
                  {formatPen(roundMoney(item.cantidad * item.costoUnitario))}
                </div>
                <button
                  type="button"
                  onClick={() => setDraftItems((prev) => prev.filter((l) => l.key !== item.key))}
                  className="rounded-lg p-1 text-[#B3483B] hover:bg-[#F7E3DF] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div
            className="flex items-center justify-between rounded-2xl border px-4 py-3"
            style={{ backgroundColor: '#F5EFE6', borderColor: '#E5DAC8' }}
          >
            <span className="text-xs font-extrabold uppercase text-[#6B625B]">Total compra</span>
            <span className="font-display font-tabular text-2xl font-extrabold text-[#362D29]">
              {formatPen(draftTotal)}
            </span>
          </div>

          <button
            type="submit"
            disabled={createPurchaseMutation.isPending || draftItems.length === 0}
            className="font-display flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-extrabold text-white disabled:opacity-45 cursor-pointer"
            style={{ backgroundColor: 'var(--df-accent)' }}
          >
            <PackagePlus className="h-5 w-5" />
            {createPurchaseMutation.isPending
              ? 'Guardando compra...'
              : isAdmin
                ? 'Registrar Compra y Sumar Stock'
                : 'Enviar Compra a Aprobacion'}
          </button>
        </form>
      </section>

      {/* Historial y Cola de Aprobacion */}
      <section
        className="rounded-3xl border p-5 xl:col-span-7"
        style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3.5" style={{ borderColor: '#EDE5D8' }}>
          <div>
            <h2 className="font-display text-2xl font-extrabold text-[#362D29]">
              Historial de Compras
            </h2>
            <p className="text-xs font-semibold text-[#6B625B]">
              {isAdmin
                ? 'Aprueba ingresos enviados por vendedores o revisa compras pasadas.'
                : 'Seguimiento de tus ingresos de mercaderia registrados.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Todas' },
                { id: 'PENDIENTE', label: `Pendientes (${pendingCount})` },
                { id: 'APROBADA', label: 'Aprobadas' },
                { id: 'RECHAZADA', label: 'Rechazadas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className="rounded-xl border px-3 py-1.5 text-xs font-extrabold cursor-pointer"
                style={{
                  backgroundColor: statusFilter === tab.id ? 'var(--df-accent)' : '#FAF4EB',
                  borderColor: statusFilter === tab.id ? 'var(--df-accent)' : '#E2D7C5',
                  color: statusFilter === tab.id ? '#FFFFFF' : 'var(--df-ink)',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {purchases.length === 0 ? (
            <div
              className="rounded-2xl border border-dashed py-10 text-center text-sm font-semibold text-[#7A7066]"
              style={{ backgroundColor: '#FAF6EF', borderColor: '#E0D6C6' }}
            >
              No hay compras registradas en esta vista.
            </div>
          ) : (
            purchases.map((p) => {
              const isPending = p.estado === 'PENDIENTE';
              const isApproved = p.estado === 'APROBADA';
              return (
                <article
                  key={p.id}
                  className="rounded-2xl border p-4"
                  style={{ backgroundColor: '#FAF4EB', borderColor: '#E5DAC8' }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-base font-extrabold text-[#362D29]">
                          {p.numeroCompra}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-extrabold"
                          style={{
                            backgroundColor: isApproved
                              ? 'var(--df-sage-tint)'
                              : isPending
                                ? 'var(--df-ochre-tint)'
                                : 'var(--df-danger-tint)',
                            color: isApproved
                              ? '#285C43'
                              : isPending
                                ? '#8A5F20'
                                : 'var(--df-danger)',
                          }}
                        >
                          {isApproved ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : isPending ? (
                            <Clock className="h-3 w-3" />
                          ) : (
                            <XCircle className="h-3 w-3" />
                          )}
                          {p.estado}
                        </span>
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-[#362D29]">
                        Proveedor: {p.proveedorNombre}
                        {p.numeroDocumento ? ` · Doc: ${p.numeroDocumento}` : ''}
                      </div>
                      <div className="text-xs text-[#6B625B]">
                        Registrado por {p.registradoPor.nombreCompleto} ·{' '}
                        {new Date(p.createdAt).toLocaleString('es-PE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </div>
                    </div>

                    <div className="font-display font-tabular text-xl font-extrabold text-[#362D29]">
                      {formatPen(p.total)}
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 border-t pt-2.5 text-xs" style={{ borderColor: '#E6DCCB' }}>
                    {p.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#362D29]">
                          {formatQty(item.cantidad, true)} {item.unidadSimbolo} —{' '}
                          {item.productoNombre} ({item.productoCodigo})
                          {item.promocionNombre ? ` [via ${item.promocionNombre}]` : ''}
                        </span>
                        <span className="font-tabular font-bold text-[#6B625B]">
                          {formatPen(item.costoUnitario)} c/u · {formatPen(item.subtotal)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {p.observacion && (
                    <p className="mt-2 text-xs italic text-[#6B625B]">Nota: {p.observacion}</p>
                  )}

                  {isAdmin && isPending && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t pt-3" style={{ borderColor: '#E6DCCB' }}>
                      <button
                        type="button"
                        disabled={reviewMutation.isPending}
                        onClick={() => reviewMutation.mutate({ id: p.id, accion: 'APROBAR' })}
                        className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--df-sage)' }}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Aprobar y Sumar Stock
                      </button>
                      <button
                        type="button"
                        disabled={reviewMutation.isPending}
                        onClick={() => reviewMutation.mutate({ id: p.id, accion: 'RECHAZAR' })}
                        className="flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-extrabold text-[#B3483B] cursor-pointer"
                        style={{ backgroundColor: 'var(--df-danger-tint)', borderColor: '#E7C7C2' }}
                      >
                        <XCircle className="h-4 w-4" />
                        Rechazar
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
