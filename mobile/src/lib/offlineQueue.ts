import type { AuthSession, QueuedSaleRecord, SaleRecord } from '../types';
import { MobileApiError, submitSaleToServer } from './api';
import { loadQueue, saveQueue } from './storage';

/**
 * Sincroniza todas las operaciones pendientes ESTRICTAMENTE en orden ascendente de localSeq.
 * Si falla por red, detiene la sincronizacion y mantiene el orden exacto para el siguiente intento.
 */
export async function syncPendingQueueInOrder(
  session: AuthSession,
): Promise<{
  syncedCount: number;
  queue: QueuedSaleRecord[];
  sessionExpired: boolean;
  syncedSalesByKey: Record<string, SaleRecord>;
}> {
  const current = await loadQueue();
  const sorted = [...current].sort((a, b) => a.localSeq - b.localSeq);

  let syncedCount = 0;
  let sessionExpired = false;
  const syncedSalesByKey: Record<string, SaleRecord> = {};

  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    if (item.status === 'SINCRONIZADO') continue;

    try {
      const sale = await submitSaleToServer(session, {
        idempotencyKey: item.idempotencyKey,
        terminalPrefijo: item.terminalPrefijo,
        localSeq: item.localSeq,
        deviceCreatedAt: item.deviceCreatedAt,
        clienteNombre: item.clienteNombre,
        metodoPago: item.metodoPago,
        efectivoRecibido: item.efectivoRecibido,
        // Las ventas capturadas offline ya fueron cobradas fisicamente en mostrador
        confirmarBajoAlerta: true,
        items: item.payloadItems,
      });

      syncedSalesByKey[item.idempotencyKey] = sale;
      sorted[i] = {
        ...item,
        status: 'SINCRONIZADO',
        numeroComprobante: sale.numeroComprobante,
        lastError: null,
      };
      syncedCount += 1;
      await saveQueue(sorted);
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 401) {
        sessionExpired = true;
        break;
      }

      if (err instanceof MobileApiError && err.status >= 400 && err.status < 500) {
        sorted[i] = {
          ...item,
          status: 'ERROR',
          lastError: err.message,
        };
        await saveQueue(sorted);
        continue;
      }

      // Error de red/servidor caido: cortar para preservar el orden estricto localSeq
      sorted[i] = {
        ...item,
        status: 'PENDIENTE',
        lastError: 'Sin conexion con el servidor; reintentando automaticamente.',
      };
      await saveQueue(sorted);
      break;
    }
  }

  return { syncedCount, queue: sorted, sessionExpired, syncedSalesByKey };
}
