import type { ProductItem } from '../types';

/**
 * Normaliza lecturas provenientes de lectores HID USB (como POS-D PRO DESK):
 * - Elimina saltos de linea (\r, \n) y espacios extremos.
 * - Corrige guiones interpretados como apostrofe (') en distribucion US/ES.
 */
export function normalizeBarcodeInput(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, '')
    .replace(/'/g, '-')
    .trim();
}

/**
 * Busca coincidencia exacta por codigo de barras o codigo interno.
 * Prioriza productos activos cuando existe mas de un registro.
 */
export function findProductByScan(
  products: ProductItem[],
  rawCode: string,
  options?: { includeInactive?: boolean },
): ProductItem | undefined {
  const normalized = normalizeBarcodeInput(rawCode).toLowerCase();
  if (!normalized) return undefined;

  const matches = (p: ProductItem) =>
    p.codigoInterno.toLowerCase() === normalized ||
    (p.codigoBarras ? p.codigoBarras.trim().toLowerCase() === normalized : false);

  const activeMatch = products.find((p) => p.activo && matches(p));
  if (activeMatch) return activeMatch;
  if (options?.includeInactive) {
    return products.find(matches);
  }
  return undefined;
}
