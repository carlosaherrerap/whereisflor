import type {
  AnalyticsDashboard,
  AuthSession,
  CategoryItem,
  InventoryAlertItem,
  LossReason,
  NotificationsResponse,
  PaymentMethod,
  ProductItem,
  PromotionItem,
  PurchaseRecord,
  SaleRecord,
  StockLossRecord,
  StoreConfigItem,
  SupplierItem,
  TerminalPrefix,
  UnitItem,
} from '../types';

export class MobileApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function cleanBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

export function resolveMediaUrl(serverUrl: string, path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${cleanBaseUrl(serverUrl)}${path.startsWith('/') ? '' : '/'}${path}`;
}

function buildHeaders(token?: string, isFormData = false): Record<string, string> {
  const headers: Record<string, string> = {
    'ngrok-skip-browser-warning': 'true',
  };
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function authedJson<T>(
  session: AuthSession,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const res = await fetch(`${cleanBaseUrl(session.serverUrl)}${path}`, {
    method: options.method ?? 'GET',
    headers: buildHeaders(session.token, isFormData),
    body:
      options.body === undefined
        ? undefined
        : isFormData
          ? (options.body as FormData)
          : JSON.stringify(options.body),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
    details?: unknown;
  };

  if (!res.ok) {
    throw new MobileApiError(
      res.status,
      payload.error || (res.status === 401 ? 'UNAUTHORIZED' : 'API_ERROR'),
      payload.message || 'Ocurrio un error al comunicar con el servidor.',
      payload.details,
    );
  }

  return payload as T;
}

export async function checkServerHealth(
  serverUrl: string,
  timeoutMs = 1500,
): Promise<{ netOk: boolean; dbOk: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${cleanBaseUrl(serverUrl)}/api/health`, {
      method: 'GET',
      headers: buildHeaders(),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as { dbConnected?: boolean } | null;
    return {
      netOk: true,
      dbOk: Boolean(res.ok && data?.dbConnected),
    };
  } catch {
    return { netOk: false, dbOk: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function loginMobile(
  serverUrl: string,
  username: string,
  password: string,
  terminalPrefijo: TerminalPrefix,
): Promise<AuthSession> {
  const cleanUrl = cleanBaseUrl(serverUrl);
  const res = await fetch(`${cleanUrl}/api/auth/login`, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify({ username, password, terminalPrefijo }),
  });

  const body = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: AuthSession['user'];
    storeConfig?: StoreConfigItem | null;
    error?: string;
    message?: string;
  };

  if (!res.ok || !body.token || !body.user) {
    throw new MobileApiError(
      res.status,
      body.error || 'LOGIN_FAILED',
      body.message || 'Usuario o contrasena incorrectos.',
    );
  }

  return {
    token: body.token,
    serverUrl: cleanUrl,
    user: body.user,
    storeName: body.storeConfig?.nombreComercial || 'Donde Flor',
    storeConfig: body.storeConfig ?? null,
  };
}

export async function logoutMobile(session: AuthSession): Promise<void> {
  try {
    await fetch(`${cleanBaseUrl(session.serverUrl)}/api/auth/logout`, {
      method: 'POST',
      headers: buildHeaders(session.token),
    });
  } catch {
    // Cerrar sesion local aunque no haya red
  }
}

export async function fetchCatalogBundle(
  session: AuthSession,
  opts?: { includeInactive?: boolean; q?: string; onlyLowStock?: boolean },
): Promise<{
  categories: CategoryItem[];
  units: UnitItem[];
  products: ProductItem[];
  promotions: PromotionItem[];
  storeConfig: StoreConfigItem | null;
}> {
  const params = new URLSearchParams();
  if (opts?.includeInactive) params.set('includeInactive', 'true');
  if (opts?.q?.trim()) params.set('q', opts.q.trim());
  if (opts?.onlyLowStock) params.set('onlyLowStock', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';

  const [boot, prod] = await Promise.all([
    authedJson<{
      categories: CategoryItem[];
      units: UnitItem[];
      promotions: PromotionItem[];
      storeConfig: StoreConfigItem | null;
    }>(session, '/api/catalog/bootstrap'),
    authedJson<{ products: ProductItem[] }>(session, `/api/products${qs}`),
  ]);

  return {
    categories: boot.categories ?? [],
    units: boot.units ?? [],
    promotions: boot.promotions ?? [],
    storeConfig: boot.storeConfig ?? null,
    products: prod.products ?? [],
  };
}

export async function fetchProductsList(
  session: AuthSession,
  opts?: { includeInactive?: boolean; q?: string; onlyLowStock?: boolean },
): Promise<ProductItem[]> {
  const params = new URLSearchParams();
  if (opts?.includeInactive) params.set('includeInactive', 'true');
  if (opts?.q?.trim()) params.set('q', opts.q.trim());
  if (opts?.onlyLowStock) params.set('onlyLowStock', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await authedJson<{ products: ProductItem[] }>(session, `/api/products${qs}`);
  return res.products ?? [];
}

export async function createProductApi(
  session: AuthSession,
  payload: Record<string, unknown>,
): Promise<ProductItem> {
  const res = await authedJson<{ product: ProductItem }>(session, '/api/products', {
    method: 'POST',
    body: payload,
  });
  return res.product;
}

export async function updateProductApi(
  session: AuthSession,
  productId: number,
  payload: Record<string, unknown>,
): Promise<ProductItem> {
  const res = await authedJson<{ product: ProductItem }>(session, `/api/products/${productId}`, {
    method: 'PUT',
    body: payload,
  });
  return res.product;
}

export async function toggleProductStatusApi(
  session: AuthSession,
  productId: number,
  activo: boolean,
): Promise<void> {
  await authedJson(session, `/api/products/${productId}/status`, {
    method: 'PATCH',
    body: { activo },
  });
}

export interface LocalImageFile {
  uri: string;
  name: string;
  type: string;
}

export async function uploadProductImagesApi(
  session: AuthSession,
  productId: number,
  files: LocalImageFile[],
): Promise<ProductItem> {
  const formData = new FormData();
  files.slice(0, 10).forEach((f) => {
    formData.append('files', {
      uri: f.uri,
      name: f.name,
      type: f.type,
    } as unknown as Blob);
  });
  const res = await authedJson<{ product: ProductItem }>(
    session,
    `/api/products/${productId}/images`,
    {
      method: 'POST',
      body: formData,
    },
  );
  return res.product;
}

export async function setPrimaryProductImageApi(
  session: AuthSession,
  productId: number,
  imageId: number,
): Promise<ProductItem> {
  const res = await authedJson<{ product: ProductItem }>(
    session,
    `/api/products/${productId}/images/${imageId}/primary`,
    { method: 'PATCH' },
  );
  return res.product;
}

export async function deleteProductImageApi(
  session: AuthSession,
  productId: number,
  imageId: number,
): Promise<ProductItem> {
  const res = await authedJson<{ product: ProductItem }>(
    session,
    `/api/products/${productId}/images/${imageId}`,
    { method: 'DELETE' },
  );
  return res.product;
}

export async function submitSaleToServer(
  session: AuthSession,
  payload: {
    idempotencyKey: string;
    terminalPrefijo: TerminalPrefix;
    localSeq: number;
    deviceCreatedAt: string;
    clienteNombre: string | null;
    metodoPago: PaymentMethod;
    efectivoRecibido: number;
    confirmarBajoAlerta: boolean;
    items: Array<{ productId?: number; promotionId?: number; cantidad: number }>;
  },
): Promise<SaleRecord> {
  const res = await authedJson<{ sale: SaleRecord }>(session, '/api/sales', {
    method: 'POST',
    body: {
      ...payload,
      origen: 'APP_MOVIL',
    },
  });
  return res.sale;
}

export async function fetchSalesHistory(session: AuthSession): Promise<SaleRecord[]> {
  const res = await authedJson<{ sales: SaleRecord[] }>(session, '/api/sales');
  return res.sales ?? [];
}

export async function fetchInventoryAlerts(session: AuthSession): Promise<InventoryAlertItem[]> {
  const res = await authedJson<{ alerts: InventoryAlertItem[] }>(
    session,
    '/api/alerts?onlyOpen=true',
  );
  return res.alerts ?? [];
}

export async function resolveInventoryAlert(
  session: AuthSession,
  alertId: number,
  notaResolucion: string,
): Promise<void> {
  await authedJson(session, `/api/alerts/${alertId}/resolve`, {
    method: 'POST',
    body: { notaResolucion },
  });
}

export async function updateStoreConfigApi(
  session: AuthSession,
  payload: {
    nombreComercial: string;
    ruc: string | null;
    direccion: string | null;
    telefono: string | null;
    regimenTributario: string | null;
  },
): Promise<StoreConfigItem> {
  const res = await authedJson<{ storeConfig: StoreConfigItem }>(session, '/api/store-config', {
    method: 'PUT',
    body: payload,
  });
  return res.storeConfig;
}

export async function fetchSuppliers(session: AuthSession): Promise<SupplierItem[]> {
  const res = await authedJson<{ suppliers: SupplierItem[] }>(session, '/api/suppliers');
  return res.suppliers ?? [];
}

export async function fetchPurchases(
  session: AuthSession,
  statusFilter: 'ALL' | 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' = 'ALL',
): Promise<{ purchases: PurchaseRecord[]; pendingCount: number }> {
  const qs = statusFilter !== 'ALL' ? `?estado=${statusFilter}` : '';
  return authedJson<{ purchases: PurchaseRecord[]; pendingCount: number }>(
    session,
    `/api/purchases${qs}`,
  );
}

export async function createPurchaseApi(
  session: AuthSession,
  payload: {
    supplierId: number | null;
    proveedorNombre: string;
    numeroDocumento: string | null;
    observacion: string | null;
    items: Array<{
      productId?: number;
      promotionId?: number;
      cantidad: number;
      costoUnitario: number;
    }>;
  },
): Promise<PurchaseRecord> {
  const res = await authedJson<{ purchase: PurchaseRecord }>(session, '/api/purchases', {
    method: 'POST',
    body: payload,
  });
  return res.purchase;
}

export async function reviewPurchaseApi(
  session: AuthSession,
  purchaseId: number,
  accion: 'APROBAR' | 'RECHAZAR',
): Promise<PurchaseRecord> {
  const res = await authedJson<{ purchase: PurchaseRecord }>(
    session,
    `/api/purchases/${purchaseId}/review`,
    {
      method: 'POST',
      body: { accion },
    },
  );
  return res.purchase;
}

export async function fetchStockLosses(session: AuthSession): Promise<StockLossRecord[]> {
  const res = await authedJson<{ losses: StockLossRecord[] }>(session, '/api/losses');
  return res.losses ?? [];
}

export async function createStockLossApi(
  session: AuthSession,
  payload: {
    productId: number;
    cantidad: number;
    motivoTipo: LossReason;
    detalle: string | null;
  },
): Promise<StockLossRecord> {
  const res = await authedJson<{ loss: StockLossRecord }>(session, '/api/losses', {
    method: 'POST',
    body: payload,
  });
  return res.loss;
}

export async function fetchAnalyticsDashboard(
  session: AuthSession,
  days: number,
): Promise<AnalyticsDashboard> {
  return authedJson<AnalyticsDashboard>(session, `/api/analytics/dashboard?days=${days}`);
}

export async function fetchLiveNotifications(
  session: AuthSession,
): Promise<NotificationsResponse> {
  return authedJson<NotificationsResponse>(session, '/api/notifications');
}

export async function requestSqlBackupText(
  session: AuthSession,
  pin: string,
): Promise<{ filename: string; sqlContent: string }> {
  const res = await fetch(`${cleanBaseUrl(session.serverUrl)}/api/admin/backup/sql`, {
    method: 'POST',
    headers: buildHeaders(session.token),
    body: JSON.stringify({ pin }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new MobileApiError(
      res.status,
      body.error || 'BACKUP_ERROR',
      body.message || 'No se pudo generar el respaldo SQL.',
    );
  }

  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename =
    match?.[1] || `backup_donde_flor_${new Date().toISOString().slice(0, 10)}.sql`;
  const sqlContent = await res.text();
  return { filename, sqlContent };
}
