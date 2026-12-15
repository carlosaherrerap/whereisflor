import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProductDto } from '../types';

export type ScannerTriggerMode = 'enter' | 'auto';

export interface WebScannerConfig {
  triggerMode: ScannerTriggerMode;
  continuousFocus: boolean;
}

export const DEFAULT_WEB_SCANNER_CONFIG: WebScannerConfig = {
  triggerMode: 'enter',
  continuousFocus: true,
};

const STORAGE_KEY = 'df_web_scanner_config';
const CONFIG_EVENT = 'df-scanner-config-changed';

export function normalizeBarcodeInput(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, '')
    .replace(/'/g, '-')
    .trim();
}

export function findProductByScan(
  products: ProductDto[],
  rawCode: string,
  options?: { includeInactive?: boolean },
): ProductDto | undefined {
  const normalized = normalizeBarcodeInput(rawCode).toLowerCase();
  if (!normalized) return undefined;

  const matches = (p: ProductDto) =>
    p.codigoInterno.toLowerCase() === normalized ||
    (p.codigoBarras ? p.codigoBarras.trim().toLowerCase() === normalized : false);

  const activeMatch = products.find((p) => p.activo && matches(p));
  if (activeMatch) return activeMatch;
  if (options?.includeInactive) {
    return products.find(matches);
  }
  return undefined;
}

export function loadWebScannerConfig(): WebScannerConfig {
  if (typeof window === 'undefined') return DEFAULT_WEB_SCANNER_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_WEB_SCANNER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WebScannerConfig>;
    return {
      triggerMode: parsed.triggerMode === 'auto' ? 'auto' : 'enter',
      continuousFocus: parsed.continuousFocus ?? DEFAULT_WEB_SCANNER_CONFIG.continuousFocus,
    };
  } catch {
    return DEFAULT_WEB_SCANNER_CONFIG;
  }
}

export function saveWebScannerConfig(config: WebScannerConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent(CONFIG_EVENT, { detail: config }));
  } catch {
    // ignore storage quota error
  }
}

export function useScannerConfig(): [WebScannerConfig, (next: WebScannerConfig) => void] {
  const [config, setConfig] = useState<WebScannerConfig>(() => loadWebScannerConfig());

  useEffect(() => {
    const onChanged = (ev: Event) => {
      const custom = ev as CustomEvent<WebScannerConfig>;
      if (custom.detail) {
        setConfig(custom.detail);
      } else {
        setConfig(loadWebScannerConfig());
      }
    };
    window.addEventListener(CONFIG_EVENT, onChanged);
    window.addEventListener('storage', onChanged);
    return () => {
      window.removeEventListener(CONFIG_EVENT, onChanged);
      window.removeEventListener('storage', onChanged);
    };
  }, []);

  const updateConfig = useCallback((next: WebScannerConfig) => {
    setConfig(next);
    saveWebScannerConfig(next);
  }, []);

  return [config, updateConfig];
}

interface UseBarcodeAutoScanOptions {
  mode: ScannerTriggerMode;
  enabled?: boolean;
  minLength?: number;
  idleMs?: number;
  maxCharIntervalMs?: number;
  allowSlowInput?: boolean;
  onAutoScan: (code: string, meta: { isRapidBurst: boolean }) => void;
}

export function useBarcodeAutoScan({
  mode,
  enabled = true,
  minLength = 4,
  idleMs = 160,
  maxCharIntervalMs = 55,
  allowSlowInput = false,
  onAutoScan,
}: UseBarcodeAutoScanOptions) {
  const timerRef = useRef<number | null>(null);
  const burstRef = useRef({
    lastTextLen: 0,
    burstStartAt: 0,
    lastEventAt: 0,
    fastEvents: 0,
    maxJump: 0,
  });
  const onAutoScanRef = useRef(onAutoScan);
  onAutoScanRef.current = onAutoScan;

  const clearPending = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const resetBurst = useCallback(() => {
    clearPending();
    burstRef.current = {
      lastTextLen: 0,
      burstStartAt: 0,
      lastEventAt: 0,
      fastEvents: 0,
      maxJump: 0,
    };
  }, [clearPending]);

  useEffect(() => clearPending, [clearPending]);

  const handleTextChange = useCallback(
    (rawNext: string) => {
      clearPending();
      const now = Date.now();
      const normalized = normalizeBarcodeInput(rawNext);
      const b = burstRef.current;

      if (!normalized) {
        resetBurst();
        return;
      }

      const deltaLen = normalized.length - b.lastTextLen;
      const elapsedSinceLast = b.lastEventAt > 0 ? now - b.lastEventAt : 9999;

      if (b.lastTextLen === 0 || deltaLen <= 0 || elapsedSinceLast > 260) {
        b.burstStartAt = now;
        b.fastEvents = deltaLen >= 3 ? deltaLen : 0;
        b.maxJump = Math.max(1, deltaLen);
      } else {
        if (elapsedSinceLast <= maxCharIntervalMs) {
          b.fastEvents += Math.max(1, deltaLen);
        }
        if (deltaLen > b.maxJump) {
          b.maxJump = deltaLen;
        }
      }

      b.lastTextLen = normalized.length;
      b.lastEventAt = now;

      if (!enabled || mode !== 'auto') {
        return;
      }

      if (normalized.length < minLength) {
        return;
      }

      const totalElapsed = Math.max(1, now - b.burstStartAt);
      const avgMsPerChar = totalElapsed / Math.max(1, normalized.length - 1);
      const isRapidBurst =
        b.maxJump >= 3 ||
        b.fastEvents >= 3 ||
        (normalized.length >= minLength && avgMsPerChar <= maxCharIntervalMs);

      if (!isRapidBurst && !allowSlowInput) {
        return;
      }

      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        onAutoScanRef.current(normalized, { isRapidBurst });
      }, idleMs);
    },
    [allowSlowInput, clearPending, enabled, idleMs, maxCharIntervalMs, minLength, mode, resetBurst],
  );

  return { handleTextChange, resetBurst, clearPending };
}
