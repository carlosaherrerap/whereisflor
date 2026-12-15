import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Search, AlertTriangle, Power, Info, Image as ImageIcon, Barcode } from 'lucide-react';
import {
  canManageCatalog,
  canViewCostAndMargin,
  formatPen,
  formatQty,
} from '@donde-flor/shared';
import { apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { normalizeBarcodeInput, useBarcodeAutoScan, useScannerConfig } from '../lib/scanner-config';
import type { CategoryDto, ProductDto, UnitDto } from '../types';
import { ParallaxHeader } from '../components/ParallaxHeader';
import { MatteFloatingInput } from '../components/MatteFloatingInput';
import { ProductFormDialog } from '../components/ProductFormDialog';
import { ProductInfoModal } from '../components/ProductInfoModal';

export function ProductsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [scannerConfig] = useScannerConfig();

  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductDto | null>(null);
  const [initialBarcode, setInitialBarcode] = useState<string | null>(null);
  const [infoProduct, setInfoProduct] = useState<ProductDto | null>(null);

  const { handleTextChange: handleCatalogScanChange, resetBurst: resetCatalogScanBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig.triggerMode,
      onAutoScan: (code) => {
        setSearch(code);
      },
    });

  const canEdit = user ? canManageCatalog(user.role) : false;
  const canSeeCost = user ? canViewCostAndMargin(user.role) : false;
  const isAdmin = user?.role === 'admin';

  const bootstrapQuery = useQuery({
    queryKey: ['catalog-bootstrap'],
    queryFn: () =>
      apiRequest<{ categories: CategoryDto[]; units: UnitDto[] }>('/api/catalog/bootstrap'),
  });

  const productsQuery = useQuery({
    queryKey: ['catalog-products', search, onlyLowStock],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (onlyLowStock) params.set('onlyLowStock', 'true');
      if (canSeeCost) params.set('includeInactive', 'true');
      return apiRequest<{ products: ProductDto[] }>(`/api/products?${params.toString()}`);
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, activo }: { id: number; activo: boolean }) =>
      apiRequest(`/api/products/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ activo }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });

  const products = productsQuery.data?.products ?? [];
  const stats = useMemo(() => {
    const active = products.filter((p) => p.activo).length;
    const lowStock = products.filter((p) => p.activo && p.stockActual <= p.stockMinimo).length;
    const pendingReception = products.filter((p) => p.stockPendienteAprobacion > 0).length;
    return { active, lowStock, pendingReception };
  }, [products]);

  return (
    <div className="space-y-5">
      <ParallaxHeader
        titleLeading="Catalogo"
        titleAccent="Multimedida"
        subtitle="Empaquetados, granel por peso/monto, unidades sueltas y precios sincronizados entre PC 1 y PC 2."
        rightSlot={
          canEdit ? (
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setInitialBarcode(null);
                setFormOpen(true);
              }}
              className="font-display flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--df-accent)' }}
            >
              <Plus className="h-4 w-4" />
              Nuevo Producto
            </button>
          ) : null
        }
      />

      {/* Resumen Compacto 3 Tarjetas Planas */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 font-tabular">
        <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--df-surface)' }}>
          <div className="text-xs font-semibold text-[#6B625B]">Productos Activos</div>
          <div className="font-display mt-1 text-3xl font-bold text-[#362D29]">{stats.active}</div>
        </div>
        <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--df-ochre-tint)' }}>
          <div className="text-xs font-semibold text-[#6B625B]">Alertas de Stock Minimo</div>
          <div className="font-display mt-1 text-3xl font-bold text-[#362D29]">{stats.lowStock}</div>
        </div>
        <div className="rounded-2xl p-4" style={{ backgroundColor: 'var(--df-surface)' }}>
          <div className="text-xs font-semibold text-[#6B625B]">Con Recepcion Pendiente</div>
          <div className="font-display mt-1 text-3xl font-bold text-[#362D29]">
            {stats.pendingReception}
          </div>
        </div>
      </div>

      {/* Busqueda y Filtros */}
      <div
        className="flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between"
        style={{ backgroundColor: 'var(--df-surface)' }}
      >
        <div className="w-full sm:max-w-md">
          <MatteFloatingInput
            label="Escanea codigo de barras o filtra por nombre / codigo"
            value={search}
            onChange={(val) => {
              const clean = normalizeBarcodeInput(val);
              setSearch(clean);
              handleCatalogScanChange(clean);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                resetCatalogScanBurst();
                setSearch((prev) => normalizeBarcodeInput(prev));
              }
            }}
            rightSlot={<Barcode className="h-4 w-4 text-[#FF714E]" />}
          />
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold text-[#362D29] cursor-pointer">
          <input
            type="checkbox"
            checked={onlyLowStock}
            onChange={(e) => setOnlyLowStock(e.target.checked)}
          />
          <span>Mostrar solo stock bajo o agotado</span>
        </label>
      </div>

      {/* Tabla Operativa Plana */}
      <div
        className="overflow-x-auto rounded-2xl p-3"
        style={{ backgroundColor: 'var(--df-surface-paper)' }}
      >
        <table className="w-full min-w-[780px] text-left text-sm font-tabular">
          <thead>
            <tr className="border-b border-[#E7E1D3] text-xs font-bold uppercase tracking-wide text-[#6B625B]">
              <th className="px-3 py-3">Foto</th>
              <th className="px-3 py-3">Codigo</th>
              <th className="px-3 py-3">Producto y Detalle</th>
              <th className="px-3 py-3">Modalidad</th>
              <th className="px-3 py-3">Precio Venta</th>
              {canSeeCost ? <th className="px-3 py-3">Costo Ref.</th> : null}
              <th className="px-3 py-3">Stock Actual</th>
              <th className="px-3 py-3">Estado</th>
              <th className="px-3 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EDE4]">
            {products.map((p) => {
              const isLow = p.stockActual <= p.stockMinimo;
              return (
                <tr key={p.id} className={!p.activo ? 'opacity-55' : ''}>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => setInfoProduct(p)}
                      className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border cursor-pointer"
                      style={{ backgroundColor: '#F5EFE6', borderColor: '#E2D7C5' }}
                      title="Ver y gestionar fotos del producto"
                    >
                      {p.imagenPrincipalUrl ? (
                        <img
                          src={p.imagenPrincipalUrl}
                          alt={p.nombre}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="h-4 w-4 text-[#A4998A]" />
                      )}
                      <span
                        className="absolute bottom-0.5 right-0.5 rounded px-1 text-[9px] font-extrabold text-white"
                        style={{ backgroundColor: (p.images?.length ?? 0) > 0 ? 'var(--df-accent)' : '#9A8F81' }}
                      >
                        {p.images?.length ?? 0}
                      </span>
                    </button>
                  </td>
                  <td className="px-3 py-3 font-bold text-[#362D29]">
                    <div>{p.codigoInterno}</div>
                    {p.codigoBarras && (
                      <div className="text-[10px] font-medium text-[#7A7066]">{p.codigoBarras}</div>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-semibold text-[#362D29]">{p.nombre}</div>
                    <div className="text-xs text-[#6B625B]">
                      {p.categoriaNombre} · {p.detalleComercial}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs text-[#6B625B]">
                    <div>{p.unidadStockSimbolo} ({p.permiteDecimal ? 'Decimal' : 'Entero'})</div>
                    {p.permiteVentaPorMonto ? (
                      <span className="font-semibold text-[#362D29]">Aplica por monto S/</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 font-bold text-[#362D29]">{formatPen(p.precioVenta)}</td>
                  {canSeeCost ? (
                    <td className="px-3 py-3 text-[#6B625B]">
                      {p.costoReferencia !== null ? formatPen(p.costoReferencia) : '—'}
                    </td>
                  ) : null}
                  <td className="px-3 py-3">
                    <span
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold"
                      style={{
                        backgroundColor: isLow ? 'var(--df-ochre-tint)' : 'var(--df-sage-tint)',
                        color: 'var(--df-ink)',
                      }}
                    >
                      {isLow ? <AlertTriangle className="h-3.5 w-3.5" style={{ color: 'var(--df-ochre)' }} /> : null}
                      {formatQty(p.stockActual, p.permiteDecimal)} {p.unidadStockSimbolo}
                    </span>
                    {p.stockPendienteAprobacion > 0 ? (
                      <div className="mt-1 text-[11px] font-semibold" style={{ color: 'var(--df-ochre)' }}>
                        +{formatQty(p.stockPendienteAprobacion, p.permiteDecimal)} por aprobar
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className="rounded-lg px-2 py-0.5 text-xs font-bold"
                      style={{
                        backgroundColor: p.activo ? 'var(--df-sage-tint)' : 'var(--df-surface)',
                        color: 'var(--df-ink)',
                      }}
                    >
                      {p.activo ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInfoProduct(p)}
                        className="rounded-lg p-2 text-[#6B625B] transition-colors duration-150 ease-linear hover:bg-[#F1EDE4] hover:text-[#FF714E] cursor-pointer"
                        title="Ver ficha y fotos (5+)"
                      >
                        <Info className="h-4 w-4" />
                      </button>
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProduct(p);
                            setFormOpen(true);
                          }}
                          className="rounded-lg p-2 text-[#362D29] transition-colors duration-150 ease-linear hover:bg-[#F1EDE4] cursor-pointer"
                          title="Editar producto"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      ) : null}
                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={() =>
                            toggleStatusMutation.mutate({ id: p.id, activo: !p.activo })
                          }
                          className="rounded-lg p-2 text-[#6B625B] transition-colors duration-150 ease-linear hover:bg-[#F1EDE4] cursor-pointer"
                          title={p.activo ? 'Desactivar producto' : 'Reactivar producto'}
                        >
                          <Power className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
            {products.length === 0 && !productsQuery.isLoading ? (
              <tr>
                <td colSpan={canSeeCost ? 9 : 8} className="py-8 text-center">
                  <p className="text-sm font-semibold text-[#6B625B]">
                    No se encontraron productos para esta busqueda.
                  </p>
                  {canEdit && search.trim().length >= 3 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(null);
                        setInitialBarcode(normalizeBarcodeInput(search));
                        setFormOpen(true);
                      }}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--df-accent)' }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Crear producto con codigo "{normalizeBarcodeInput(search)}"
                    </button>
                  ) : null}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <ProductFormDialog
        open={formOpen}
        product={editingProduct}
        categories={bootstrapQuery.data?.categories ?? []}
        units={bootstrapQuery.data?.units ?? []}
        canEditCost={canSeeCost}
        initialBarcode={initialBarcode}
        onClose={() => {
          setFormOpen(false);
          setInitialBarcode(null);
        }}
        onSaved={() => {
          setInitialBarcode(null);
          void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
          void queryClient.invalidateQueries({ queryKey: ['products'] });
        }}
      />

      <ProductInfoModal
        product={infoProduct}
        open={Boolean(infoProduct)}
        onOpenChange={(open) => (!open ? setInfoProduct(null) : undefined)}
        onProductUpdated={(updated) => {
          setInfoProduct(updated);
          void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
          void queryClient.invalidateQueries({ queryKey: ['products'] });
        }}
      />
    </div>
  );
}
