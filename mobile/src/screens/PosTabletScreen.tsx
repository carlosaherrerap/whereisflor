import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Decimal from 'decimal.js';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import {
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  type AuthSession,
  type CartLine,
  type CategoryItem,
  type PaymentMethod,
  type ProductItem,
  type PromotionItem,
  type QueuedSaleRecord,
  type SaleRecord,
  type ScannerConfig,
  type StockShortageItem,
  type StoreConfigItem,
  type UnitItem,
} from '../types';
import { MobileApiError, resolveMediaUrl, submitSaleToServer } from '../lib/api';
import { allocateNextLocalSeq, loadQueue, saveQueue } from '../lib/storage';
import { formatPen, formatQty, generateUuidV4 } from '../lib/uuid';
import { findProductByScan, normalizeBarcodeInput } from '../lib/barcode';
import { useBarcodeAutoScan } from '../hooks/useBarcodeAutoScan';
import { BulkModal } from '../components/BulkModal';
import { ProductFormModal } from '../components/ProductFormModal';
import { ProductInfoModal } from '../components/ProductInfoModal';
import { ReceiptModal } from '../components/ReceiptModal';

interface PosTabletScreenProps {
  session: AuthSession;
  storeConfig: StoreConfigItem | null;
  categories: CategoryItem[];
  units: UnitItem[];
  products: ProductItem[];
  promotions: PromotionItem[];
  scannerConfig: ScannerConfig;
  onScannerConfigChange: (config: ScannerConfig) => void;
  netOk: boolean;
  dbOk: boolean;
  onSaleCompleted: () => void;
  onCatalogMutated: () => void;
  onQueueUpdated: (queue: QueuedSaleRecord[]) => void;
  onProductUpdated: (product: ProductItem) => void;
  onSessionExpired: () => void;
}

function getCategoryIconName(
  name: string,
): React.ComponentProps<typeof MaterialCommunityIcons>['name'] {
  const lower = name.toLowerCase();
  if (lower.includes('lacteo') || lower.includes('abarrote')) return 'bottle-soda-outline';
  if (lower.includes('bebida') || lower.includes('gaseosa')) return 'cup-outline';
  if (lower.includes('dulce') || lower.includes('snack')) return 'candy-outline';
  if (lower.includes('verdura') || lower.includes('mercado') || lower.includes('fruta')) {
    return 'carrot';
  }
  if (lower.includes('pan') || lower.includes('huevo')) return 'baguette';
  if (lower.includes('hogar') || lower.includes('medida') || lower.includes('granel')) {
    return 'ruler';
  }
  return 'package-variant-closed';
}

function getPaymentIconName(
  method: PaymentMethod,
): React.ComponentProps<typeof MaterialCommunityIcons>['name'] {
  if (method === 'EFECTIVO') return 'cash';
  if (method === 'YAPE' || method === 'PLIN') return 'cellphone';
  return 'credit-card-outline';
}

export function PosTabletScreen({
  session,
  storeConfig,
  categories,
  units,
  products,
  promotions,
  scannerConfig,
  onScannerConfigChange,
  netOk,
  dbOk,
  onSaleCompleted,
  onCatalogMutated,
  onQueueUpdated,
  onProductUpdated,
  onSessionExpired,
}: PosTabletScreenProps) {
  const { width } = useWindowDimensions();
  const gridCols = width >= 1160 ? 3 : 2;
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const canCreateFromScan =
    session.user.role === 'admin' || session.user.role === 'jefe_tienda';

  const [selectedCategory, setSelectedCategory] = useState<number | 'ALL' | 'COMBOS'>('ALL');
  const [search, setSearch] = useState('');
  const [notFoundBarcode, setNotFoundBarcode] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [createBarcodeDraft, setCreateBarcodeDraft] = useState<string | null>(null);
  const [showSoftKeyboard, setShowSoftKeyboard] = useState(!scannerConfig.hideSoftKeyboard);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [clienteNombre, setClienteNombre] = useState('');

  useEffect(() => {
    setShowSoftKeyboard(!scannerConfig.hideSoftKeyboard);
  }, [scannerConfig.hideSoftKeyboard]);

  const refocusScanner = useCallback(() => {
    if (!scannerConfig.continuousFocus) return;
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 70);
  }, [scannerConfig.continuousFocus]);
  const [metodoPago, setMetodoPago] = useState<PaymentMethod>('EFECTIVO');
  const [cashReceived, setCashReceived] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateUuidV4());

  const [bulkProduct, setBulkProduct] = useState<ProductItem | null>(null);
  const [infoProduct, setInfoProduct] = useState<ProductItem | null>(null);
  const [completedSale, setCompletedSale] = useState<SaleRecord | null>(null);
  const [pendingShortages, setPendingShortages] = useState<StockShortageItem[] | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);
  const [busyCheckout, setBusyCheckout] = useState(false);

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'COMBOS') return [];
    const term = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.activo) return false;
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
    return promotions.filter(
      (pr) => !term || pr.nombre.toLowerCase().includes(term) || pr.codigo.toLowerCase().includes(term),
    );
  }, [promotions, search, selectedCategory]);

  const totalAmount = useMemo(() => {
    return cart
      .reduce(
        (acc, item) => acc.plus(new Decimal(item.cantidad).times(item.precioUnitario)),
        new Decimal(0),
      )
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber();
  }, [cart]);

  const isCash = metodoPago === 'EFECTIVO';
  const numericCash = Number(cashReceived.replace(',', '.'));
  const validCash = Number.isFinite(numericCash) && numericCash >= totalAmount && totalAmount > 0;
  const changeAmount =
    isCash && validCash
      ? new Decimal(numericCash).minus(totalAmount).toDecimalPlaces(2).toNumber()
      : 0;

  const addProduct = (product: ProductItem, qty: number) => {
    setCheckoutError(null);
    setPendingShortages(null);
    const key = `p-${product.id}`;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          cantidad: new Decimal(next[idx].cantidad)
            .plus(qty)
            .toDecimalPlaces(product.permiteDecimal ? 3 : 0)
            .toNumber(),
        };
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
        },
      ];
    });
  };

  const addPromotion = (promo: PromotionItem) => {
    setCheckoutError(null);
    setPendingShortages(null);
    const key = `pr-${promo.id}`;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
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
          detalle: promo.items
            .map((i) => `${formatQty(i.cantidadRequerida, false)}x ${i.nombre}`)
            .join(' + '),
          unidadSimbolo: 'combo',
          permiteDecimal: false,
          precioUnitario: promo.precioPromo,
          cantidad: 1,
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
            .toDecimalPlaces(item.permiteDecimal ? 3 : 0)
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

  const enqueueOfflineSale = async (localSeq: number) => {
    const record: QueuedSaleRecord = {
      localSeq,
      idempotencyKey,
      terminalPrefijo: session.user.terminalPrefijo,
      clienteNombre: clienteNombre.trim() || null,
      metodoPago,
      total: totalAmount,
      efectivoRecibido: isCash ? numericCash : totalAmount,
      vuelto: isCash ? changeAmount : 0,
      deviceCreatedAt: new Date().toISOString(),
      status: 'PENDIENTE',
      numeroComprobante: null,
      lastError: null,
      itemsSummary: cart
        .map((c) => `${formatQty(c.cantidad, c.permiteDecimal)}x ${c.nombre}`)
        .join(', '),
      payloadItems: cart.map((c) =>
        c.kind === 'product'
          ? { productId: c.productId, cantidad: c.cantidad }
          : { promotionId: c.promotionId, cantidad: c.cantidad },
      ),
    };
    const existing = await loadQueue();
    const nextQueue = [...existing, record];
    await saveQueue(nextQueue);
    onQueueUpdated(nextQueue);
    clearCart();
    setOfflineNotice(
      `Sin conexion: Orden #${localSeq} guardada localmente en Cola Offline. Se subira en orden al volver la red.`,
    );
  };

  const handleCheckout = async (confirmarBajoAlerta = false) => {
    setCheckoutError(null);
    setOfflineNotice(null);
    if (cart.length === 0) {
      setCheckoutError('Agrega al menos un producto al ticket.');
      return;
    }
    if (isCash && !validCash) {
      setCheckoutError(`Ingresa un monto recibido mayor o igual a ${formatPen(totalAmount)}.`);
      return;
    }

    setBusyCheckout(true);
    try {
      const localSeq = await allocateNextLocalSeq();
      const payloadItems = cart.map((c) =>
        c.kind === 'product'
          ? { productId: c.productId, cantidad: c.cantidad }
          : { promotionId: c.promotionId, cantidad: c.cantidad },
      );

      if (!netOk || !dbOk) {
        await enqueueOfflineSale(localSeq);
        return;
      }

      try {
        const sale = await submitSaleToServer(session, {
          idempotencyKey,
          terminalPrefijo: session.user.terminalPrefijo,
          localSeq,
          deviceCreatedAt: new Date().toISOString(),
          clienteNombre: clienteNombre.trim() || null,
          metodoPago,
          efectivoRecibido: isCash ? numericCash : totalAmount,
          confirmarBajoAlerta,
          items: payloadItems,
        });

        // Registrar tambien en historial de cola como SINCRONIZADO con su localSeq
        const existing = await loadQueue();
        const syncedItem: QueuedSaleRecord = {
          localSeq,
          idempotencyKey,
          terminalPrefijo: session.user.terminalPrefijo,
          clienteNombre: sale.clienteNombre,
          metodoPago,
          total: sale.total,
          efectivoRecibido: sale.efectivoRecibido,
          vuelto: sale.vuelto,
          deviceCreatedAt: sale.deviceCreatedAt,
          status: 'SINCRONIZADO',
          numeroComprobante: sale.numeroComprobante,
          lastError: null,
          itemsSummary: cart
            .map((c) => `${formatQty(c.cantidad, c.permiteDecimal)}x ${c.nombre}`)
            .join(', '),
          payloadItems,
        };
        const nextQueue = [...existing, syncedItem];
        await saveQueue(nextQueue);
        onQueueUpdated(nextQueue);

        setCompletedSale(sale);
        clearCart();
        onSaleCompleted();
      } catch (err) {
        if (err instanceof MobileApiError) {
          if (err.status === 401) {
            onSessionExpired();
            return;
          }
          if (err.code === 'INSUFFICIENT_STOCK') {
            const details = err.details as { shortages?: StockShortageItem[] } | undefined;
            setPendingShortages(details?.shortages ?? []);
            setCheckoutError(err.message);
            return;
          }
          setCheckoutError(err.message);
          return;
        }
        // Caida subita de red durante el cobro -> respaldo inmediato en cola offline
        await enqueueOfflineSale(localSeq);
      }
    } finally {
      setBusyCheckout(false);
    }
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
          addProduct(exact, 1);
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
    [products, addProduct, refocusScanner],
  );

  const { handleTextChange: handleScannerChange, resetBurst: resetScannerBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig.triggerMode,
      onAutoScan: (code, meta) => {
        processBarcodeScan(code, 'auto', meta.isRapidBurst);
      },
    });

  const handleSearchSubmit = () => {
    resetScannerBurst();
    processBarcodeScan(search, 'enter', false);
  };

  return (
    <View style={styles.posBody}>
      {/* Columna 1: Categorias con iconos identicos a web */}
      <ScrollView style={styles.catRail} contentContainerStyle={{ gap: 6, paddingBottom: 16 }}>
        <Pressable
          onPress={() => setSelectedCategory('ALL')}
          style={[styles.catBtn, selectedCategory === 'ALL' && styles.catBtnActive]}
        >
          <MaterialCommunityIcons
            name="view-grid-outline"
            size={16}
            color={selectedCategory === 'ALL' ? DF_COLORS.white : DF_COLORS.ink}
          />
          <Text style={[styles.catText, selectedCategory === 'ALL' && styles.catTextActive]}>
            Todos
          </Text>
        </Pressable>

        {promotions.length > 0 ? (
          <Pressable
            onPress={() => setSelectedCategory('COMBOS')}
            style={[styles.catBtn, selectedCategory === 'COMBOS' && styles.catBtnActive]}
          >
            <MaterialCommunityIcons
              name="tag-outline"
              size={16}
              color={selectedCategory === 'COMBOS' ? DF_COLORS.white : DF_COLORS.ink}
            />
            <Text style={[styles.catText, selectedCategory === 'COMBOS' && styles.catTextActive]}>
              Combos ({promotions.length})
            </Text>
          </Pressable>
        ) : null}

        {categories.map((cat) => {
          const active = selectedCategory === cat.id;
          return (
            <Pressable
              key={cat.id}
              onPress={() => setSelectedCategory(cat.id)}
              style={[styles.catBtn, active && styles.catBtnActive]}
            >
              <MaterialCommunityIcons
                name={getCategoryIconName(cat.nombre)}
                size={16}
                color={active ? DF_COLORS.white : DF_COLORS.accent}
              />
              <Text style={[styles.catText, active && styles.catTextActive]} numberOfLines={2}>
                {cat.nombre}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Columna 2: Buscador sincronizado POS-D, Combos y Grilla */}
      <View style={styles.catalogCol}>
        <View style={styles.searchBar}>
          <MaterialCommunityIcons name="barcode-scan" size={20} color={DF_COLORS.accent} />
          <TextInput
            ref={searchInputRef}
            value={search}
            onChangeText={(txt) => {
              const cleaned = txt.replace(/[\r\n]+/g, '');
              setSearch(cleaned);
              if (notFoundBarcode && cleaned.length > 0) setNotFoundBarcode(null);
              handleScannerChange(cleaned);
            }}
            onSubmitEditing={handleSearchSubmit}
            blurOnSubmit={false}
            returnKeyType="search"
            showSoftInputOnFocus={showSoftKeyboard}
            autoFocus={scannerConfig.continuousFocus}
            placeholder="Escanea codigo de barras o busca nombre, p00001..."
            placeholderTextColor={DF_COLORS.inkMuted}
            style={styles.searchInput}
          />
          {search ? (
            <Pressable
              onPress={() => {
                resetScannerBurst();
                setSearch('');
                refocusScanner();
              }}
              style={styles.searchClear}
            >
              <Text style={styles.searchClearText}>Limpiar</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => {
              const nextFocus = !scannerConfig.continuousFocus;
              onScannerConfigChange({ ...scannerConfig, continuousFocus: nextFocus });
              if (nextFocus) {
                setTimeout(() => searchInputRef.current?.focus(), 60);
              }
            }}
            style={[
              styles.scannerPillBtn,
              scannerConfig.continuousFocus && styles.scannerPillBtnActive,
            ]}
          >
            <MaterialCommunityIcons
              name="barcode-scan"
              size={14}
              color={scannerConfig.continuousFocus ? DF_COLORS.white : DF_COLORS.ink}
            />
            <Text
              style={[
                styles.scannerPillText,
                scannerConfig.continuousFocus && styles.scannerPillTextActive,
              ]}
            >
              {scannerConfig.continuousFocus
                ? scannerConfig.triggerMode === 'auto'
                  ? 'Auto listo'
                  : 'Escaner listo'
                : 'Manual'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              const nextKb = !showSoftKeyboard;
              setShowSoftKeyboard(nextKb);
              setTimeout(() => searchInputRef.current?.focus(), 60);
            }}
            style={[styles.scannerPillBtn, showSoftKeyboard && styles.scannerPillBtnSoft]}
          >
            <MaterialCommunityIcons
              name={showSoftKeyboard ? 'keyboard-outline' : 'keyboard-off-outline'}
              size={14}
              color={DF_COLORS.ink}
            />
            <Text style={styles.scannerPillText}>{showSoftKeyboard ? 'Teclado' : 'Sin tec.'}</Text>
          </Pressable>
        </View>

        {notFoundBarcode ? (
          <View style={styles.notFoundBanner}>
            <MaterialCommunityIcons name="alert-circle-outline" size={16} color={DF_COLORS.accent} />
            <Text style={styles.notFoundText}>
              Codigo no encontrado: <Text style={{ fontFamily: DF_FONTS.extraBold }}>{notFoundBarcode}</Text>
            </Text>
            {canCreateFromScan ? (
              <Pressable
                onPress={() => setCreateBarcodeDraft(notFoundBarcode)}
                style={styles.notFoundCreateBtn}
              >
                <MaterialCommunityIcons name="plus" size={14} color={DF_COLORS.white} />
                <Text style={styles.notFoundCreateText}>Crear producto</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setNotFoundBarcode(null)}>
              <MaterialCommunityIcons name="close" size={16} color={DF_COLORS.inkMuted} />
            </Pressable>
          </View>
        ) : null}

        {scanNotice ? (
          <View style={styles.scanOkBanner}>
            <MaterialCommunityIcons name="check-circle-outline" size={15} color={DF_COLORS.sage} />
            <Text style={styles.scanOkText} numberOfLines={1}>
              {scanNotice}
            </Text>
            <Pressable onPress={() => setScanNotice(null)}>
              <MaterialCommunityIcons name="close" size={15} color={DF_COLORS.inkMuted} />
            </Pressable>
          </View>
        ) : null}

        {offlineNotice ? (
          <View style={styles.offlineBanner}>
            <MaterialCommunityIcons name="clock-outline" size={16} color={DF_COLORS.ochreText} />
            <Text style={styles.offlineBannerText}>{offlineNotice}</Text>
            <Pressable onPress={() => setOfflineNotice(null)}>
              <MaterialCommunityIcons name="close" size={16} color={DF_COLORS.inkMuted} />
            </Pressable>
          </View>
        ) : null}

        {filteredPromotions.length > 0 ? (
          <View style={{ gap: 6, marginBottom: 8 }}>
            {filteredPromotions.map((promo) => (
              <View key={promo.id} style={styles.comboCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.comboTag}>{promo.codigo} · COMBO</Text>
                  <Text style={styles.comboName} numberOfLines={1}>
                    {promo.nombre}
                  </Text>
                  <Text style={styles.comboSub} numberOfLines={1}>
                    {promo.items
                      .map((i) => `${formatQty(i.cantidadRequerida, false)}x ${i.nombre}`)
                      .join(' + ')}
                  </Text>
                </View>
                <Text style={styles.comboPrice}>{formatPen(promo.precioPromo)}</Text>
                <Pressable onPress={() => addPromotion(promo)} style={styles.comboAddBtn}>
                  <MaterialCommunityIcons name="plus" size={15} color={DF_COLORS.white} />
                  <Text style={styles.comboAddText}>Agregar</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {selectedCategory !== 'COMBOS' ? (
          <FlatList
            key={`grid-${gridCols}`}
            data={filteredProducts}
            numColumns={gridCols}
            keyExtractor={(item) => String(item.id)}
            columnWrapperStyle={{ gap: 8 }}
            contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  No se encontraron productos con ese filtro o busqueda.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isLow = item.stockActual <= item.stockMinimo;
              const photoCount = item.images?.length ?? 0;
              const imgUri = resolveMediaUrl(session.serverUrl, item.imagenPrincipalUrl);

              return (
                <View style={styles.productCard}>
                  <View style={styles.prodTop}>
                    <Text style={styles.prodCode} numberOfLines={1}>
                      {item.codigoInterno} · {item.categoriaNombre}
                    </Text>
                    <View style={styles.prodTopRight}>
                      <View
                        style={[
                          styles.stockPill,
                          { backgroundColor: isLow ? DF_COLORS.dangerTint : '#E2EFE7' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.stockText,
                            { color: isLow ? DF_COLORS.danger : '#2F684C' },
                          ]}
                        >
                          Stock: {formatQty(item.stockActual, item.permiteDecimal)}{' '}
                          {item.unidadStockSimbolo}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => setInfoProduct(item)}
                        style={styles.infoBtn}
                        accessibilityLabel={`Informacion de ${item.nombre}`}
                      >
                        <MaterialCommunityIcons
                          name="information-outline"
                          size={14}
                          color={DF_COLORS.inkMuted}
                        />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.prodMid}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.prodName} numberOfLines={2}>
                        {item.nombre}
                      </Text>
                      <Text style={styles.prodDetail} numberOfLines={2}>
                        {item.detalleComercial}
                      </Text>
                      {item.stockPendienteAprobacion > 0 ? (
                        <View style={styles.pendingPill}>
                          <MaterialCommunityIcons
                            name="alert-outline"
                            size={11}
                            color={DF_COLORS.ochreText}
                          />
                          <Text style={styles.pendingPillText}>
                            En recepcion: +{formatQty(item.stockPendienteAprobacion, item.permiteDecimal)}{' '}
                            {item.unidadStockSimbolo}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <Pressable onPress={() => setInfoProduct(item)} style={styles.thumbBox}>
                      {imgUri ? (
                        <Image source={{ uri: imgUri }} style={styles.thumbImg} />
                      ) : (
                        <View style={styles.thumbSkeleton}>
                          <MaterialCommunityIcons
                            name="image-outline"
                            size={20}
                            color="#A4998A"
                          />
                          <View style={styles.thumbSkelLine} />
                        </View>
                      )}
                      {photoCount > 1 ? (
                        <View style={styles.photoCountBadge}>
                          <Text style={styles.photoCountText}>{photoCount}</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  </View>

                  <View style={styles.prodFooter}>
                    <Text style={styles.prodPrice}>
                      {formatPen(item.precioVenta)}
                      <Text style={styles.prodUnit}>/{item.unidadStockSimbolo}</Text>
                    </Text>

                    {item.permiteDecimal ? (
                      <Pressable onPress={() => setBulkProduct(item)} style={styles.weighBtn}>
                        <MaterialCommunityIcons name="scale" size={14} color={DF_COLORS.white} />
                        <Text style={styles.weighText}>Pesar / S/</Text>
                      </Pressable>
                    ) : (
                      <View style={styles.quickAddRow}>
                        <Pressable
                          onPress={() => addProduct(item, 1)}
                          style={styles.addOneBtn}
                        >
                          <Text style={styles.addOneText}>+1</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => addProduct(item, 6)}
                          style={styles.addMoreBtn}
                        >
                          <Text style={styles.addMoreText}>+6</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => addProduct(item, 12)}
                          style={styles.addMoreBtn}
                        >
                          <Text style={styles.addMoreText}>+12</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                </View>
              );
            }}
          />
        ) : null}
      </View>

      {/* Columna 3: Ticket lateral fijo identico a web */}
      <View style={styles.ticketCol}>
        <View style={styles.ticketHeader}>
          <View style={styles.ticketTitleRow}>
            <MaterialCommunityIcons name="cart-outline" size={20} color={DF_COLORS.accent} />
            <Text style={styles.ticketTitle}>Ticket {session.user.terminalPrefijo}</Text>
          </View>
          <Pressable
            disabled={cart.length === 0}
            onPress={clearCart}
            style={[styles.clearBtn, cart.length === 0 && { opacity: 0.4 }]}
          >
            <MaterialCommunityIcons name="trash-can-outline" size={14} color={DF_COLORS.inkMuted} />
            <Text style={styles.clearText}>Limpiar</Text>
          </Pressable>
        </View>

        <ScrollView style={styles.ticketList} contentContainerStyle={{ gap: 6 }}>
          {cart.length === 0 ? (
            <View style={styles.emptyCart}>
              <Text style={styles.emptyCartText}>
                Aun no hay productos en el ticket.{'\n'}Presiona +1 o Pesar / S/ en cualquier tarjeta.
              </Text>
            </View>
          ) : (
            cart.map((line) => {
              const sub = new Decimal(line.cantidad)
                .times(line.precioUnitario)
                .toDecimalPlaces(2)
                .toNumber();
              return (
                <View key={line.key} style={styles.cartCard}>
                  <View style={styles.cartCardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cartName} numberOfLines={1}>
                        {line.nombre}
                      </Text>
                      <Text style={styles.cartDetail} numberOfLines={1}>
                        {line.detalle} · {formatPen(line.precioUnitario)}/{line.unidadSimbolo}
                      </Text>
                    </View>
                    <Pressable onPress={() => removeCartItem(line.key)} style={styles.trashBtn}>
                      <MaterialCommunityIcons
                        name="trash-can-outline"
                        size={16}
                        color={DF_COLORS.danger}
                      />
                    </Pressable>
                  </View>

                  <View style={styles.cartCardBottom}>
                    <View style={styles.qtyControls}>
                      <Pressable
                        onPress={() => updateCartQty(line.key, -1)}
                        style={styles.qtyBtn}
                      >
                        <MaterialCommunityIcons name="minus" size={14} color={DF_COLORS.ink} />
                      </Pressable>
                      <Text style={styles.qtyVal}>
                        {formatQty(line.cantidad, line.permiteDecimal)} {line.unidadSimbolo}
                      </Text>
                      <Pressable
                        onPress={() => updateCartQty(line.key, 1)}
                        style={styles.qtyBtn}
                      >
                        <MaterialCommunityIcons name="plus" size={14} color={DF_COLORS.ink} />
                      </Pressable>
                    </View>
                    <Text style={styles.cartSub}>{formatPen(sub)}</Text>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>

        <View style={styles.checkoutBox}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>TOTAL A COBRAR</Text>
            <Text style={styles.totalVal}>{formatPen(totalAmount)}</Text>
          </View>

          <View style={styles.inputIconWrap}>
            <MaterialCommunityIcons name="account-outline" size={16} color={DF_COLORS.inkMuted} />
            <TextInput
              value={clienteNombre}
              onChangeText={setClienteNombre}
              placeholder="Nombre del cliente (opcional)"
              placeholderTextColor={DF_COLORS.inkMuted}
              style={styles.inlineInput}
            />
          </View>

          <View style={styles.payGrid}>
            {PAYMENT_METHODS.map((m) => {
              const active = metodoPago === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => setMetodoPago(m)}
                  style={[styles.payBtn, active && styles.payBtnActive]}
                >
                  <MaterialCommunityIcons
                    name={getPaymentIconName(m)}
                    size={14}
                    color={active ? DF_COLORS.white : DF_COLORS.ink}
                  />
                  <Text style={[styles.payText, active && styles.payTextActive]}>
                    {PAYMENT_LABELS[m]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {isCash ? (
            <>
              <TextInput
                value={cashReceived}
                onChangeText={setCashReceived}
                keyboardType="decimal-pad"
                placeholder="Efectivo recibido en S/"
                placeholderTextColor={DF_COLORS.inkMuted}
                style={styles.smallInput}
              />
              <View style={styles.billsRow}>
                <Pressable
                  onPress={() => setCashReceived(totalAmount > 0 ? totalAmount.toFixed(2) : '')}
                  style={styles.billBtn}
                >
                  <Text style={styles.billText}>Exacto</Text>
                </Pressable>
                {[10, 20, 50, 100].map((b) => (
                  <Pressable
                    key={b}
                    onPress={() => setCashReceived(String(b))}
                    style={styles.billBtn}
                  >
                    <Text style={styles.billText}>S/{b}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.changeBox}>
                <Text style={styles.changeLabel}>Vuelto para entregar:</Text>
                <Text style={styles.changeVal}>{formatPen(changeAmount)}</Text>
              </View>
            </>
          ) : (
            <View style={styles.changeBox}>
              <Text style={styles.changeLabel}>
                Cobro verificado ({PAYMENT_LABELS[metodoPago]}):
              </Text>
              <Text style={styles.changeVal}>{formatPen(totalAmount)}</Text>
            </View>
          )}

          {checkoutError ? (
            <View style={styles.errBox}>
              <Text style={styles.errText}>{checkoutError}</Text>
            </View>
          ) : null}

          {pendingShortages && pendingShortages.length > 0 ? (
            <View style={styles.shortageBox}>
              <Text style={styles.shortageTitle}>Stock insuficiente en sistema:</Text>
              {pendingShortages.map((s) => (
                <Text key={s.productId} style={styles.shortageLine}>
                  • {s.nombre}: stock {s.stockActual} {s.unidadSimbolo} (pide {s.solicitado})
                </Text>
              ))}
              <Pressable
                disabled={busyCheckout}
                onPress={() => void handleCheckout(true)}
                style={styles.confirmAlertBtn}
              >
                <Text style={styles.confirmAlertText}>Confirmar Venta Bajo Alerta</Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable
            disabled={busyCheckout || cart.length === 0 || (isCash && !validCash)}
            onPress={() => void handleCheckout(false)}
            style={[
              styles.cobrarBtn,
              (busyCheckout || cart.length === 0 || (isCash && !validCash)) && { opacity: 0.45 },
            ]}
          >
            <MaterialCommunityIcons name="cash-register" size={18} color={DF_COLORS.white} />
            <Text style={styles.cobrarText}>
              {busyCheckout
                ? 'Registrando venta...'
                : netOk && dbOk
                  ? 'Cobrar al Contado y Emitir Boleta'
                  : 'Guardar Venta en Cola Offline'}
            </Text>
          </Pressable>
        </View>
      </View>

      <BulkModal
        visible={Boolean(bulkProduct)}
        product={bulkProduct}
        onClose={() => {
          setBulkProduct(null);
          refocusScanner();
        }}
        onConfirm={(prod, qty) => {
          addProduct(prod, qty);
          setBulkProduct(null);
          refocusScanner();
        }}
      />

      <ProductInfoModal
        session={session}
        product={infoProduct}
        visible={Boolean(infoProduct)}
        onClose={() => {
          setInfoProduct(null);
          refocusScanner();
        }}
        onProductUpdated={(updated) => {
          setInfoProduct(updated);
          onProductUpdated(updated);
        }}
      />

      <ReceiptModal
        sale={completedSale}
        storeConfig={storeConfig}
        visible={Boolean(completedSale)}
        onClose={() => {
          setCompletedSale(null);
          refocusScanner();
        }}
      />

      {canCreateFromScan ? (
        <ProductFormModal
          session={session}
          visible={Boolean(createBarcodeDraft)}
          product={null}
          categories={categories}
          units={units}
          canEditCost={session.user.role === 'admin'}
          initialBarcode={createBarcodeDraft}
          scannerConfig={scannerConfig}
          onClose={() => {
            setCreateBarcodeDraft(null);
            refocusScanner();
          }}
          onSaved={() => {
            setNotFoundBarcode(null);
            setCreateBarcodeDraft(null);
            onCatalogMutated();
            refocusScanner();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  posBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 10,
  },
  catRail: {
    width: 176,
    flexGrow: 0,
  },
  catBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
  },
  catBtnActive: {
    backgroundColor: DF_COLORS.accent,
    borderColor: DF_COLORS.accent,
  },
  catText: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  catTextActive: {
    color: DF_COLORS.white,
  },
  catalogCol: {
    flex: 1,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 2,
    borderColor: DF_COLORS.border,
    borderRadius: 16,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  searchClear: {
    backgroundColor: DF_COLORS.surfaceAlt,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  searchClearText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.ochreTint,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
  },
  offlineBannerText: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ochreText,
  },
  comboCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: DF_COLORS.accentTint,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#F4B9A7',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  comboTag: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
    color: '#C4563B',
  },
  comboName: {
    fontSize: 14,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  comboSub: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: '#7A6B63',
  },
  comboPrice: {
    fontSize: 18,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  comboAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  comboAddText: {
    color: DF_COLORS.white,
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
  },
  emptyBox: {
    backgroundColor: DF_COLORS.paper,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 28,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  productCard: {
    flex: 1,
    backgroundColor: DF_COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 11,
    justifyContent: 'space-between',
    gap: 8,
  },
  prodTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  prodCode: {
    flex: 1,
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkSoft,
    textTransform: 'uppercase',
  },
  prodTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  stockPill: {
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  stockText: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
  },
  infoBtn: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prodMid: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
  },
  prodName: {
    fontSize: 14,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
    lineHeight: 18,
  },
  prodDetail: {
    marginTop: 2,
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  pendingPill: {
    marginTop: 5,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: DF_COLORS.ochreTint,
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pendingPillText: {
    fontSize: 10,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ochreText,
  },
  thumbBox: {
    width: 58,
    height: 58,
    borderRadius: 12,
    backgroundColor: DF_COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  thumbSkeleton: {
    alignItems: 'center',
    gap: 4,
  },
  thumbSkelLine: {
    width: 28,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#DFD6C7',
  },
  photoCountBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  photoCountText: {
    color: DF_COLORS.white,
    fontSize: 9,
    fontFamily: DF_FONTS.extraBold,
  },
  prodFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#E9DFD0',
    paddingTop: 8,
    gap: 6,
  },
  prodPrice: {
    fontSize: 16,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  prodUnit: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkSoft,
  },
  weighBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  weighText: {
    color: DF_COLORS.white,
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
  },
  quickAddRow: {
    flexDirection: 'row',
    gap: 4,
  },
  addOneBtn: {
    backgroundColor: DF_COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  addOneText: {
    color: DF_COLORS.white,
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
  },
  addMoreBtn: {
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  addMoreText: {
    color: DF_COLORS.ink,
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
  },
  ticketCol: {
    width: 346,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 12,
  },
  ticketHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.borderSoft,
    paddingBottom: 8,
  },
  ticketTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  ticketTitle: {
    fontSize: 17,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  clearText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  ticketList: {
    flex: 1,
    marginVertical: 8,
  },
  emptyCart: {
    backgroundColor: DF_COLORS.surfaceSoft,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
  },
  emptyCartText: {
    fontSize: 12,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkSoft,
    textAlign: 'center',
    lineHeight: 18,
  },
  cartCard: {
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 14,
    padding: 9,
    gap: 6,
  },
  cartCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  cartName: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  cartDetail: {
    fontSize: 10,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkSoft,
  },
  trashBtn: {
    padding: 4,
    borderRadius: 6,
  },
  cartCardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtyBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyVal: {
    minWidth: 54,
    textAlign: 'center',
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  cartSub: {
    fontSize: 14,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  checkoutBox: {
    borderTopWidth: 1,
    borderTopColor: DF_COLORS.borderSoft,
    paddingTop: 8,
    gap: 7,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  totalLabel: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
  },
  totalVal: {
    fontSize: 25,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  inputIconWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 11,
    paddingHorizontal: 10,
    height: 36,
  },
  inlineInput: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  payGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  payBtn: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 10,
    paddingVertical: 7,
  },
  payBtnActive: {
    backgroundColor: DF_COLORS.accent,
    borderColor: DF_COLORS.accent,
  },
  payText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  payTextActive: {
    color: DF_COLORS.white,
  },
  smallInput: {
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 7,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  billsRow: {
    flexDirection: 'row',
    gap: 4,
  },
  billBtn: {
    flex: 1,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 8,
    paddingVertical: 6,
    alignItems: 'center',
  },
  billText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  changeBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: DF_COLORS.sageTint,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  changeLabel: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.sageText,
  },
  changeVal: {
    fontSize: 15,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.sageText,
  },
  errBox: {
    backgroundColor: DF_COLORS.dangerTint,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  errText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.danger,
  },
  shortageBox: {
    backgroundColor: DF_COLORS.ochreTint,
    borderWidth: 1,
    borderColor: DF_COLORS.ochreBorder,
    borderRadius: 12,
    padding: 9,
    gap: 4,
  },
  shortageTitle: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ochreText,
  },
  shortageLine: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.ink,
  },
  confirmAlertBtn: {
    marginTop: 4,
    backgroundColor: DF_COLORS.ochre,
    borderRadius: 9,
    paddingVertical: 8,
    alignItems: 'center',
  },
  confirmAlertText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  cobrarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 14,
    paddingVertical: 12,
  },
  cobrarText: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  scannerPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: DF_COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  scannerPillBtnActive: {
    backgroundColor: DF_COLORS.accent,
    borderColor: DF_COLORS.accent,
  },
  scannerPillBtnSoft: {
    backgroundColor: DF_COLORS.accentTint,
    borderColor: DF_COLORS.accent,
  },
  scannerPillText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  scannerPillTextActive: {
    color: DF_COLORS.white,
  },
  notFoundBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.accentTint,
    borderWidth: 1,
    borderColor: DF_COLORS.accentBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 6,
  },
  notFoundText: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  notFoundCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  notFoundCreateText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  scanOkBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.sageTint,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 6,
  },
  scanOkText: {
    flex: 1,
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.sageText,
  },
});
