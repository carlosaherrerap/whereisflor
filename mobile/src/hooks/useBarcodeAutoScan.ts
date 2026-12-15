import { useCallback, useEffect, useRef } from 'react';
import { normalizeBarcodeInput } from '../lib/barcode';
import type { ScannerTriggerMode } from '../types';

interface UseBarcodeAutoScanOptions {
  mode: ScannerTriggerMode;
  enabled?: boolean;
  minLength?: number;
  idleMs?: number;
  maxCharIntervalMs?: number;
  /** Si true, permite disparar en modo 'auto' aunque la escritura sea lenta si coincide o es campo dedicado. */
  allowSlowInput?: boolean;
  onAutoScan: (code: string, meta: { isRapidBurst: boolean }) => void;
}

/**
 * Detecta lecturas de escaner USB HID (como POS-D PRO DESK) sin sufijo Enter
 * midiendo la velocidad de rafaga entre teclas e inactividad breve tras finalizar.
 */
export function useBarcodeAutoScan({
  mode,
  enabled = true,
  minLength = 4,
  idleMs = 160,
  maxCharIntervalMs = 55,
  allowSlowInput = false,
  onAutoScan,
}: UseBarcodeAutoScanOptions) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
    if (timerRef.current) {
      clearTimeout(timerRef.current);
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

      const cleanCode = normalized;
      if (cleanCode.length < minLength) {
        return;
      }

      const totalElapsed = Math.max(1, now - b.burstStartAt);
      const avgMsPerChar = totalElapsed / Math.max(1, cleanCode.length - 1);
      const isRapidBurst =
        b.maxJump >= 3 ||
        b.fastEvents >= 3 ||
        (cleanCode.length >= minLength && avgMsPerChar <= maxCharIntervalMs);

      if (!isRapidBurst && !allowSlowInput) {
        return;
      }

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        onAutoScanRef.current(cleanCode, { isRapidBurst });
      }, idleMs);
    },
    [allowSlowInput, clearPending, enabled, idleMs, maxCharIntervalMs, minLength, mode, resetBurst],
  );

  return { handleTextChange, resetBurst, clearPending };
}
