import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DF_COLORS, DF_FONTS } from '../theme';
import {
  canViewAnalytics,
  ROLE_LABELS,
  type AuthSession,
  type CategoryItem,
  type CriticalStockBannerItem,
  type NotificationItem,
  type ProductItem,
  type PromotionItem,
  type QueuedSaleRecord,
  type StoreConfigItem,
  type TabletRoute,
  type UnitItem,
} from '../types';
import {
  checkServerHealth,
  fetchCatalogBundle,
  fetchLiveNotifications,
  logoutMobile,
  MobileApiError,
  resolveMediaUrl,
} from '../lib/api';
import {
  loadCachedCatalog,
  loadQueue,
  saveCachedCatalog,
  saveSession,
} from '../lib/storage';
import { syncPendingQueueInOrder } from '../lib/offlineQueue';
import { NotificationsBellModal } from '../components/NotificationsBellModal';
import { SecretBackupModal } from '../components/SecretBackupModal';
import { PosTabletScreen } from './PosTabletScreen';
import { CatalogScreen } from './CatalogScreen';
import { PurchasesScreen } from './PurchasesScreen';
import { SalesAndAlertsScreen } from './SalesAndAlertsScreen';
import { AnalyticsScreen } from './AnalyticsScreen';
import { SyncQueueScreen } from './SyncQueueScreen';

interface TabletShellProps {
  session: AuthSession;
  onSessionChange: (next: AuthSession | null, notice?: string) => void;
}

export function TabletShell({ session, onSessionChange }: TabletShellProps) {
  const [route, setRoute] = useState<TabletRoute>('POS');
  const [netOk, setNetOk] = useState(true);
  const [dbOk, setDbOk] = useState(true);

  const [storeConfig, setStoreConfig] = useState<StoreConfigItem | null>(session.storeConfig);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [units, setUnits] = useState<UnitItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [promotions, setPromotions] = useState<PromotionItem[]>([]);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [totalNotifications, setTotalNotifications] = useState(0);
  const [criticalItems, setCriticalItems] = useState<CriticalStockBannerItem[]>([]);
  const [dismissedBannerCount, setDismissedBannerCount] = useState(0);

  const [queue, setQueue] = useState<QueuedSaleRecord[]>([]);
  const [syncing, setSyncing] = useState(false);
  const syncLockRef = useRef(false);

  const handleExpired = useCallback(() => {
    void saveSession(null);
    onSessionChange(null, 'Tu turno expiro automaticamente (00:00). Inicia sesion nuevamente.');
  }, [onSessionChange]);

  const handleLogout = async () => {
    await logoutMobile(session);
    await saveSession(null);
    onSessionChange(null);
  };

  const refreshCatalog = useCallback(async () => {
    try {
      const bundle = await fetchCatalogBundle(session);
      setCategories(bundle.categories);
      setUnits(bundle.units);
      setProducts(bundle.products);
      setPromotions(bundle.promotions);
      if (bundle.storeConfig) {
        setStoreConfig(bundle.storeConfig);
      }
      await saveCachedCatalog({
        ...bundle,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        handleExpired();
        return;
      }
      const cached = await loadCachedCatalog();
      if (cached) {
        setCategories(cached.categories);
        setUnits(cached.units);
        setProducts(cached.products);
        setPromotions(cached.promotions);
        if (cached.storeConfig) setStoreConfig(cached.storeConfig);
      }
    }
  }, [session, handleExpired]);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await fetchLiveNotifications(session);
      setNotifications(res.notifications ?? []);
      setTotalNotifications(res.totalCount ?? 0);
      setCriticalItems(res.criticalBannerItems ?? []);
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        handleExpired();
      }
    }
  }, [session, handleExpired]);

  const runOrderedSync = useCallback(async () => {
    if (syncLockRef.current) return;
    syncLockRef.current = true;
    setSyncing(true);
    try {
      const res = await syncPendingQueueInOrder(session);
      setQueue(res.queue);
      if (res.sessionExpired) {
        handleExpired();
        return;
      }
      if (res.syncedCount > 0) {
        await refreshCatalog();
        await refreshNotifications();
      }
    } finally {
      setSyncing(false);
      syncLockRef.current = false;
    }
  }, [session, handleExpired, refreshCatalog, refreshNotifications]);

  // Carga inicial desde cache + servidor
  useEffect(() => {
    void loadQueue().then(setQueue);
    void loadCachedCatalog().then((cached) => {
      if (cached) {
        setCategories(cached.categories);
        setUnits(cached.units);
        setProducts(cached.products);
        setPromotions(cached.promotions);
        if (cached.storeConfig) setStoreConfig(cached.storeConfig);
      }
    });
    void refreshCatalog();
    void refreshNotifications();
  }, [refreshCatalog, refreshNotifications]);

  // Polling de notificaciones cada 10 segundos (igual que web)
  useEffect(() => {
    const id = setInterval(() => {
      void refreshNotifications();
    }, 10000);
    return () => clearInterval(id);
  }, [refreshNotifications]);

  // Cierre automatico a medianoche 00:00 (America/Lima / ventana de sesion)
  useEffect(() => {
    const msUntilMidnight = session.user.sessionWindow?.msUntilMidnight;
    if (!msUntilMidnight || msUntilMidnight <= 0) return;
    const timeout = setTimeout(() => {
      handleExpired();
    }, Math.min(msUntilMidnight + 1000, 2147483647));
    return () => clearTimeout(timeout);
  }, [session.user.sessionWindow?.msUntilMidnight, handleExpired]);

  // Monitor cada 1 segundo: Red + BD + autosincronizacion ordenada localSeq
  useEffect(() => {
    let active = true;
    const poll = async () => {
      const status = await checkServerHealth(session.serverUrl);
      if (!active) return;
      setNetOk(status.netOk);
      setDbOk(status.dbOk);

      if (status.netOk && status.dbOk) {
        const current = await loadQueue();
        if (current.some((q) => q.status === 'PENDIENTE')) {
          void runOrderedSync();
        }
      }
    };

    void poll();
    const interval = setInterval(() => {
      void poll();
    }, 1000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [session.serverUrl, runOrderedSync]);

  const pendingQueueCount = queue.filter((q) => q.status !== 'SINCRONIZADO').length;
  const showCriticalBanner =
    criticalItems.length > 0 && criticalItems.length !== dismissedBannerCount;
  const logoUri = resolveMediaUrl(session.serverUrl, storeConfig?.logoUrl);

  const navItems: Array<{
    id: TabletRoute;
    label: string;
    icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  }> = [
    { id: 'POS', label: 'Caja POS', icon: 'shopping-outline' },
    { id: 'CATALOG', label: 'Catalogo', icon: 'package-variant-closed' },
    { id: 'PURCHASES', label: 'Compras', icon: 'truck-delivery-outline' },
    { id: 'SALES', label: 'Boletas y Alertas', icon: 'receipt' },
    {
      id: 'ANALYTICS',
      label: canViewAnalytics(session.user.role) ? 'KPIs y Perdidas' : 'Perdidas',
      icon: 'chart-bar',
    },
    {
      id: 'QUEUE',
      label: pendingQueueCount > 0 ? `Cola (${pendingQueueCount})` : 'Cola',
      icon: 'format-list-numbered',
    },
  ];

  const handleStoreConfigUpdated = (updated: StoreConfigItem) => {
    setStoreConfig(updated);
    const nextSession: AuthSession = {
      ...session,
      storeName: updated.nombreComercial,
      storeConfig: updated,
    };
    void saveSession(nextSession);
    onSessionChange(nextSession);
  };

  return (
    <View style={styles.root}>
      {/* Cabecera superior 100% replica de AppShell.tsx */}
      <View style={styles.header}>
        {/* Marca */}
        <Pressable onPress={() => setRoute('POS')} style={styles.brandChip}>
          <View style={styles.brandIcon}>
            {logoUri ? (
              <Image source={{ uri: logoUri }} style={styles.brandLogoImg} />
            ) : (
              <MaterialCommunityIcons
                name="storefront-outline"
                size={19}
                color={DF_COLORS.white}
              />
            )}
          </View>
          <View>
            <Text style={styles.brandName} numberOfLines={1}>
              {storeConfig?.nombreComercial || session.storeName || 'Donde Flor'}
            </Text>
            <Text style={styles.brandSub}>POS Local · Soles (S/)</Text>
          </View>
        </Pressable>

        {/* Navegacion principal en pildora calida */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.navScroll}
          contentContainerStyle={styles.navPills}
        >
          {navItems.map((item) => {
            const active = route === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setRoute(item.id)}
                style={[styles.navBtn, active && styles.navBtnActive]}
              >
                <MaterialCommunityIcons
                  name={item.icon}
                  size={15}
                  color={active ? DF_COLORS.white : DF_COLORS.ink}
                />
                <Text style={[styles.navText, active && styles.navTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Estado Red|BD 1s, Campana, Caja activa y Usuario Cierra 00:00 */}
        <View style={styles.rightGroup}>
          <View style={styles.healthPill}>
            <View style={styles.healthItem}>
              <MaterialCommunityIcons
                name={netOk ? 'wifi' : 'wifi-off'}
                size={15}
                color={netOk ? DF_COLORS.sage : DF_COLORS.danger}
              />
              <Text
                style={[styles.healthText, { color: netOk ? DF_COLORS.sage : DF_COLORS.danger }]}
              >
                Red
              </Text>
            </View>
            <Text style={{ color: '#CFC7B8' }}>|</Text>
            <View style={styles.healthItem}>
              <MaterialCommunityIcons
                name="database-outline"
                size={15}
                color={dbOk ? DF_COLORS.sage : DF_COLORS.ochre}
              />
              <Text
                style={[styles.healthText, { color: dbOk ? DF_COLORS.sage : DF_COLORS.ochre }]}
              >
                BD
              </Text>
            </View>
          </View>

          <NotificationsBellModal
            notifications={notifications}
            totalCount={totalNotifications}
            onNavigate={setRoute}
          />

          <View style={styles.termBadge}>
            <MaterialCommunityIcons name="monitor" size={13} color={DF_COLORS.accent} />
            <Text style={styles.termText}>{session.user.terminalPrefijo}</Text>
          </View>

          <View style={styles.userCard}>
            <View>
              <Text style={styles.userName} numberOfLines={1}>
                {session.user.nombreCompleto}
              </Text>
              <View style={styles.userSubRow}>
                <Text style={styles.userRole}>{ROLE_LABELS[session.user.role]}</Text>
                <Text style={styles.userRole}>·</Text>
                <MaterialCommunityIcons name="clock-outline" size={11} color={DF_COLORS.inkMuted} />
                <Text style={styles.userRole}>Cierra 00:00</Text>
              </View>
            </View>
            <Pressable
              onPress={() => void handleLogout()}
              style={styles.logoutIconBtn}
              accessibilityLabel="Cerrar sesion"
            >
              <MaterialCommunityIcons name="logout" size={16} color={DF_COLORS.inkMuted} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Barra de aviso visible cuando hay stock critico o agotado */}
      {showCriticalBanner ? (
        <View style={styles.criticalBanner}>
          <View style={styles.criticalLeft}>
            <MaterialCommunityIcons name="alert-outline" size={17} color={DF_COLORS.accent} />
            <Text style={styles.criticalText} numberOfLines={1}>
              {criticalItems[0].mensaje}
              {criticalItems.length > 1
                ? ` (+${criticalItems.length - 1} producto(s) mas en stock critico)`
                : ''}
            </Text>
          </View>

          <View style={styles.criticalRight}>
            <Pressable
              onPress={() => setRoute(session.user.role === 'admin' ? 'PURCHASES' : 'CATALOG')}
              style={styles.criticalActionBtn}
            >
              <Text style={styles.criticalActionText}>
                {session.user.role === 'admin' ? 'Reabastecer en Compras' : 'Ver en Catalogo'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setDismissedBannerCount(criticalItems.length)}
              style={styles.criticalClose}
            >
              <MaterialCommunityIcons name="close" size={15} color="#7A645B" />
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Contenido de la ruta activa */}
      <View style={styles.main}>
        {route === 'POS' ? (
          <PosTabletScreen
            session={session}
            storeConfig={storeConfig}
            categories={categories}
            products={products}
            promotions={promotions}
            netOk={netOk}
            dbOk={dbOk}
            onSaleCompleted={() => {
              void refreshCatalog();
              void refreshNotifications();
            }}
            onQueueUpdated={setQueue}
            onProductUpdated={(updated) => {
              setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            }}
            onSessionExpired={handleExpired}
          />
        ) : route === 'CATALOG' ? (
          <CatalogScreen
            session={session}
            categories={categories}
            units={units}
            fallbackProducts={products}
            onCatalogMutated={() => {
              void refreshCatalog();
              void refreshNotifications();
            }}
            onSessionExpired={handleExpired}
          />
        ) : route === 'PURCHASES' ? (
          <PurchasesScreen
            session={session}
            products={products}
            promotions={promotions}
            onInventoryMutated={() => {
              void refreshCatalog();
              void refreshNotifications();
            }}
            onSessionExpired={handleExpired}
          />
        ) : route === 'SALES' ? (
          <SalesAndAlertsScreen
            session={session}
            storeConfig={storeConfig}
            onStoreConfigUpdated={handleStoreConfigUpdated}
            onAlertsMutated={() => void refreshNotifications()}
            onSessionExpired={handleExpired}
          />
        ) : route === 'ANALYTICS' ? (
          <AnalyticsScreen
            session={session}
            products={products}
            onInventoryMutated={() => {
              void refreshCatalog();
              void refreshNotifications();
            }}
            onSessionExpired={handleExpired}
          />
        ) : (
          <SyncQueueScreen
            queue={queue}
            syncing={syncing}
            canSync={netOk && dbOk}
            onSyncNow={() => void runOrderedSync()}
          />
        )}
      </View>

      {/* Boton discreto de respaldo SQL solo para Administradora */}
      <SecretBackupModal session={session} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: DF_COLORS.base,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: DF_COLORS.header,
    borderBottomWidth: 1,
    borderBottomColor: '#E4DACB',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  brandChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.paper,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  brandIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: DF_COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  brandLogoImg: {
    width: 26,
    height: 26,
    resizeMode: 'contain',
  },
  brandName: {
    fontSize: 14,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
    lineHeight: 17,
  },
  brandSub: {
    fontSize: 10,
    fontFamily: DF_FONTS.bold,
    color: DF_COLORS.inkMuted,
  },
  navScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  navPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: DF_COLORS.surfaceAlt,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2D7C5',
    padding: 3,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  navBtnActive: {
    backgroundColor: DF_COLORS.accent,
  },
  navText: {
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  navTextActive: {
    color: DF_COLORS.white,
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  healthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 11,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  healthItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  healthText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
  },
  termBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: DF_COLORS.accentTint,
    borderWidth: 1,
    borderColor: '#F5C4B5',
    borderRadius: 11,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  termText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.accent,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DF_COLORS.paper,
    borderWidth: 1,
    borderColor: DF_COLORS.border,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  userName: {
    maxWidth: 130,
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
    lineHeight: 15,
  },
  userSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  userRole: {
    fontSize: 10,
    fontFamily: DF_FONTS.regular,
    color: DF_COLORS.inkMuted,
  },
  logoutIconBtn: {
    padding: 5,
    borderRadius: 8,
    backgroundColor: DF_COLORS.surface,
  },
  criticalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#FFF1EC',
    borderBottomWidth: 1,
    borderBottomColor: DF_COLORS.accentBorder,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  criticalLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  criticalText: {
    flex: 1,
    fontSize: 12,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.ink,
  },
  criticalRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  criticalActionBtn: {
    backgroundColor: DF_COLORS.accent,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  criticalActionText: {
    fontSize: 11,
    fontFamily: DF_FONTS.extraBold,
    color: DF_COLORS.white,
  },
  criticalClose: {
    padding: 4,
    borderRadius: 6,
  },
  main: {
    flex: 1,
  },
});
