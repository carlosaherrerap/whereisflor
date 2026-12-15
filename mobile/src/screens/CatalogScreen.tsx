import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import {
  canManageCatalog,
  canViewCostAndMargin,
  type AuthSession,
  type CategoryItem,
  type ProductItem,
  type ScannerConfig,
  type UnitItem,
} from '../types';
import {
  fetchProductsList,
  MobileApiError,
  resolveMediaUrl,
  toggleProductStatusApi,
} from '../lib/api';
import { formatPen, formatQty } from '../lib/uuid';
import { normalizeBarcodeInput } from '../lib/barcode';
import { useBarcodeAutoScan } from '../hooks/useBarcodeAutoScan';
import { ProductFormModal } from '../components/ProductFormModal';
import { ProductInfoModal } from '../components/ProductInfoModal';

interface CatalogScreenProps {
  session: AuthSession;
  categories: CategoryItem[];
  units: UnitItem[];
  fallbackProducts: ProductItem[];
  scannerConfig: ScannerConfig;
  onCatalogMutated: () => void;
  onSessionExpired: () => void;
}

export function CatalogScreen({
  session,
  categories,
  units,
  fallbackProducts,
  scannerConfig,
  onCatalogMutated,
  onSessionExpired,
}: CatalogScreenProps) {
  const canEdit = canManageCatalog(session.user.role);
  const canSeeCost = canViewCostAndMargin(session.user.role);
  const isAdmin = session.user.role === 'admin';

  const [products, setProducts] = useState<ProductItem[]>(fallbackProducts);
  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [loading, setLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [initialBarcode, setInitialBarcode] = useState<string | null>(null);
  const [infoProduct, setInfoProduct] = useState<ProductItem | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchProductsList(session, {
        q: search,
        onlyLowStock,
        includeInactive: canSeeCost,
      });
      setProducts(list);
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
      }
    } finally {
      setLoading(false);
    }
  }, [session, search, onlyLowStock, canSeeCost, onSessionExpired]);

  const { handleTextChange: handleCatalogScanChange, resetBurst: resetCatalogScanBurst } =
    useBarcodeAutoScan({
      mode: scannerConfig.triggerMode,
      onAutoScan: (code) => {
        setSearch(code);
      },
    });

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProducts();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadProducts]);

  const stats = useMemo(() => {
    const active = products.filter((p) => p.activo).length;
    const lowStock = products.filter((p) => p.activo && p.stockActual <= p.stockMinimo).length;
    const pendingReception = products.filter((p) => p.stockPendienteAprobacion > 0).length;
    return { active, lowStock, pendingReception };
  }, [products]);

  const handleToggleStatus = async (p: ProductItem) => {
    try {
      await toggleProductStatusApi(session, p.id, !p.activo);
      await loadProducts();
      onCatalogMutated();
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        onSessionExpired();
      }
    }
  };

  return (
    <View style={styles.root}>
      {/* Cabecera */}
      <View style={styles.headerCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>
            Catalogo <Text style={{ color: DF_COLORS.accent }}>Multimedida</Text>
          </Text>
          <Text style={styles.subtitle}>
            Empaquetados, granel por peso/monto, unidades sueltas y precios sincronizados entre cajas.
          </Text>
        </View>
        {canEdit ? (
          <Pressable
            onPress={() => {
              setEditingProduct(null);
              setInitialBarcode(null);
              setFormOpen(true);
            }}
            style={styles.newBtn}
          >
            <MaterialCommunityIcons name="plus" size={18} color={DF_COLORS.white} />
            <Text style={styles.newBtnText}>Nuevo Producto</Text>
          </Pressable>
        ) : null}
      </View>

      {/* 3 Tarjetas Planas */}
      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Productos Activos</Text>
          <Text style={styles.statVal}>{stats.active}</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: DF_COLORS.ochreTint }]}>
          <Text style={styles.statLabel}>Alertas de Stock Minimo</Text>
          <Text style={styles.statVal}>{stats.lowStock}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Con Recepcion Pendiente</Text>
          <Text style={styles.statVal}>{stats.pendingReception}</Text>
        </View>
      </View>

      {/* Buscador y filtro */}
      <View style={styles.filterBar}>
        <View style={styles.searchWrap}>
          <MaterialCommunityIcons name="barcode-scan" size={18} color={DF_COLORS.accent} />
          <TextInput
            value={search}
            onChangeText={(txt) => {
              const clean = normalizeBarcodeInput(txt);
              setSearch(clean);
              handleCatalogScanChange(clean);
            }}
            onSubmitEditing={() => {
              resetCatalogScanBurst();
              setSearch((prev) => normalizeBarcodeInput(prev));
              void loadProducts();
            }}
            blurOnSubmit={false}
            returnKeyType="search"
            placeholder="Escanea codigo de barras o filtra por nombre / codigo..."
            placeholderTextColor={DF_COLORS.inkMuted}
            style={styles.searchInput}
          />
          {search ? (
            <Pressable
              onPress={() => {
                resetCatalogScanBurst();
                setSearch('');
              }}
            >
              <MaterialCommunityIcons name="close" size={16} color={DF_COLORS.inkMuted} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={() => setOnlyLowStock((v) => !v)}
          style={styles.checkRow}
        >
          <MaterialCommunityIcons
            name={onlyLowStock ? 'checkbox-marked' : 'checkbox-blank-outline'}
            size={20}
            color={onlyLowStock ? DF_COLORS.accent : DF_COLORS.inkMuted}
          />
          <Text style={styles.checkLabel}>Mostrar solo stock bajo o agotado</Text>
        </Pressable>
      </View>

      {/* Tabla operativa */}
      <View style={styles.tableCard}>
        <View style={styles.tableHead}>
          <Text style={[styles.th, { width: 58 }]}>Foto</Text>
          <Text style={[styles.th, { width: 110 }]}>Codigo</Text>
          <Text style={[styles.th, { flex: 2.2 }]}>Producto y Detalle</Text>
          <Text style={[styles.th, { flex: 1 }]}>Modalidad</Text>
          <Text style={[styles.th, { width: 92 }]}>Precio</Text>
          {canSeeCost ? <Text style={[styles.th, { width: 88 }]}>Costo</Text> : null}
          <Text style={[styles.th, { width: 120 }]}>Stock Actual</Text>
          <Text style={[styles.th, { width: 78 }]}>Estado</Text>
          <Text style={[styles.th, { width: 116, textAlign: 'right' }]}>Acciones</Text>
        </View>

        <FlatList
          data={products}
          keyExtractor={(item) => String(item.id)}
          refreshing={loading}
          onRefresh={() => void loadProducts()}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No se encontraron productos.</Text>
              {canEdit && search.trim().length >= 3 ? (
                <Pressable
                  onPress={() => {
                    setEditingProduct(null);
                    setInitialBarcode(normalizeBarcodeInput(search));
                    setFormOpen(true);
                  }}
                  style={styles.createFromScanBtn}
                >
                  <MaterialCommunityIcons name="plus" size={15} color={DF_COLORS.white} />
                  <Text style={styles.createFromScanText}>
                    Crear producto con codigo "{normalizeBarcodeInput(search)}"
                  </Text>
                </Pressable>
              ) : null}
            </View>
          }
          renderItem={({ item: p }) => {
            const isLow = p.stockActual <= p.stockMinimo;
            const imgUri = resolveMediaUrl(session.serverUrl, p.imagenPrincipalUrl);
            const photoCount = p.images?.length ?? 0;

            return (
              <View style={[styles.tr, !p.activo && { opacity: 0.55 }]}>
                <View style={{ width: 58 }}>
                  <Pressable onPress={() => setInfoProduct(p)} style={styles.thumbBtn}>
                    {imgUri ? (
                      <Image source={{ uri: imgUri }} style={styles.thumbImg} />
                    ) : (
                      <MaterialCommunityIcons name="image-outline" size={18} color="#A4998A" />
                    )}
                    <View
                      style={[
                        styles.photoCountBadge,
                        { backgroundColor: photoCount > 0 ? DF_COLORS.accent : '#9A8F81' },
                      ]}
                    >
                      <Text style={styles.photoCountText}>{photoCount}</Text>
                    </View>
                  </Pressable>
                </View>

                <View style={{ width: 110 }}>
                  <Text style={styles.tdBold}>{p.codigoInterno}</Text>
                  {p.codigoBarras ? <Text style={styles.tdTiny}>{p.codigoBarras}</Text> : null}
                </View>

                <View style={{ flex: 2.2, paddingRight: 8 }}>
                  <Text style={styles.tdBold}>{p.nombre}</Text>
                  <Text style={styles.tdMuted} numberOfLines={2}>
                    {p.categoriaNombre} · {p.detalleComercial}
                  </Text>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.tdMuted}>
                    {p.unidadStockSimbolo} ({p.permiteDecimal ? 'Decimal' : 'Entero'})
                  </Text>
                  {p.permiteVentaPorMonto ? (
                    <Text style={styles.tdSmallBold}>Aplica por monto S/</Text>
                  ) : null}
                </View>

                <Text style={[styles.tdBold, { width: 92 }]}>{formatPen(p.precioVenta)}</Text>

                {canSeeCost ? (
                  <Text style={[styles.tdMuted, { width: 88 }]}>
                    {p.costoReferencia !== null ? formatPen(p.costoReferencia) : '—'}
                  </Text>
                ) : null}

                <View style={{ width: 120 }}>
                  <View
                    style={[
                      styles.stockBadge,
                      { backgroundColor: isLow ? DF_COLORS.ochreTint : DF_COLORS.sageTint },
                    ]}
                  >
                    {isLow ? (
                      <MaterialCommunityIcons
                        name="alert-outline"
                        size={12}
                        color={DF_COLORS.ochre}
                      />
                    ) : null}
                    <Text style={styles.stockBadgeText}>
                      {formatQty(p.stockActual, p.permiteDecimal)} {p.unidadStockSimbolo}
                    </Text>
                  </View>
                  {p.stockPendienteAprobacion > 0 ? (
                    <Text style={styles.pendingSub}>
                      +{formatQty(p.stockPendienteAprobacion, p.permiteDecimal)} por aprobar
                    </Text>
                  ) : null}
                </View>

                <View style={{ width: 78 }}>
                  <View
                    style={[
                      styles.statusBadge,
                      { backgroundColor: p.activo ? DF_COLORS.sageTint : DF_COLORS.surface },
                    ]}
                  >
                    <Text style={styles.statusText}>{p.activo ? 'Activo' : 'Inactivo'}</Text>
                  </View>
                </View>

                <View style={styles.actionsCell}>
                  <Pressable onPress={() => setInfoProduct(p)} style={styles.iconAction}>
                    <MaterialCommunityIcons
                      name="information-outline"
                      size={18}
                      color={DF_COLORS.inkMuted}
                    />
                  </Pressable>
                  {canEdit ? (
                    <Pressable
                      onPress={() => {
                        setEditingProduct(p);
                        setInitialBarcode(null);
                        setFormOpen(true);
                      }}
                      style={styles.iconAction}
                    >
                      <MaterialCommunityIcons
                        name="pencil-outline"
                        size={18}
                        color={DF_COLORS.ink}
                      />
                    </Pressable>
                  ) : null}
                  {isAdmin ? (
                    <Pressable onPress={() => void handleToggleStatus(p)} style={styles.iconAction}>
                      <MaterialCommunityIcons
                        name="power"
                        size={18}
                        color={p.activo ? DF_COLORS.inkMuted : DF_COLORS.sage}
                      />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      </View>

      <ProductFormModal
        session={session}
        visible={formOpen}
        product={editingProduct}
        categories={categories}
        units={units}
        canEditCost={canSeeCost}
        initialBarcode={initialBarcode}
        scannerConfig={scannerConfig}
        onClose={() => {
          setFormOpen(false);
          setInitialBarcode(null);
        }}
        onSaved={() => {
          setInitialBarcode(null);
          void loadProducts();
          onCatalogMutated();
        }}
      />

      <ProductInfoModal
        session={session}
        product={infoProduct}
        visible={Boolean(infoProduct)}
        onClose={() => setInfoProduct(null)}
        onProductUpdated={(updated) => {
          setInfoProduct(updated);
          void loadProducts();
          onCatalogMutated();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: 12,
    gap: 10,
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DF_COLORS.paper,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 12,
  },
  title: {
    fontSize: 24,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  newBtnText: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    backgroundColor: DF_COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 12,
  },
  statLabel: {
    fontSize: 11,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  statVal: {
    marginTop: 2,
    fontSize: 24,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DF_COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 12,
  },
  searchWrap: {
    flex: 1,
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: DF_COLORS.borderStrong,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkLabel: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  tableCard: {
    flex: 1,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    padding: 10,
  },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.border,
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  th: {
    fontSize: 10,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.inkMuted,
    textTransform: 'uppercase',
  },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.borderSoft,
    paddingHorizontal: 8,
    paddingVertical: 9,
  },
  thumbBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: DF_COLORS.header,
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
  photoCountBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  photoCountText: {
    color: DF_COLORS.white,
    fontSize: 9,
    fontFamily: DF_FONTS.extraBold,
  },
  tdBold: {
    fontSize: 13,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  tdMuted: {
    fontSize: 11,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  tdTiny: {
    fontSize: 10,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkSoft,
  },
  tdSmallBold: {
    fontSize: 10,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ink,
  },
  stockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  stockBadgeText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  pendingSub: {
    marginTop: 2,
    fontSize: 10,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.ochreText,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  actionsCell: {
    width: 116,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 4,
  },
  iconAction: {
    padding: 7,
    borderRadius: 9,
    backgroundColor: DF_COLORS.surface,
  },
  emptyBox: {
    padding: 32,
    alignItems: 'center',
    gap: 10,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  createFromScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.accent,
    borderRadius: 11,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  createFromScanText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
});
