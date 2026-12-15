import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ShoppingBag,
  Package,
  ReceiptText,
  Truck,
  BarChart3,
  LogOut,
  Wifi,
  WifiOff,
  Database,
  Clock,
  Store,
  Monitor,
  AlertTriangle,
  X,
} from 'lucide-react';
import { canViewAnalytics, ROLE_LABELS } from '@donde-flor/shared';
import { apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import type { HealthDto, NotificationsResponseDto } from '../types';
import { NotificationsBell } from './NotificationsBell';
import { SecretBackupButton } from './SecretBackupButton';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, storeConfig, logout } = useAuth();
  const location = useLocation();
  const [health, setHealth] = useState<{ apiOk: boolean; dbOk: boolean }>({
    apiOk: typeof navigator !== 'undefined' ? navigator.onLine : true,
    dbOk: true,
  });
  const [dismissedBannerCount, setDismissedBannerCount] = useState<number>(0);

  const checkHealthOnce = useCallback(async () => {
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    if (!online) {
      setHealth({ apiOk: false, dbOk: false });
      return;
    }
    try {
      const res = await fetch('/api/health', { credentials: 'include' });
      const data = (await res.json().catch(() => null)) as HealthDto | null;
      setHealth({
        apiOk: true,
        dbOk: Boolean(data?.dbConnected ?? res.ok),
      });
    } catch {
      setHealth({ apiOk: typeof navigator !== 'undefined' ? navigator.onLine : false, dbOk: false });
    }
  }, []);

  // Deteccion interna del navegador (online/offline) sin sondeo continuo cada 1s.
  useEffect(() => {
    void checkHealthOnce();

    const handleOnline = () => {
      setHealth((prev) => ({ ...prev, apiOk: true }));
      void checkHealthOnce();
    };
    const handleOffline = () => {
      setHealth({ apiOk: false, dbOk: false });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [checkHealthOnce]);

  const notificationsQuery = useQuery({
    queryKey: ['notifications-live'],
    queryFn: () => apiRequest<NotificationsResponseDto>('/api/notifications'),
    refetchInterval: 10000,
  });

  const notifications = notificationsQuery.data?.notifications ?? [];
  const totalNotifications = notificationsQuery.data?.totalCount ?? 0;
  const criticalItems = notificationsQuery.data?.criticalBannerItems ?? [];
  const showCriticalBanner =
    criticalItems.length > 0 && criticalItems.length !== dismissedBannerCount;

  const navItems = [
    { to: '/', label: 'Caja POS', icon: ShoppingBag, visible: true },
    { to: '/productos', label: 'Catalogo', icon: Package, visible: true },
    { to: '/compras', label: 'Compras', icon: Truck, visible: true },
    { to: '/ventas', label: 'Boletas y Alertas', icon: ReceiptText, visible: true },
    {
      to: '/analytics',
      label: canViewAnalytics(user?.role ?? '') ? 'KPIs y Perdidas' : 'Perdidas',
      icon: BarChart3,
      visible: true,
    },
  ].filter((item) => item.visible);

  const activeTerminal = user?.terminalPrefijo ?? 'PC1';

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--df-base)' }}>
      <header
        className="sticky top-0 z-30 border-b px-3 py-2 md:px-4 no-print"
        style={{ backgroundColor: '#F5EFE6', borderColor: '#E4DACB' }}
      >
        <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
          {/* Marca e identidad */}
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-2xl border px-3 py-1.5"
            style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
          >
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: 'var(--df-accent)' }}
            >
              {storeConfig?.logoUrl ? (
                <img
                  src={storeConfig.logoUrl}
                  alt={storeConfig.nombreComercial}
                  className="h-7 w-7 object-contain"
                />
              ) : (
                <Store className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="font-display text-base font-extrabold leading-tight text-[#362D29]">
                {storeConfig?.nombreComercial || 'Donde Flor'}
              </div>
              <div className="text-[11px] font-semibold text-[#6B625B]">
                POS Local · Soles (S/)
              </div>
            </div>
          </Link>

          {/* Navegacion principal en pildora calida */}
          <nav
            className="flex flex-wrap items-center gap-1 rounded-2xl border p-1"
            style={{ backgroundColor: '#EFE7DA', borderColor: '#E2D7C5' }}
            aria-label="Navegacion principal"
          >
            {navItems.map((item) => {
              const active = location.pathname === item.to;
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="font-display flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-extrabold transition-colors duration-150 ease-linear"
                  style={{
                    backgroundColor: active ? 'var(--df-accent)' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--df-ink)',
                  }}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Estado red, BD, campana de avisos, badge de caja actual y usuario */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void checkHealthOnce()}
              className="flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-bold cursor-pointer transition-colors duration-150 ease-linear hover:bg-[#F5EFE6]"
              style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
              title="Estado interno de red y conexion al servidor (clic para comprobar)"
            >
              <span
                className="flex items-center gap-1"
                style={{ color: health.apiOk ? 'var(--df-sage)' : 'var(--df-danger)' }}
              >
                {health.apiOk ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                <span>Red</span>
              </span>
              <span className="text-[#CFC7B8]">|</span>
              <span
                className="flex items-center gap-1"
                style={{ color: health.dbOk ? 'var(--df-sage)' : 'var(--df-ochre)' }}
              >
                <Database className="h-3.5 w-3.5" />
                <span>BD</span>
              </span>
            </button>

            <NotificationsBell notifications={notifications} totalCount={totalNotifications} />

            <div
              className="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold"
              style={{
                backgroundColor: 'var(--df-accent-tint)',
                borderColor: '#F5C4B5',
                color: 'var(--df-accent)',
              }}
              title="Caja activa de esta sesion (se define al iniciar turno)"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>{activeTerminal}</span>
            </div>

            {user ? (
              <div
                className="flex items-center gap-2 rounded-xl border px-3 py-1 text-xs"
                style={{ backgroundColor: '#FFFDF9', borderColor: '#E5DAC8' }}
              >
                <div>
                  <div className="font-display font-extrabold text-[#362D29] leading-tight">
                    {user.nombreCompleto}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-medium text-[#6B625B]">
                    <span>{ROLE_LABELS[user.role]}</span>
                    <span>·</span>
                    <Clock className="h-3 w-3" />
                    <span>Cierra 00:00</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="rounded-lg p-1.5 text-[#6B625B] transition-colors duration-150 ease-linear hover:bg-[#F1EDE4] hover:text-[#362D29] cursor-pointer"
                  title="Cerrar sesion"
                  aria-label="Cerrar sesion"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Barra de aviso visible cuando hay stock critico o agotado */}
      {showCriticalBanner && (
        <div
          className="border-b px-3 py-2 md:px-4 no-print"
          style={{ backgroundColor: '#FFF1EC', borderColor: '#F3C3B4' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 flex-1 items-center gap-2 font-bold text-[#362D29]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#FF714E]" />
              <span className="truncate">
                {criticalItems[0].mensaje}
                {criticalItems.length > 1
                  ? ` (+${criticalItems.length - 1} producto(s) mas en stock critico)`
                  : ''}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                to={user?.role === 'admin' ? '/compras' : '/productos'}
                className="rounded-lg px-2.5 py-1 text-[11px] font-extrabold text-white"
                style={{ backgroundColor: 'var(--df-accent)' }}
              >
                {user?.role === 'admin' ? 'Reabastecer en Compras' : 'Ver en Catalogo'}
              </Link>
              <button
                type="button"
                onClick={() => setDismissedBannerCount(criticalItems.length)}
                className="rounded-lg p-1 text-[#7A645B] hover:bg-[#F8DDD3] cursor-pointer"
                aria-label="Ocultar aviso de stock"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="w-full flex-1 px-3 py-3 md:px-4">{children}</main>

      {/* Boton discreto de respaldo SQL solo para Administradora con BACKUP_PIN */}
      <SecretBackupButton />
    </div>
  );
}
