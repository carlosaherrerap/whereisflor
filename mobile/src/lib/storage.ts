import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  AuthSession,
  CategoryItem,
  ProductItem,
  PromotionItem,
  QueuedSaleRecord,
  ScannerConfig,
  StoreConfigItem,
  UnitItem,
} from '../types';

const KEYS = {
  SERVER_URL: 'df_mobile_server_url',
  SESSION: 'df_mobile_session',
  CATALOG_CACHE: 'df_mobile_catalog_cache',
  OFFLINE_QUEUE: 'df_mobile_offline_queue',
  NEXT_SEQ: 'df_mobile_next_seq',
  SCANNER_CONFIG: 'df_mobile_scanner_config',
};

export const DEFAULT_SCANNER_CONFIG: ScannerConfig = {
  triggerMode: 'enter',
  continuousFocus: true,
  hideSoftKeyboard: true,
};

export interface CachedCatalog {
  categories: CategoryItem[];
  units: UnitItem[];
  products: ProductItem[];
  promotions: PromotionItem[];
  storeConfig: StoreConfigItem | null;
  updatedAt: string;
}

export async function loadServerUrl(): Promise<string> {
  const saved = await AsyncStorage.getItem(KEYS.SERVER_URL);
  return saved || 'http://192.168.18.31:3000';
}

export async function saveServerUrl(url: string): Promise<void> {
  await AsyncStorage.setItem(KEYS.SERVER_URL, url.trim().replace(/\/+$/, ''));
}

export async function loadSession(): Promise<AuthSession | null> {
  const raw = await AsyncStorage.getItem(KEYS.SESSION);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AuthSession;
    return {
      ...parsed,
      storeConfig: parsed.storeConfig ?? null,
    };
  } catch {
    return null;
  }
}

export async function saveSession(session: AuthSession | null): Promise<void> {
  if (!session) {
    await AsyncStorage.removeItem(KEYS.SESSION);
    return;
  }
  await AsyncStorage.setItem(KEYS.SESSION, JSON.stringify(session));
}

export async function loadCachedCatalog(): Promise<CachedCatalog | null> {
  const raw = await AsyncStorage.getItem(KEYS.CATALOG_CACHE);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedCatalog>;
    return {
      categories: parsed.categories ?? [],
      units: parsed.units ?? [],
      products: parsed.products ?? [],
      promotions: parsed.promotions ?? [],
      storeConfig: parsed.storeConfig ?? null,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function saveCachedCatalog(catalog: CachedCatalog): Promise<void> {
  await AsyncStorage.setItem(KEYS.CATALOG_CACHE, JSON.stringify(catalog));
}

export async function loadQueue(): Promise<QueuedSaleRecord[]> {
  const raw = await AsyncStorage.getItem(KEYS.OFFLINE_QUEUE);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as QueuedSaleRecord[];
  } catch {
    return [];
  }
}

export async function saveQueue(items: QueuedSaleRecord[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.OFFLINE_QUEUE, JSON.stringify(items.slice(-200)));
}

export async function allocateNextLocalSeq(): Promise<number> {
  const raw = await AsyncStorage.getItem(KEYS.NEXT_SEQ);
  const current = raw ? Number(raw) : 0;
  const next = Number.isFinite(current) && current >= 0 ? current + 1 : 1;
  await AsyncStorage.setItem(KEYS.NEXT_SEQ, String(next));
  return next;
}

export async function loadScannerConfig(): Promise<ScannerConfig> {
  const raw = await AsyncStorage.getItem(KEYS.SCANNER_CONFIG);
  if (!raw) return DEFAULT_SCANNER_CONFIG;
  try {
    const parsed = JSON.parse(raw) as Partial<ScannerConfig>;
    return {
      triggerMode: parsed.triggerMode === 'auto' ? 'auto' : 'enter',
      continuousFocus: parsed.continuousFocus ?? DEFAULT_SCANNER_CONFIG.continuousFocus,
      hideSoftKeyboard: parsed.hideSoftKeyboard ?? DEFAULT_SCANNER_CONFIG.hideSoftKeyboard,
    };
  } catch {
    return DEFAULT_SCANNER_CONFIG;
  }
}

export async function saveScannerConfig(config: ScannerConfig): Promise<void> {
  await AsyncStorage.setItem(KEYS.SCANNER_CONFIG, JSON.stringify(config));
}
