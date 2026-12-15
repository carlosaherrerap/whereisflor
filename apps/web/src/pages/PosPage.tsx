import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Decimal from 'decimal.js';
import {
  Barcode,
  Search,
  Plus,
  Minus,
  Trash2,
  Scale,
  AlertTriangle,
  Tag,
  Banknote,
  ShoppingCart,
  Info,
  Image as ImageIcon,
  LayoutGrid,
  Milk,
  CupSoda,
  Candy,
  Carrot,
  Croissant,
  Ruler,
  Package,
  Smartphone,
  CreditCard,
  User,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  calcChange,
  calcLineSubtotal,
  canManageCatalog,
  canViewCostAndMargin,
  formatPen,
  formatQty,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  type PaymentMethod,
} from '@donde-flor/shared';
import { apiRequest, ApiError } from '../lib/api';
import { generateUuidV4 } from '../lib/uuid';
import { useAuth } from '../lib/auth-context';
import {
  findProductByScan,
  normalizeBarcodeInput,
  useBarcodeAutoScan,
  useScannerConfig,
} from '../lib/scanner-config';
import type {
  CategoryDto,
  ProductDto,
  PromotionDto,
  SaleDto,
  StockShortageItem,
  StoreConfigDto,
  UnitDto,
} from '../types';
import { BulkAddDialog } from '../components/BulkAddDialog';
import { ReceiptDialog } from '../components/ReceiptDialog';
import { ProductInfoModal } from '../components/ProductInfoModal';
import { ProductFormDialog } from '../components/ProductFormDialog';

interface CartItem {
  key: string;
  kind: 'product' | 'promotion';
  productId?: number;
  promotionId?: number;
  codigo: string;
  nombre: string;
  detalle: string;
  unidadSimbolo: string;
  permiteDecimal: boolean;
  precioUnitario: number;
  cantidad: number;
  stockActual: number;
  stockPendiente: number;
}

interface BootstrapResponse {
  categories: CategoryDto[];
  units?: UnitDto[];
  promotions: PromotionDto[];
  storeConfig: StoreConfigDto | null;
}

function getCategoryIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes('lacteo') || lower.includes('abarrote')) return Milk;
  if (lower.includes('bebida') || lower.includes('gaseosa')) return CupSoda;
  if (lower.includes('dulce') || lower.includes('snack')) return Candy;
  if (lower.includes('verdura') || lower.includes('mercado') || lower.includes('fruta')) return Carrot;
  if (lower.includes('pan') || lower.includes('huevo')) return Croissant;
  if (lower.includes('hogar') || lower.includes('medida') || lower.includes('granel')) return Ruler;
  return Package;
}

function getPaymentIcon(method: PaymentMethod) {
  if (method === 'EFECTIVO') return Banknote;
  if (method === 'YAPE' || method === 'PLIN') return Smartphone;
  return CreditCard;
}

export function PosPage() {
  const { user, storeConfig } = useAuth();
  const queryClient = useQueryClient();
  const [scannerConfig, setScannerConfig] = useScannerConfig();

  const activeTerminal = user?.terminalPrefijo ?? 'PC1';
  const canCreateFromScan = user ? canManageCatalog(user.role) : false;
  const canEditCost = user ? canViewCostAndMargin(user.role) : false;

  const [search, setSearch] = useState('');
  const [notFoundBarcode, setNotFoundBarcode] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [createBarcodeDraft, setCreateBarcodeDraft] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<number | 'ALL' | 'COMBOS'>('ALL');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [clienteNombre, setClienteNombre] = useState('');
  const [metodoPago, setMetodoPago] = useState<PaymentMethod>('EFECTIVO');
  const [cashReceived, setCashReceived] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateUuidV4());
  const [bulkProduct, setBulkProduct] = useState<ProductDto | null>(null);
  const [infoProduct, setInfoProduct] = useState<ProductDto | null>(null);
  const [completedSale, setCompletedSale] = useState<SaleDto | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [pendingShortages, setPendingShortages] = useState<StockShortageItem[] | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const cashInputRef = useRef<HTMLInputElement | null>(null);

  const refocusScanner = useCallback(() => {
    if (!scannerConfig.continuousFocus) return;
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
  }, [scannerConfig.continuousFocus]);

  const { data: bootstrap } = useQuery({
    queryKey: ['catalog-bootstrap'],
    queryFn: () => apiRequest<BootstrapResponse>('/api/catalog/bootstrap'),
  });

  const { data: productsData, isLoading: loadingProducts } = useQuery({
    queryKey: ['products', 'pos'],
    queryFn: () => apiRequest<{ products: ProductDto[] }>('/api/products'),
    refetchInterval: 15000,
  });

  const products = productsData?.products ?? [];
  const categories = bootstrap?.categories ?? [];
  const promotions = bootstrap?.promotions ?? [];

  // Atajos de teclado POS: F2 foco en busqueda, F4 foco en efectivo
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F2') {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (event.key === 'F4') {
        event.preventDefault();
        setMetodoPago('EFECTIVO');
        window.setTimeout(() => {
          cashInputRef.current?.focus();
          cashInputRef.current?.select();
        }, 30);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'COMBOS') return [];
    const term = search.trim().toLowerCase();
    return products.filter((p) => {
      if (typeof selectedCategory === 'number' && p.categoriaId !== selectedCategory) return false;
      if (!term) return true;
      return (
        p.nombre.toLowerCase().includes(term) ||
        p.codigoInterno.toLowerCase().includes(term) ||
        (p.codigoBarras?.toLowerCase().includes(term) ?? false) ||
        p.detalleComercial.toLowerCase().includes(term)
      );
    });
  }, [products, search, selectedCategory]);

  const filteredPromotions = useMemo(() => {
    if (typeof selectedCategory === 'number') return [];
    const term = search.trim().toLowerCase();
    return promotions.filter((promo) => {
      if (!term) return true;
      return (
        promo.nombre.toLowerCase().includes(term) ||
        promo.codigo.toLowerCase().includes(term)
      );
    });
  }, [promotions, search, selectedCategory]);

  const totalAmount = useMemo(() => {
    return cart
      .reduce(
        (acc, item) => acc.plus(new Decimal(calcLineSubtotal(item.cantidad, item.precioUnitario))),
        new Decimal(0),
      )
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber();
  }, [cart]);

  const isCashPayment = metodoPago === 'EFECTIVO';
  const numericCash = Number(cashReceived);
  const validCash = Number.isFinite(numericCash) && numericCash >= totalAmount && totalAmount > 0;
  const changeAmount = isCashPayment && validCash ? calcChange(numericCash, totalAmount) : 0;

  const addProductToCart = (product: ProductDto, qty: number) => {
    setCheckoutError(null);
    setPendingShortages(null);
    const key = `p-${product.id}`;
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.key === key);
      if (idx >= 0) {
        const next = [...prev];
        const updatedQty = new Decimal(next[idx].cantidad)
          .plus(qty)
          .toDecimalPlaces(product.permiteDecimal ? 3 : 0, Decimal.ROUND_HALF_UP)
          .toNumber();
        next[idx] = { ...next[idx], cantidad: updatedQty };
        return next;
      }
      return [
        ...prev,
        {
          key,
          kind: 'product',
          productId: product.id,
          codigo: product.codigoInterno,
          nombre: product.nombre,
          detalle: product.detalleComercial,
          unidadSimbolo: product.unidadStockSimbolo,
          permiteDecimal: product.permiteDecimal,
          precioUnitario: product.precioVenta,
          cantidad: qty,
          stockActual: product.stockActual,
          stockPendiente: product.stockPendienteAprobacion,
        },
      ];
    });
  };

  const addPromotionToCart = (promo: PromotionDto) => {
    setCheckoutError(null);
    setPendingShortages(null);
    const key = `pr-${promo.id}`;
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], cantidad: next[idx].cantidad + 1 };
        return next;
      }
      return [
        ...prev,
        {
          key,
          kind: 'promotion',
          promotionId: promo.id,
          codigo: promo.codigo,
          nombre: promo.nombre,
          detalle: promo.items.map((i) => `${i.cantidadRequerida}x ${i.nombre}`).join(' + '),
          unidadSimbolo: 'combo',
          permiteDecimal: false,
          precioUnitario: promo.precioPromo,
          cantidad: 1,
          stockActual: 999,
          stockPendiente: 0,
        },
      ];
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    setCheckoutError(null);
    setPendingShortages(null);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          const step = item.permiteDecimal ? delta * 0.25 : delta;
          const nextQty = new Decimal(item.cantidad)
            .plus(step)
            .toDecimalPlaces(item.permiteDecimal ? 3 : 0, Decimal.ROUND_HALF_UP)
            .toNumber();
          return { ...item, cantidad: nextQty };
        })
        .filter((item) => item.cantidad > 0),
    );
  };

  const removeCartItem = (key: string) => {
    setCheckoutError(null);
    setPendingShortages(null);
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const clearCart = () => {
    setCart([]);
    setClienteNombre('');
    setMetodoPago('EFECTIVO');
    setCashReceived('');
    setCheckoutError(null);
    setPendingShortages(null);
    setIdempotencyKey(generateUuidV4());
  };

  const saleMutation = useMutation({
    mutationFn: async (confirmarBajoAlerta: boolean) => {
      const payload = {
        idempotencyKey,
        terminalPrefijo: activeTerminal,
        clienteNombre: clienteNombre.trim() || null,
        metodoPago,
        efectivoRecibido: isCashPayment ? Number(cashReceived) : totalAmount,
        confirmarBajoAlerta,
        items: cart.map((item) =>
          item.kind === 'product'
            ? { productId: item.productId, cantidad: item.cantidad }
            : { promotionId: item.promotionId, cantidad: item.cantidad },
        ),
      };

      return apiRequest<{ sale: SaleDto }>('/api/sales', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (data) => {
      setCompletedSale(data.sale);
      clearCart();
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-live'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_STOCK') {
        const details = err.details as { shortages?: StockShortageItem[] } | undefined;
        setPendingShortages(details?.shortages ?? []);
        setCheckoutError(err.message);
      } else {
        setCheckoutError(
          err instanceof ApiError ? err.message : 'No se pudo completar la venta.',
        );
      }
    },
  });

  const handleCheckout = (confirmarBajoAlerta = false) => {
    setCheckoutError(null);
    if (cart.length === 0) {
      setCheckoutError('Agrega al menos un producto al ticket.');
      return;
    }
    if (isCashPayment) {
      if (!Number.isFinite(numericCash) || numericCash < totalAmount) {
        setCheckoutError(`Ingresa un monto recibido mayor o igual a ${formatPen(totalAmount)}.`);
        cashInputRef.current?.focus();
        return;
      }
    }
    saleMutation.mutate(confirmarBajoAlerta);
  };

  const processBarcodeScan = useCallback(
    (rawTerm: string, source: 'enter' | 'auto', isRapidBurst: boolean) => {
      const term = normalizeBarcodeInput(rawTerm);
      if (!term) return;

      const exact = findProductByScan(products, term);
      if (exact) {
        setNotFoundBarcode(null);
        setSearch('');
        if (exact.permiteDecimal) {
          setBulkProduct(exact);
          setScanNotice(`Producto a granel listo: ${exact.nombre}`);
        } else {
          addProductToCart(exact, 1);
          setScanNotice(`+1 ${exact.nombre} (${exact.codigoBarras || exact.codigoInterno})`);
          refocusScanner();
        }
        return;
      }

      if (source === 'enter' || isRapidBurst || /^\d{4,}$/.test(term)) {
        setScanNotice(null);
        setNotFoundBarcode(term);
        setSearch('');
        refocusScanner();
      }
    },
    [products, refocusScanner],
  );

  const { handleTextChange: handleScannerChange, resetBurst: resetScannerBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig.triggerMode,
      onAutoScan: (code, meta) => {
        processBarcodeScan(code, 'auto', meta.isRapidBurst);
      },
    });

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      e.preventDefault();
      resetScannerBurst();
      processBarcodeScan(search, 'enter', false);
    }
  };

  const handleProductUpdatedFromModal = (updated: ProductDto) => {
    setInfoProduct(updated);
    void queryClient.invalidateQueries({ queryKey: ['products'] });
  };

  const canSubmitCheckout =
    cart.length > 0 && !saleMutation.isPending && (!isCashPayment || validCash);

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      {/* Columna 1: Barra lateral de categorias (compacta, sin espacios vacios) */}
      <aside className="flex w-full gap-1.5 overflow-x-auto pb-1 lg:w-52 lg:shrink-0 lg:flex-col lg:overflow-visible lg:pb-0">
        <button
          type="button"
          onClick={() => setSelectedCategory('ALL')}
          className="font-display flex shrink-0 items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left text-sm font-extrabold transition-colors duration-150 ease-linear cursor-pointer"
          style={{
            backgroundColor: selectedCategory === 'ALL' ? 'var(--df-accent)' : '#FFFDF9',
            borderColor: selectedCategory === 'ALL' ? 'var(--df-accent)' : '#E5DAC8',
            color: selectedCategory === 'ALL' ? '#FFFFFF' : 'var(--df-ink)',
          }}
        >
          <LayoutGrid className="h-4 w-4 shrink-0" />
          <span>Todos</span>
        </button>

        {promotions.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedCategory('COMBOS')}
            className="font-display flex shrink-0 items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left text-sm font-extrabold transition-colors duration-150 ease-linear cursor-pointer"
            style={{
              backgroundColor: selectedCategory === 'COMBOS' ? 'var(--df-accent)' : '#FFFDF9',
              borderColor: selectedCategory === 'COMBOS' ? 'var(--df-accent)' : '#E5DAC8',
              color: selectedCategory === 'COMBOS' ? '#FFFFFF' : 'var(--df-ink)',
            }}
          >
            <Tag className="h-4 w-4 shrink-0" />
            <span>Combos ({promotions.length})</span>
          </button>
        )}

        {categories.map((cat) => {
          const active = selectedCategory === cat.id;
          const CatIcon = getCategoryIcon(cat.nombre);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className="font-display flex shrink-0 items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left text-sm font-bold transition-colors duration-150 ease-linear cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--df-accent)' : '#FFFDF9',
                borderColor: active ? 'var(--df-accent)' : '#E5DAC8',
                color: active ? '#FFFFFF' : 'var(--df-ink)',
              }}
            >
              <CatIcon
                className="h-4 w-4 shrink-0"
                style={{ color: active ? '#FFFFFF' : 'var(--df-accent)' }}
              />
              <span className="truncate">{cat.nombre}</span>
            </button>
          );
        })}
      </aside>

      {/* Columna 2: Buscador llamativo, Combos y Grilla de Productos */}
      <section className="min-w-0 flex-1 space-y-3">
        {/* Buscador principal sincronizado con POS-D PRO DESK */}
        <div>
          <div
            className="flex items-center gap-2.5 rounded-2xl border-2 px-4 py-2.5 transition-colors duration-150 ease-linear focus-within:border-[#FF714E]"
            style={{ backgroundColor: '#FFFDF9', borderColor: '#E2D7C5' }}
          >
            <Barcode className="h-5 w-5 shrink-0 text-[#FF714E]" />
            <input
              ref={searchInputRef}
              type="text"
              autoFocus={scannerConfig.continuousFocus}
              value={search}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[\r\n]+/g, '');
                setSearch(cleaned);
                if (notFoundBarcode && cleaned.length > 0) setNotFoundBarcode(null);
                handleScannerChange(cleaned);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Escanea codigo de barras o busca nombre, p00001..."
              className="w-full bg-transparent text-base font-semibold text-[#362D29] placeholder:text-[#8E8479] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  resetScannerBurst();
                  setSearch('');
                  refocusScanner();
                }}
                className="rounded-lg bg-[#F1EDE4] px-2 py-0.5 text-xs font-bold text-[#6B625B] cursor-pointer"
              >
                Limpiar
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const nextFocus = !scannerConfig.continuousFocus;
                setScannerConfig({ ...scannerConfig, continuousFocus: nextFocus });
                if (nextFocus) {
                  window.setTimeout(() => searchInputRef.current?.focus(), 40);
                }
              }}
              className="flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-extrabold cursor-pointer transition-colors duration-150 ease-linear"
              style={{
                backgroundColor: scannerConfig.continuousFocus ? 'var(--df-accent)' : '#F5EFE6',
                borderColor: scannerConfig.continuousFocus ? 'var(--df-accent)' : '#DDD3C3',
                color: scannerConfig.continuousFocus ? '#FFFFFF' : '#362D29',
              }}
              title="Alternar foco automatico manos libres para lector de barras"
            >
              <Barcode className="h-3.5 w-3.5" />
              <span>
                {scannerConfig.continuousFocus
                  ? scannerConfig.triggerMode === 'auto'
                    ? 'Auto listo'
                    : 'Escaner listo'
                  : 'Manual'}
              </span>
            </button>
            <span
              className="shrink-0 rounded-lg border px-2 py-0.5 text-xs font-extrabold text-[#6B625B]"
              style={{ backgroundColor: '#F5EFE6', borderColor: '#DDD3C3' }}
            >
              F2
            </span>
          </div>

          {notFoundBarcode && (
            <div
              className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs"
              style={{
                backgroundColor: 'var(--df-accent-soft)',
                borderColor: '#F2B8A6',
                color: '#362D29',
              }}
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#FF714E]" />
                <span>
                  Codigo no encontrado: <strong className="font-extrabold">{notFoundBarcode}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                {canCreateFromScan ? (
                  <button
                    type="button"
                    onClick={() => setCreateBarcodeDraft(notFoundBarcode)}
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-extrabold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--df-accent)' }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Crear producto con este codigo
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setNotFoundBarcode(null)}
                  className="rounded-md p-1 text-[#6B625B] hover:bg-[#EFE7DA] cursor-pointer"
                  aria-label="Cerrar aviso"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {scanNotice && !notFoundBarcode && (
            <div
              className="mt-2 flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs font-bold"
              style={{ backgroundColor: 'var(--df-sage-tint)', color: '#285C43' }}
            >
              <div className="flex items-center gap-1.5 truncate">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{scanNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setScanNotice(null)}
                className="rounded-md p-0.5 text-[#285C43] cursor-pointer"
                aria-label="Cerrar confirmacion de escaneo"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <p className="mt-1 px-1 text-[11px] font-semibold text-[#7A7066]">
            Atajos: F2 buscar · F4 efectivo · Modo lector actual:{' '}
            {scannerConfig.triggerMode === 'auto' ? 'Solo Escaneo (automatico)' : 'Escaneo + Enter'}
          </p>
        </div>

        {/* Franja de Combos */}
        {filteredPromotions.length > 0 && (
          <div className="space-y-2">
            {filteredPromotions.map((promo) => (
              <div
                key={promo.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-dashed px-4 py-3"
                style={{ backgroundColor: '#FFF1EB', borderColor: '#F4B9A7' }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#C4563B]">
                    <Tag className="h-3.5 w-3.5" />
                    <span>{promo.codigo} · COMBO</span>
                  </div>
                  <div className="font-display text-base font-extrabold text-[#362D29]">
                    {promo.nombre}
                  </div>
                  <div className="text-xs font-semibold text-[#7A6B63]">
                    {promo.items
                      .map((i) => `${formatQty(i.cantidadRequerida, false)}x ${i.nombre}`)
                      .join(' + ')}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="font-display font-tabular text-2xl font-extrabold text-[#362D29]">
                    {formatPen(promo.precioPromo)}
                  </div>
                  <button
                    type="button"
                    onClick={() => addPromotionToCart(promo)}
                    className="font-display flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-extrabold text-white transition-opacity duration-150 ease-linear hover:opacity-90 cursor-pointer"
                    style={{ backgroundColor: 'var(--df-accent)' }}
                  >
                    <Plus className="h-4 w-4" />
                    Agregar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Grilla compacta de productos */}
        {selectedCategory !== 'COMBOS' && (
          loadingProducts ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-44 rounded-2xl border p-3.5"
                  style={{ backgroundColor: '#F5EFE6', borderColor: '#E5DAC8' }}
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div
              className="rounded-2xl border p-8 text-center text-sm font-semibold text-[#6B625B]"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
            >
              No se encontraron productos con ese filtro o busqueda.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((product) => {
                const isLow = product.stockActual <= product.stockMinimo;
                const photoCount = product.images?.length ?? 0;

                return (
                  <article
                    key={product.id}
                    className="flex flex-col justify-between rounded-2xl border p-3.5 transition-colors duration-150 ease-linear hover:border-[#FF714E]"
                    style={{ backgroundColor: '#FAF4EB', borderColor: '#E5DAC8' }}
                  >
                    {/* Cabecera: codigo + categoria + stock + boton info */}
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 text-[10px] font-extrabold uppercase tracking-wide text-[#7A7066] leading-tight">
                          <span className="text-[#362D29]">{product.codigoInterno}</span> ·{' '}
                          {product.categoriaNombre}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <span
                            className="font-tabular rounded-lg px-2 py-0.5 text-[11px] font-extrabold"
                            style={{
                              backgroundColor: isLow ? 'var(--df-danger-tint)' : '#E2EFE7',
                              color: isLow ? 'var(--df-danger)' : '#2F684C',
                            }}
                          >
                            Stock: {formatQty(product.stockActual, product.permiteDecimal)}{' '}
                            {product.unidadStockSimbolo}
                          </span>
                          <button
                            type="button"
                            onClick={() => setInfoProduct(product)}
                            className="flex h-6 w-6 items-center justify-center rounded-lg border text-[#6B625B] transition-colors duration-150 ease-linear hover:border-[#FF714E] hover:text-[#FF714E] cursor-pointer"
                            style={{ backgroundColor: '#FFFDF9', borderColor: '#DDD2C0' }}
                            title="Ver informacion completa y fotos del producto"
                            aria-label={`Informacion de ${product.nombre}`}
                          >
                            <Info className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Cuerpo: nombre + detalle comercial + imagen principal / skeleton */}
                      <div className="mt-2.5 flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <h3 className="font-display text-base font-extrabold leading-snug text-[#362D29]">
                            {product.nombre}
                          </h3>
                          <p className="mt-0.5 text-xs font-semibold text-[#6B625B] leading-snug">
                            {product.detalleComercial}
                          </p>
                          {product.stockPendienteAprobacion > 0 && (
                            <div
                              className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold"
                              style={{ backgroundColor: 'var(--df-ochre-tint)', color: '#8A5F20' }}
                            >
                              <AlertTriangle className="h-3 w-3" />
                              En recepcion: +{formatQty(product.stockPendienteAprobacion, product.permiteDecimal)}{' '}
                              {product.unidadStockSimbolo}
                            </div>
                          )}
                        </div>

                        {/* Miniatura principal o skeleton clickable */}
                        <button
                          type="button"
                          onClick={() => setInfoProduct(product)}
                          className="relative flex h-16 w-16 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border cursor-pointer"
                          style={{ backgroundColor: '#EFE7DA', borderColor: '#E2D7C5' }}
                          title="Ver fotos y ficha del producto"
                        >
                          {product.imagenPrincipalUrl ? (
                            <img
                              src={product.imagenPrincipalUrl}
                              alt={product.nombre}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center gap-1 text-[#A4998A]">
                              <ImageIcon className="h-5 w-5" />
                              <div className="h-1.5 w-8 rounded-full bg-[#DFD6C7]" />
                            </div>
                          )}
                          {photoCount > 1 && (
                            <span
                              className="absolute bottom-1 right-1 rounded px-1 text-[9px] font-extrabold text-white"
                              style={{ backgroundColor: 'var(--df-accent)' }}
                            >
                              {photoCount}
                            </span>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Pie: Precio y botones de accion llamativos */}
                    <div className="mt-3.5 flex items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor: '#E9DFD0' }}>
                      <div className="font-display font-tabular text-lg font-extrabold text-[#362D29]">
                        {formatPen(product.precioVenta)}
                        <span className="text-xs font-bold text-[#7A7066]">
                          /{product.unidadStockSimbolo}
                        </span>
                      </div>

                      {product.permiteDecimal ? (
                        <button
                          type="button"
                          onClick={() => setBulkProduct(product)}
                          className="font-display flex flex-1 max-w-[140px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold text-white transition-opacity duration-150 ease-linear hover:opacity-90 cursor-pointer"
                          style={{ backgroundColor: 'var(--df-accent)' }}
                        >
                          <Scale className="h-3.5 w-3.5" />
                          Pesar / S/
                        </button>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => addProductToCart(product, 1)}
                            className="font-display rounded-xl px-3 py-1.5 text-xs font-extrabold text-white transition-opacity duration-150 ease-linear hover:opacity-90 cursor-pointer"
                            style={{ backgroundColor: 'var(--df-accent)' }}
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            onClick={() => addProductToCart(product, 6)}
                            className="font-display rounded-xl border px-2 py-1.5 text-xs font-extrabold text-[#362D29] transition-colors duration-150 ease-linear hover:bg-[#EFE7DA] cursor-pointer"
                            style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
                          >
                            +6
                          </button>
                          <button
                            type="button"
                            onClick={() => addProductToCart(product, 12)}
                            className="font-display rounded-xl border px-2 py-1.5 text-xs font-extrabold text-[#362D29] transition-colors duration-150 ease-linear hover:bg-[#EFE7DA] cursor-pointer"
                            style={{ backgroundColor: '#FFFDF9', borderColor: '#DFD4C2' }}
                          >
                            +12
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )
        )}
      </section>

      {/* Columna 3: Ticket lateral fijo con cliente opcional y metodo de pago */}
      <aside
        className="flex w-full flex-col rounded-3xl border p-4 lg:sticky lg:top-[72px] lg:w-[375px] lg:shrink-0 xl:w-[405px]"
        style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
      >
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: '#EDE5D8' }}>
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-[#FF714E]" />
            <h2 className="font-display text-xl font-extrabold text-[#362D29]">
              Ticket {activeTerminal}
            </h2>
          </div>

          <button
            type="button"
            onClick={clearCart}
            disabled={cart.length === 0}
            className="flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold text-[#6B625B] transition-colors duration-150 ease-linear hover:bg-[#F5EFE6] disabled:opacity-40 cursor-pointer"
            style={{ backgroundColor: '#FAF4EB', borderColor: '#E5DAC8' }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Limpiar
          </button>
        </div>

        {/* Lista de items en ticket */}
        <div className="mt-3 max-h-[34vh] space-y-2 overflow-y-auto pr-0.5">
          {cart.length === 0 ? (
            <div
              className="rounded-2xl border border-dashed py-8 text-center text-xs font-semibold text-[#8A7F74]"
              style={{ backgroundColor: '#FAF6EF', borderColor: '#E0D6C6' }}
            >
              Aun no hay productos en el ticket.
              <br />
              Presiona +1 o Pesar / S/ en cualquier tarjeta.
            </div>
          ) : (
            cart.map((item) => {
              const lineSub = calcLineSubtotal(item.cantidad, item.precioUnitario);
              return (
                <div
                  key={item.key}
                  className="rounded-2xl border p-3"
                  style={{ backgroundColor: '#FAF4EB', borderColor: '#E6DCCB' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-sm font-extrabold text-[#362D29] leading-tight">
                        {item.nombre}
                      </div>
                      <div className="text-[11px] font-semibold text-[#7A7066]">
                        {item.detalle} · {formatPen(item.precioUnitario)}/{item.unidadSimbolo}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCartItem(item.key)}
                      className="rounded-lg p-1 text-[#B3483B] hover:bg-[#F7E3DF] cursor-pointer"
                      aria-label={`Quitar ${item.nombre}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.key, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border bg-[#FFFDF9] text-[#362D29] cursor-pointer"
                        style={{ borderColor: '#DDD2C0' }}
                        aria-label="Restar cantidad"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-tabular min-w-[66px] text-center text-xs font-extrabold text-[#362D29]">
                        {formatQty(item.cantidad, item.permiteDecimal)} {item.unidadSimbolo}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.key, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border bg-[#FFFDF9] text-[#362D29] cursor-pointer"
                        style={{ borderColor: '#DDD2C0' }}
                        aria-label="Sumar cantidad"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="font-display font-tabular text-base font-extrabold text-[#362D29]">
                      {formatPen(lineSub)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bloque de Cliente opcional, Metodo de Pago y Cobro */}
        <div className="mt-3 space-y-3 border-t pt-3" style={{ borderColor: '#EDE5D8' }}>
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wide text-[#6B625B]">
              Total a cobrar
            </span>
            <span className="font-display font-tabular text-3xl font-extrabold text-[#362D29]">
              {formatPen(totalAmount)}
            </span>
          </div>

          {/* Nombre del cliente (opcional) */}
          <div
            className="flex items-center gap-2 rounded-xl border px-3 py-2"
            style={{ backgroundColor: '#FAF6EF', borderColor: '#E2D7C5' }}
          >
            <User className="h-4 w-4 shrink-0 text-[#8A7F74]" />
            <input
              type="text"
              value={clienteNombre}
              onChange={(e) => setClienteNombre(e.target.value)}
              placeholder="Nombre del cliente (opcional)"
              maxLength={120}
              className="w-full bg-transparent text-xs font-semibold text-[#362D29] placeholder:text-[#8E8479] focus:outline-none"
            />
          </div>

          {/* Selector de Metodo de Pago */}
          <div>
            <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#6B625B]">
              Metodo de pago
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PAYMENT_METHODS.map((method) => {
                const active = metodoPago === method;
                const PayIcon = getPaymentIcon(method);
                return (
                  <button
                    key={method}
                    type="button"
                    onClick={() => {
                      setMetodoPago(method);
                      setCheckoutError(null);
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-extrabold transition-colors duration-150 ease-linear cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--df-accent)' : '#FAF4EB',
                      borderColor: active ? 'var(--df-accent)' : '#E2D7C5',
                      color: active ? '#FFFFFF' : 'var(--df-ink)',
                    }}
                  >
                    <PayIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{PAYMENT_METHOD_LABELS[method]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Si es Efectivo: input recibido + billetes rapidos + vuelto */}
          {isCashPayment ? (
            <div className="space-y-2">
              <div
                className="flex items-center gap-2 rounded-xl border-2 px-3 py-2 focus-within:border-[#FF714E]"
                style={{ backgroundColor: '#FFFDF9', borderColor: '#E2D7C5' }}
              >
                <Banknote className="h-4 w-4 shrink-0 text-[#6B625B]" />
                <input
                  ref={cashInputRef}
                  type="number"
                  min="0"
                  step="0.10"
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  placeholder="Efectivo recibido en S/ (F4)"
                  className="font-tabular w-full bg-transparent text-sm font-bold text-[#362D29] placeholder:text-[#8E8479] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-5 gap-1">
                <button
                  type="button"
                  onClick={() => setCashReceived(totalAmount > 0 ? totalAmount.toFixed(2) : '')}
                  className="rounded-lg border py-1.5 text-[11px] font-extrabold text-[#362D29] hover:bg-[#EFE7DA] cursor-pointer"
                  style={{ backgroundColor: '#FAF4EB', borderColor: '#E2D7C5' }}
                >
                  Exacto
                </button>
                {[10, 20, 50, 100].map((bill) => (
                  <button
                    key={bill}
                    type="button"
                    onClick={() => setCashReceived(String(bill))}
                    className="font-tabular rounded-lg border py-1.5 text-[11px] font-extrabold text-[#362D29] hover:bg-[#EFE7DA] cursor-pointer"
                    style={{ backgroundColor: '#FAF4EB', borderColor: '#E2D7C5' }}
                  >
                    S/{bill}
                  </button>
                ))}
              </div>

              <div
                className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-extrabold"
                style={{ backgroundColor: '#E2EFE7', color: '#285C43' }}
              >
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  Vuelto para entregar:
                </span>
                <span className="font-display font-tabular text-base font-extrabold">
                  {formatPen(changeAmount)}
                </span>
              </div>
            </div>
          ) : (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs font-bold"
              style={{ backgroundColor: '#E5EFEA', borderColor: '#C5DEC9', color: '#285C43' }}
            >
              Pago confirmado por {PAYMENT_METHOD_LABELS[metodoPago]} (verifica la captura del cliente).
              <div className="mt-0.5 font-tabular text-sm font-extrabold">
                Monto exacto: {formatPen(totalAmount)}
              </div>
            </div>
          )}

          {checkoutError && (
            <div
              className="rounded-xl p-3 text-xs font-semibold"
              style={{ backgroundColor: 'var(--df-danger-tint)', color: 'var(--df-danger)' }}
            >
              <p>{checkoutError}</p>
              {pendingShortages && pendingShortages.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {pendingShortages.map((s) => (
                    <div key={s.productId} className="text-[11px] text-[#362D29]">
                      - {s.nombre}: stock {s.stockActual} {s.unidadSimbolo}
                      {s.stockPendienteAprobacion > 0
                        ? ` (+${s.stockPendienteAprobacion} en recepcion)`
                        : ''}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleCheckout(true)}
                    disabled={saleMutation.isPending}
                    className="mt-1 w-full rounded-lg px-3 py-2 text-xs font-extrabold text-[#362D29] cursor-pointer"
                    style={{ backgroundColor: 'var(--df-ochre-tint)' }}
                  >
                    Confirmar venta bajo alerta de stock
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={!canSubmitCheckout}
            onClick={() => handleCheckout(false)}
            className="font-display flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-base font-extrabold text-white transition-opacity duration-150 ease-linear hover:opacity-95 disabled:opacity-45 cursor-pointer"
            style={{ backgroundColor: 'var(--df-accent)' }}
          >
            <Banknote className="h-5 w-5" />
            {saleMutation.isPending ? 'Registrando venta...' : 'Cobrar y Emitir Boleta'}
          </button>
        </div>
      </aside>

      {/* Modales operativos */}
      <BulkAddDialog
        product={bulkProduct}
        open={Boolean(bulkProduct)}
        onClose={() => {
          setBulkProduct(null);
          refocusScanner();
        }}
        onConfirm={(prod, qty) => {
          addProductToCart(prod, qty);
          setBulkProduct(null);
          refocusScanner();
        }}
      />

      <ProductInfoModal
        product={infoProduct}
        open={Boolean(infoProduct)}
        onOpenChange={(open) => {
          if (!open) {
            setInfoProduct(null);
            refocusScanner();
          }
        }}
        onProductUpdated={handleProductUpdatedFromModal}
      />

      <ReceiptDialog
        sale={completedSale}
        storeConfig={bootstrap?.storeConfig ?? storeConfig}
        open={Boolean(completedSale)}
        onClose={() => {
          setCompletedSale(null);
          refocusScanner();
        }}
      />

      {canCreateFromScan ? (
        <ProductFormDialog
          open={Boolean(createBarcodeDraft)}
          product={null}
          categories={categories}
          units={bootstrap?.units ?? []}
          canEditCost={canEditCost}
          initialBarcode={createBarcodeDraft}
          onClose={() => {
            setCreateBarcodeDraft(null);
            refocusScanner();
          }}
          onSaved={() => {
            setNotFoundBarcode(null);
            setCreateBarcodeDraft(null);
            void queryClient.invalidateQueries({ queryKey: ['products'] });
            void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
            refocusScanner();
          }}
        />
      ) : null}
    </div>
  );
}
