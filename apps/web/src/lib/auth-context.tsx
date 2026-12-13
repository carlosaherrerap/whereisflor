import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { TerminalPrefix } from '@donde-flor/shared';
import { apiRequest, setUnauthorizedHandler } from './api';
import type { AuthUserDto, StoreConfigDto } from '../types';

const TERMINAL_STORAGE_KEY = 'donde_flor_terminal_prefijo';

interface AuthContextValue {
  user: AuthUserDto | null;
  storeConfig: StoreConfigDto | null;
  loading: boolean;
  expiryNotice: string | null;
  terminalPrefijo: TerminalPrefix;
  setTerminalPrefijo: (prefijo: TerminalPrefix) => void;
  login: (username: string, password: string, terminal: TerminalPrefix) => Promise<void>;
  logout: (notice?: string) => Promise<void>;
  refreshSession: () => Promise<void>;
  updateStoreConfigState: (config: StoreConfigDto) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredTerminal(): TerminalPrefix {
  const saved = localStorage.getItem(TERMINAL_STORAGE_KEY);
  if (saved === 'PC1' || saved === 'PC2' || saved === 'M1') {
    return saved;
  }
  return 'PC1';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [storeConfig, setStoreConfig] = useState<StoreConfigDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [expiryNotice, setExpiryNotice] = useState<string | null>(null);
  const [terminalPrefijo, setTerminalState] = useState<TerminalPrefix>(readStoredTerminal);

  const setTerminalPrefijo = useCallback((prefijo: TerminalPrefix) => {
    localStorage.setItem(TERMINAL_STORAGE_KEY, prefijo);
    setTerminalState(prefijo);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<{
        authenticated: boolean;
        user: AuthUserDto | null;
        storeConfig: StoreConfigDto | null;
      }>('/api/auth/session');
      setUser(data.user);
      setStoreConfig(data.storeConfig);
      setExpiryNotice(null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const logout = useCallback(async (notice?: string) => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Sesion cerrada localmente aunque falle red.
    }
    setUser(null);
    if (notice) {
      setExpiryNotice(notice);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((reason) => {
      setUser(null);
      setExpiryNotice(reason || 'Tu sesion expiro. Ingresa nuevamente.');
    });
  }, []);

  // Cierre automatico exacto al cruzar las 00:00 (con limpieza total al desmontar).
  useEffect(() => {
    if (!user?.sessionWindow?.msUntilMidnight) return;

    const timeoutMs = Math.min(user.sessionWindow.msUntilMidnight + 500, 2147483647);
    const timer = window.setTimeout(() => {
      void logout('Tu sesion expiro automaticamente al pasar las 00:00.');
    }, timeoutMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [user?.sessionWindow?.msUntilMidnight, user?.sessionDay, logout]);

  const login = useCallback(
    async (username: string, password: string, terminal: TerminalPrefix) => {
      setTerminalPrefijo(terminal);
      const data = await apiRequest<{ user: AuthUserDto; storeConfig: StoreConfigDto | null }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ username, password, terminalPrefijo: terminal }),
        },
      );
      setUser(data.user);
      setStoreConfig(data.storeConfig);
      setExpiryNotice(null);
    },
    [setTerminalPrefijo],
  );

  const updateStoreConfigState = useCallback((config: StoreConfigDto) => {
    setStoreConfig(config);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        storeConfig,
        loading,
        expiryNotice,
        terminalPrefijo,
        setTerminalPrefijo,
        login,
        logout,
        refreshSession,
        updateStoreConfigState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }
  return ctx;
}
