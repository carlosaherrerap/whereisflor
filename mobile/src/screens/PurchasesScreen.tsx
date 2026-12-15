import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Decimal from 'decimal.js';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import {
  canApprovePurchases,
  type AuthSession,
  type ProductItem,
  type PromotionItem,
  type PurchaseRecord,
  type ScannerConfig,
  type SupplierItem,
} from '../types';
import {
  createPurchaseApi,
  fetchPurchases,
  fetchSuppliers,
  MobileApiError,
  reviewPurchaseApi,
} from '../lib/api';
import { formatPen, formatQty } from '../lib/uuid';
import { findProductByScan, normalizeBarcodeInput } from '../lib/barcode';
import { useBarcodeAutoScan } from '../hooks/useBarcodeAutoScan';

interface PurchasesScreenProps {
  session: AuthSession;
  products: ProductItem[];
  promotions: PromotionItem[];
  scannerConfig: ScannerConfig;
  onInventoryMutated: () => void;
  onSessionExpired: () => void;
}

interface DraftLine {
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

export function PurchasesScreen({
  session,
  products,
  promotions,
  scannerConfig,
  onInventoryMutated,
  onSessionExpired,
}: PurchasesScreenProps) {
  const isAdmin = canApprovePurchases(session.user.role);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDIENTE' | 'APROBADA' | 'RECHAZADA'>(
    'ALL',
  );
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [pendingCount, setPendingCount] = useState(0);

  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [proveedorNombre, setProveedorNombre] = useState('');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [observacion, setObservacion] = useState('');

  const [itemKind, setItemKind] = useState<'product' | 'promotion'>('product');
  const [itemSearch, setItemSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [selectedPromoId, setSelectedPromoId] = useState<number | null>(null);
  const [lineQty, setLineQty] = useState('1');
  const [lineCost, setLineCost] = useState('');

  const [draftItems, setDraftItems] = useState<DraftLine[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [supList, purRes] = await Promise.all([
        fetchSuppliers(session),
        fetchPurchases(session, statusFilter),
      ]);
      setSuppliers(supList);
      setPurchases(purRes.purchases);
      setPendingCount(purRes.pendingCount);
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
      }
    }
  }, [session, statusFilter, onSessionExpired]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const draftTotal = useMemo(() => {
    return draftItems
      .reduce(
        (acc, item) => acc.plus(new Decimal(item.cantidad).times(item.costoUnitario)),
        new Decimal(0),
      )
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber();
  }, [draftItems]);

  const filteredProducts = useMemo(() => {
    const term = itemSearch.trim().toLowerCase();
    const list = !term
      ? products
      : products.filter(
          (p) =>
            p.nombre.toLowerCase().includes(term) ||
            p.codigoInterno.toLowerCase().includes(term) ||
            (p.codigoBarras?.toLowerCase().includes(term) ?? false) ||
            p.detalleComercial.toLowerCase().includes(term),
        );
    return list.slice(0, 8);
  }, [products, itemSearch]);

  const handleSelectProduct = useCallback((p: ProductItem) => {
    setSelectedProductId(p.id);
    setLineCost(String(p.costoReferencia ?? p.precioVenta));
  }, []);

  const { handleTextChange: handlePurchaseScanChange, resetBurst: resetPurchaseScanBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig.triggerMode,
      onAutoScan: (code) => {
        const match = findProductByScan(products, code, { includeInactive: true });
        if (match) {
          handleSelectProduct(match);
        }
      },
    });

  const handleSelectPromo = (promo: PromotionItem) => {
    setSelectedPromoId(promo.id);
    setLineCost(String(promo.precioPromo));
  };

  const handleAddLine = () => {
    setFormError(null);
    const qty = Number(lineQty.replace(',', '.'));
    const cost = Number(lineCost.replace(',', '.'));
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Ingresa una cantidad mayor a 0.');
      return;
    }
    if (!Number.isFinite(cost) || cost < 0) {
      setFormError('Ingresa un costo unitario valido (0 o mayor).');
      return;
    }

    if (itemKind === 'product') {
      const prod = products.find((p) => p.id === selectedProductId);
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
          costoUnitario: new Decimal(cost).toDecimalPlaces(2).toNumber(),
        },
      ]);
      setLineQty('1');
    } else {
      const promo = promotions.find((p) => p.id === selectedPromoId);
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
          costoUnitario: new Decimal(cost).toDecimalPlaces(2).toNumber(),
        },
      ]);
      setLineQty('1');
    }
  };

  const handleSubmitPurchase = async () => {
    setFormError(null);
    setSuccessMsg(null);
    if (proveedorNombre.trim().length < 2) {
      setFormError('Indica el proveedor de esta compra.');
      return;
    }
    if (draftItems.length === 0) {
      setFormError('Agrega al menos un producto o combo a la lista.');
      return;
    }

    setBusy(true);
    try {
      const purchase = await createPurchaseApi(session, {
        supplierId,
        proveedorNombre: proveedorNombre.trim(),
        numeroDocumento: numeroDocumento.trim() || null,
        observacion: observacion.trim() || null,
        items: draftItems.map((i) =>
          i.kind === 'product'
            ? { productId: i.productId, cantidad: i.cantidad, costoUnitario: i.costoUnitario }
            : { promotionId: i.promotionId, cantidad: i.cantidad, costoUnitario: i.costoUnitario },
        ),
      });

      setDraftItems([]);
      setNumeroDocumento('');
      setObservacion('');
      setSuccessMsg(
        purchase.estado === 'APROBADA'
          ? `Compra ${purchase.numeroCompra} aprobada y stock sumado al inventario.`
          : `Compra ${purchase.numeroCompra} enviada a aprobacion de la Administradora.`,
      );
      await loadData();
      onInventoryMutated();
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setFormError(
        err instanceof MobileApiError ? err.message : 'No se pudo registrar la compra.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (id: number, accion: 'APROBAR' | 'RECHAZAR') => {
    setBusy(true);
    try {
      await reviewPurchaseApi(session, id, accion);
      await loadData();
      onInventoryMutated();
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Columna izquierda: Registro de compra */}
      <ScrollView style={styles.leftCard} contentContainerStyle={{ gap: 10, paddingBottom: 20 }}>
        <View style={styles.titleRow}>
          <View style={styles.iconBox}>
            <MaterialCommunityIcons name="truck-delivery-outline" size={20} color={DF_COLORS.white} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Registrar Compra</Text>
            <Text style={styles.subtitle}>Abastecimiento de mercaderia a proveedores</Text>
          </View>
        </View>

        <View
          style={[
            styles.infoBanner,
            { backgroundColor: isAdmin ? DF_COLORS.sageTint : DF_COLORS.ochreTint },
          ]}
        >
          <Text style={styles.infoBannerText}>
            {isAdmin
              ? 'Como Administradora, la compra se aprueba al instante y suma stock directamente a los productos y combos.'
              : 'Tu registro se enviara como Pendiente de aprobacion (visible en caja como "En recepcion") hasta que la Administradora lo valide.'}
          </Text>
        </View>

        {formError ? (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{formError}</Text>
          </View>
        ) : null}

        {successMsg ? (
          <View style={styles.okBox}>
            <Text style={styles.okText}>{successMsg}</Text>
          </View>
        ) : null}

        {/* Proveedores rapidos */}
        <View>
          <Text style={styles.label}>PROVEEDOR REGISTRADO</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {suppliers.map((s) => {
              const active = supplierId === s.id;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    setSupplierId(s.id);
                    setProveedorNombre(s.nombre);
                  }}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.nombre}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>NOMBRE DEL PROVEEDOR *</Text>
            <TextInput
              value={proveedorNombre}
              onChangeText={(val) => {
                setProveedorNombre(val);
                setSupplierId(null);
              }}
              placeholder="Ej. Mayorista Central"
              placeholderTextColor={DF_COLORS.inkMuted}
              style={styles.input}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>NRO. FACTURA / GUIA</Text>
            <TextInput
              value={numeroDocumento}
              onChangeText={setNumeroDocumento}
              placeholder="F001-00234"
              placeholderTextColor={DF_COLORS.inkMuted}
              style={styles.input}
            />
          </View>
        </View>

        <View>
          <Text style={styles.label}>OBSERVACION (OPCIONAL)</Text>
          <TextInput
            value={observacion}
            onChangeText={setObservacion}
            placeholder="Ej. Pedido semanal de lacteos"
            placeholderTextColor={DF_COLORS.inkMuted}
            style={styles.input}
          />
        </View>

        {/* Bloque agregar mercaderia */}
        <View style={styles.addBlock}>
          <View style={styles.addHeader}>
            <Text style={styles.label}>AGREGAR MERCADERIA</Text>
            <View style={styles.kindSwitch}>
              <Pressable
                onPress={() => setItemKind('product')}
                style={[styles.kindBtn, itemKind === 'product' && styles.kindBtnActive]}
              >
                <Text style={[styles.kindText, itemKind === 'product' && styles.kindTextActive]}>
                  Producto
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setItemKind('promotion')}
                style={[styles.kindBtn, itemKind === 'promotion' && styles.kindBtnActive]}
              >
                <Text style={[styles.kindText, itemKind === 'promotion' && styles.kindTextActive]}>
                  Combo
                </Text>
              </Pressable>
            </View>
          </View>

          {itemKind === 'product' ? (
            <>
              <View style={styles.miniSearch}>
                <MaterialCommunityIcons name="barcode-scan" size={16} color={DF_COLORS.accent} />
                <TextInput
                  value={itemSearch}
                  onChangeText={(txt) => {
                    const clean = normalizeBarcodeInput(txt);
                    setItemSearch(clean);
                    handlePurchaseScanChange(clean);
                  }}
                  onSubmitEditing={() => {
                    resetPurchaseScanBurst();
                    const clean = normalizeBarcodeInput(itemSearch);
                    const match = findProductByScan(products, clean, { includeInactive: true });
                    if (match) {
                      handleSelectProduct(match);
                      setItemSearch(clean);
                    }
                  }}
                  blurOnSubmit={false}
                  returnKeyType="search"
                  placeholder="Escanea codigo de barras o busca producto..."
                  placeholderTextColor={DF_COLORS.inkMuted}
                  style={styles.miniSearchInput}
                />
                {itemSearch ? (
                  <Pressable
                    onPress={() => {
                      resetPurchaseScanBurst();
                      setItemSearch('');
                    }}
                  >
                    <MaterialCommunityIcons name="close" size={15} color={DF_COLORS.inkMuted} />
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.pickerList}>
                {filteredProducts.map((p) => {
                  const selected = selectedProductId === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => handleSelectProduct(p)}
                      style={[styles.pickerItem, selected && styles.pickerItemActive]}
                    >
                      <Text
                        style={[styles.pickerItemText, selected && { color: DF_COLORS.white }]}
                        numberOfLines={1}
                      >
                        {p.codigoInterno} · {p.nombre} ({p.stockActual} {p.unidadStockSimbolo})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : (
            <View style={styles.pickerList}>
              {promotions.map((promo) => {
                const selected = selectedPromoId === promo.id;
                return (
                  <Pressable
                    key={promo.id}
                    onPress={() => handleSelectPromo(promo)}
                    style={[styles.pickerItem, selected && styles.pickerItemActive]}
                  >
                    <Text
                      style={[styles.pickerItemText, selected && { color: DF_COLORS.white }]}
                      numberOfLines={1}
                    >
                      {promo.codigo} · {promo.nombre}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={styles.addInputsRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.smallLabel}>CANTIDAD</Text>
              <TextInput
                value={lineQty}
                onChangeText={setLineQty}
                keyboardType="decimal-pad"
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1.2 }}>
              <Text style={styles.smallLabel}>COSTO UNIT. (S/)</Text>
              <TextInput
                value={lineCost}
                onChangeText={setLineCost}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={DF_COLORS.inkMuted}
                style={styles.input}
              />
            </View>
            <Pressable onPress={handleAddLine} style={styles.sumarBtn}>
              <MaterialCommunityIcons name="plus" size={16} color={DF_COLORS.white} />
              <Text style={styles.sumarText}>Sumar</Text>
            </Pressable>
          </View>
        </View>

        {/* Lineas agregadas */}
        {draftItems.map((line) => (
          <View key={line.key} style={styles.draftRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.draftName} numberOfLines={1}>
                {line.nombre}
              </Text>
              <Text style={styles.draftSub}>
                {formatQty(line.cantidad, line.permiteDecimal)} {line.unidadSimbolo} x{' '}
                {formatPen(line.costoUnitario)}
              </Text>
            </View>
            <Text style={styles.draftAmount}>
              {formatPen(new Decimal(line.cantidad).times(line.costoUnitario).toNumber())}
            </Text>
            <Pressable
              onPress={() => setDraftItems((prev) => prev.filter((l) => l.key !== line.key))}
              style={{ padding: 4 }}
            >
              <MaterialCommunityIcons name="trash-can-outline" size={16} color={DF_COLORS.danger} />
            </Pressable>
          </View>
        ))}

        <View style={styles.totalBanner}>
          <Text style={styles.totalBannerLabel}>TOTAL COMPRA</Text>
          <Text style={styles.totalBannerVal}>{formatPen(draftTotal)}</Text>
        </View>

        <Pressable
          disabled={busy || draftItems.length === 0}
          onPress={() => void handleSubmitPurchase()}
          style={[
            styles.submitBtn,
            (busy || draftItems.length === 0) && { opacity: 0.45 },
          ]}
        >
          <MaterialCommunityIcons name="package-variant-closed" size={18} color={DF_COLORS.white} />
          <Text style={styles.submitText}>
            {busy
              ? 'Guardando compra...'
              : isAdmin
                ? 'Registrar Compra y Sumar Stock'
                : 'Enviar Compra a Aprobacion'}
          </Text>
        </Pressable>
      </ScrollView>

      {/* Columna derecha: Historial y cola de aprobacion */}
      <View style={styles.rightCard}>
        <View style={styles.historyHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Historial de Compras</Text>
            <Text style={styles.subtitle}>
              {isAdmin
                ? 'Aprueba ingresos enviados por vendedores o revisa compras pasadas.'
                : 'Seguimiento de tus ingresos de mercaderia registrados.'}
            </Text>
          </View>
          <View style={styles.filterTabs}>
            {(
              [
                { id: 'ALL', label: 'Todas' },
                { id: 'PENDIENTE', label: `Pendientes (${pendingCount})` },
                { id: 'APROBADA', label: 'Aprobadas' },
                { id: 'RECHAZADA', label: 'Rechazadas' },
              ] as const
            ).map((tab) => (
              <Pressable
                key={tab.id}
                onPress={() => setStatusFilter(tab.id)}
                style={[styles.filterTab, statusFilter === tab.id && styles.filterTabActive]}
              >
                <Text
                  style={[
                    styles.filterTabText,
                    statusFilter === tab.id && styles.filterTabTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <ScrollView contentContainerStyle={{ gap: 10, paddingTop: 12, paddingBottom: 20 }}>
          {purchases.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No hay compras registradas en esta vista.</Text>
            </View>
          ) : (
            purchases.map((p) => {
              const isPending = p.estado === 'PENDIENTE';
              const isApproved = p.estado === 'APROBADA';
              return (
                <View key={p.id} style={styles.purchaseCard}>
                  <View style={styles.purchaseTop}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.purchaseTitleRow}>
                        <Text style={styles.purchaseNum}>{p.numeroCompra}</Text>
                        <View
                          style={[
                            styles.statusPill,
                            {
                              backgroundColor: isApproved
                                ? DF_COLORS.sageTint
                                : isPending
                                  ? DF_COLORS.ochreTint
                                  : DF_COLORS.dangerTint,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusPillText,
                              {
                                color: isApproved
                                  ? DF_COLORS.sageText
                                  : isPending
                                    ? DF_COLORS.ochreText
                                    : DF_COLORS.danger,
                              },
                            ]}
                          >
                            {p.estado}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.providerText}>
                        Proveedor: {p.proveedorNombre}
                        {p.numeroDocumento ? ` · Doc: ${p.numeroDocumento}` : ''}
                      </Text>
                      <Text style={styles.metaText}>
                        Registrado por {p.registradoPor.nombreCompleto} ·{' '}
                        {new Date(p.createdAt).toLocaleString('es-PE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </Text>
                    </View>
                    <Text style={styles.purchaseTotal}>{formatPen(p.total)}</Text>
                  </View>

                  <View style={styles.purchaseItems}>
                    {p.items.map((item) => (
                      <View key={item.id} style={styles.purchaseItemRow}>
                        <Text style={styles.purchaseItemLeft} numberOfLines={1}>
                          {formatQty(item.cantidad, true)} {item.unidadSimbolo} —{' '}
                          {item.productoNombre} ({item.productoCodigo})
                          {item.promocionNombre ? ` [via ${item.promocionNombre}]` : ''}
                        </Text>
                        <Text style={styles.purchaseItemRight}>
                          {formatPen(item.costoUnitario)} c/u · {formatPen(item.subtotal)}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {p.observacion ? <Text style={styles.noteText}>Nota: {p.observacion}</Text> : null}

                  {isAdmin && isPending ? (
                    <View style={styles.reviewRow}>
                      <Pressable
                        disabled={busy}
                        onPress={() => void handleReview(p.id, 'APROBAR')}
                        style={styles.approveBtn}
                      >
                        <MaterialCommunityIcons
                          name="check-circle-outline"
                          size={16}
                          color={DF_COLORS.white}
                        />
                        <Text style={styles.approveText}>Aprobar y Sumar Stock</Text>
                      </Pressable>
                      <Pressable
                        disabled={busy}
                        onPress={() => void handleReview(p.id, 'RECHAZAR')}
                        style={styles.rejectBtn}
                      >
                        <MaterialCommunityIcons
                          name="close-circle-outline"
                          size={16}
                          color={DF_COLORS.danger}
                        />
                        <Text style={styles.rejectText}>Rechazar</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 12,
  },
  leftCard: {
    flex: 5,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 16,
  },
  rightCard: {
    flex: 7,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: DF_COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  subtitle: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  infoBanner: {
    borderRadius: 12,
    padding: 10,
  },
  infoBannerText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
    lineHeight: 16,
  },
  errBox: {
    backgroundColor: DF_COLORS.dangerTint,
    borderRadius: 10,
    padding: 10,
  },
  errText: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.danger,
  },
  okBox: {
    backgroundColor: DF_COLORS.sageTint,
    borderRadius: 10,
    padding: 10,
  },
  okText: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.sageText,
  },
  label: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
    marginBottom: 4,
  },
  smallLabel: {
    fontSize: 9,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
    marginBottom: 3,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
  },
  chipActive: {
    backgroundColor: DF_COLORS.accent,
    borderColor: DF_COLORS.accent,
  },
  chipText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  chipTextActive: {
    color: DF_COLORS.white,
  },
  row2: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  addBlock: {
    backgroundColor: DF_COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 10,
    gap: 8,
  },
  addHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kindSwitch: {
    flexDirection: 'row',
    backgroundColor: DF_COLORS.paper,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    padding: 2,
  },
  kindBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  kindBtnActive: {
    backgroundColor: DF_COLORS.accent,
  },
  kindText: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  kindTextActive: {
    color: DF_COLORS.white,
  },
  miniSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    paddingHorizontal: 10,
    height: 36,
  },
  miniSearchInput: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  pickerList: {
    gap: 4,
  },
  pickerItem: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.borderSoft,
  },
  pickerItemActive: {
    backgroundColor: DF_COLORS.accent,
    borderColor: DF_COLORS.accent,
  },
  pickerItemText: {
    fontSize: 12,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  addInputsRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-end',
  },
  sumarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 11,
    paddingHorizontal: 14,
    height: 38,
  },
  sumarText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  draftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.surfaceSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  draftName: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  draftSub: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  draftAmount: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  totalBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: DF_COLORS.header,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  totalBannerLabel: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
  },
  totalBannerVal: {
    fontSize: 22,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 14,
    paddingVertical: 13,
  },
  submitText: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  historyHeader: {
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.borderSoft,
    paddingBottom: 12,
    gap: 8,
  },
  filterTabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  filterTab: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: DF_COLORS.surface,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
  },
  filterTabActive: {
    backgroundColor: DF_COLORS.accent,
    borderColor: DF_COLORS.accent,
  },
  filterTabText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  filterTabTextActive: {
    color: DF_COLORS.white,
  },
  emptyBox: {
    backgroundColor: DF_COLORS.surfaceSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: DF_COLORS.borderStrong,
    padding: 28,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkSoft,
  },
  purchaseCard: {
    backgroundColor: DF_COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 13,
  },
  purchaseTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  purchaseTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  purchaseNum: {
    fontSize: 15,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  statusPill: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusPillText: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
  },
  providerText: {
    marginTop: 2,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  metaText: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  purchaseTotal: {
    fontSize: 18,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  purchaseItems: {
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: DF_COLORS.border,
    paddingTop: 8,
    gap: 4,
  },
  purchaseItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  purchaseItemLeft: {
    flex: 1,
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  purchaseItemRight: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  noteText: {
    marginTop: 6,
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  reviewRow: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: DF_COLORS.border,
    paddingTop: 10,
    flexDirection: 'row',
    gap: 8,
  },
  approveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.sage,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  approveText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  rejectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.dangerTint,
    borderWidth: 1,
    borderColor: DF_COLORS.dangerBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  rejectText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.danger,
  },
});
