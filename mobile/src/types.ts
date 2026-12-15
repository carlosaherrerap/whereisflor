export type RoleName = 'admin' | 'jefe_tienda' | 'vendedor';
export type TerminalPrefix = 'PC1' | 'PC2' | 'M1';
export type PaymentMethod = 'EFECTIVO' | 'YAPE' | 'PLIN' | 'TARJETA_TRANSFERENCIA';
export type PurchaseStatus = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
export type LossReason =
  | 'CONSUMO_INTERNO'
  | 'ROBO'
  | 'MERMA_VENCIMIENTO'
  | 'SIN_JUSTIFICACION';

export const ROLE_LABELS: Record<RoleName, string> = {
  admin: 'Administradora',
  jefe_tienda: 'Jefe de Tienda',
  vendedor: 'Vendedor',
};

export const PAYMENT_METHODS: PaymentMethod[] = [
  'EFECTIVO',
  'YAPE',
  'PLIN',
  'TARJETA_TRANSFERENCIA',
];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: 'Efectivo',
  YAPE: 'Yape',
  PLIN: 'Plin',
  TARJETA_TRANSFERENCIA: 'Tarjeta / Transf.',
};

export const LOSS_REASONS: LossReason[] = [
  'CONSUMO_INTERNO',
  'ROBO',
  'MERMA_VENCIMIENTO',
  'SIN_JUSTIFICACION',
];

export const LOSS_REASON_LABELS: Record<LossReason, string> = {
  CONSUMO_INTERNO: 'Consumo interno',
  ROBO: 'Robo / hurto',
  MERMA_VENCIMIENTO: 'Merma / vencido',
  SIN_JUSTIFICACION: 'Perdida sin justificacion',
};

export function canManageCatalog(role: string): boolean {
  return role === 'admin' || role === 'jefe_tienda';
}

export function canViewCostAndMargin(role: string): boolean {
  return role === 'admin';
}

export function canManageAlerts(role: string): boolean {
  return role === 'admin' || role === 'jefe_tienda';
}

export function canApprovePurchases(role: string): boolean {
  return role === 'admin';
}

export function canViewAnalytics(role: string): boolean {
  return role === 'admin';
}

export type TabletRoute =
  | 'POS'
  | 'CATALOG'
  | 'PURCHASES'
  | 'SALES'
  | 'ANALYTICS'
  | 'QUEUE';

export interface StoreConfigItem {
  id: number;
  nombreComercial: string;
  monedaCodigo: string;
  monedaSimbolo: string;
  logoUrl: string | null;
  ruc: string | null;
  razonSocial: string | null;
  direccion: string | null;
  telefono: string | null;
  regimenTributario: string | null;
  igvPorcentajeDefault: string | number;
  permitirVentaConAlertaStock: boolean;
}

export interface SessionWindowItem {
  sessionDay: string;
  msUntilMidnight: number;
  nextMidnightEpochSec: number;
  nextMidnightIso: string;
}

export interface AuthSession {
  token: string;
  serverUrl: string;
  user: {
    id: number;
    username: string;
    nombreCompleto: string;
    role: RoleName;
    terminalPrefijo: TerminalPrefix;
    sessionDay: string;
    sessionWindow?: SessionWindowItem;
  };
  storeName: string;
  storeConfig: StoreConfigItem | null;
}

export interface CategoryItem {
  id: number;
  codigo: string;
  nombre: string;
  activo?: boolean;
}

export interface UnitItem {
  id: number;
  codigo: string;
  nombre: string;
  simbolo: string;
  permiteDecimal: boolean;
}

export interface SupplierItem {
  id: number;
  nombre: string;
  ruc: string | null;
  telefono: string | null;
  activo: boolean;
}

export interface ProductImageItem {
  id: number;
  url: string;
  orden: number;
  esPrincipal: boolean;
  altText: string | null;
}

export interface ProductItem {
  id: number;
  codigoInterno: string;
  codigoBarras: string | null;
  nombre: string;
  presentacion: string | null;
  contenidoNeto: number | null;
  unidadContenido: string | null;
  variante: string | null;
  detalleComercial: string;
  categoriaId: number;
  categoriaNombre: string;
  unidadStockId: number;
  unidadStockCodigo: string;
  unidadStockSimbolo: string;
  permiteDecimal: boolean;
  permiteVentaPorMonto: boolean;
  precioVenta: number;
  costoReferencia: number | null;
  stockActual: number;
  stockMinimo: number;
  stockPendienteAprobacion: number;
  tipoAfectacionIgv: string;
  visibleEcommerce: boolean;
  imagenPrincipalUrl: string | null;
  images: ProductImageItem[];
  activo: boolean;
  updatedAt?: string;
}

export interface PromotionItem {
  id: number;
  codigo: string;
  nombre: string;
  precioPromo: number;
  items: Array<{
    productId: number;
    nombre: string;
    unidadSimbolo?: string;
    cantidadRequerida: number;
    stockActual?: number;
  }>;
}

export interface CartLine {
  key: string;
  kind: 'product' | 'promotion';
  productId?: number;
  promotionId?: number;
  codigo: string;
  nombre: string;
  detalle: string;
  unidadSimbolo: string;
  permiteDecimal: boolean;
  precioUnitario: number;
  cantidad: number;
}

export interface StockShortageItem {
  productId: number;
  codigoInterno: string;
  nombre: string;
  unidadSimbolo: string;
  stockActual: number;
  stockPendienteAprobacion: number;
  solicitado: number;
}

export interface SaleLineRecord {
  id: number;
  productId: number | null;
  promotionId: number | null;
  codigoSnapshot: string;
  nombreSnapshot: string;
  detalleSnapshot: string | null;
  unidadSnapshot: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
  ventaBajoAlerta: boolean;
}

export interface SaleRecord {
  id: number;
  idempotencyKey: string;
  numeroComprobante: string;
  terminalPrefijo: string;
  clienteNombre: string | null;
  estado: string;
  metodoPago: PaymentMethod | string;
  subtotal: number;
  igv: number;
  total: number;
  efectivoRecibido: number;
  vuelto: number;
  tieneAlertaStock: boolean;
  notaAlerta: string | null;
  origen: string;
  deviceCreatedAt: string;
  serverCreatedAt: string;
  cajero: {
    id: number;
    username: string;
    nombreCompleto: string;
  };
  items: SaleLineRecord[];
}

export interface InventoryAlertItem {
  id: number;
  tipo: string;
  mensaje: string;
  resuelta: boolean;
  notaResolucion: string | null;
  createdAt: string;
  resueltaAt: string | null;
  product: {
    id: number;
    codigoInterno: string;
    nombre: string;
    stockActual: number;
    stockPendienteAprobacion: number;
  };
  sale: { id: number; numeroComprobante: string } | null;
  resueltaPor: { id: number; nombreCompleto: string } | null;
}

export interface PurchaseLineItem {
  id: number;
  productId: number;
  productoCodigo: string;
  productoNombre: string;
  unidadSimbolo: string;
  promotionId: number | null;
  promocionNombre: string | null;
  cantidad: number;
  costoUnitario: number;
  subtotal: number;
}

export interface PurchaseRecord {
  id: number;
  numeroCompra: string;
  supplierId: number | null;
  proveedorNombre: string;
  numeroDocumento: string | null;
  estado: PurchaseStatus | string;
  total: number;
  observacion: string | null;
  notaRevision: string | null;
  createdAt: string;
  aprobadoAt: string | null;
  registradoPor: { id: number; username: string; nombreCompleto: string };
  aprobadoPor: { id: number; username: string; nombreCompleto: string } | null;
  items: PurchaseLineItem[];
}

export interface StockLossRecord {
  id: number;
  productId: number;
  productoCodigo: string;
  productoNombre: string;
  unidadSimbolo: string;
  cantidad: number;
  costoUnitario: number;
  valorPerdida: number;
  motivoTipo: LossReason | string;
  motivoLabel: string;
  detalle: string | null;
  registradoPor: { id: number; username: string; nombreCompleto: string };
  createdAt: string;
}

export interface AnalyticsDashboard {
  days: number;
  kpis: {
    totalVentas: number;
    cantidadVentas: number;
    ticketPromedio: number;
    totalCompras: number;
    comprasPendientes: number;
    totalPerdidas: number;
    cantidadPerdidas: number;
    costoMercaderiaVendida: number;
    gananciaBruta: number;
    gananciaNeta: number;
    margenPorcentaje: number;
    alertasActivas: number;
  };
  seriesDiaria: Array<{
    fecha: string;
    label: string;
    ventas: number;
    compras: number;
    perdidas: number;
    ganancia: number;
    cantidadVentas: number;
  }>;
  ventasPorMetodo: Array<{
    metodo: string;
    label: string;
    monto: number;
    cantidad: number;
  }>;
  perdidasPorMotivo: Array<{
    motivo: string;
    label: string;
    monto: number;
    cantidad: number;
  }>;
  topProductos: Array<{
    nombre: string;
    cantidad: number;
    monto: number;
  }>;
}

export interface NotificationItem {
  id: string;
  tipo: 'STOCK_AGOTADO' | 'STOCK_BAJO' | 'COMPRA_PENDIENTE' | 'VENTA_BAJO_ALERTA';
  severidad: 'alta' | 'media';
  titulo: string;
  mensaje: string;
  linkTo: string;
  createdAt: string;
}

export interface CriticalStockBannerItem {
  id: string;
  productId: number;
  productoNombre: string;
  stockActual: number;
  stockMinimo: number;
  unidadSimbolo: string;
  agotado: boolean;
  mensaje: string;
}

export interface NotificationsResponse {
  totalCount: number;
  criticalStockCount: number;
  criticalBannerItems: CriticalStockBannerItem[];
  notifications: NotificationItem[];
}

export interface QueuedSaleRecord {
  localSeq: number;
  idempotencyKey: string;
  terminalPrefijo: TerminalPrefix;
  clienteNombre: string | null;
  metodoPago: PaymentMethod;
  total: number;
  efectivoRecibido: number;
  vuelto: number;
  deviceCreatedAt: string;
  status: 'PENDIENTE' | 'SINCRONIZADO' | 'ERROR';
  numeroComprobante: string | null;
  lastError: string | null;
  itemsSummary: string;
  payloadItems: Array<{
    productId?: number;
    promotionId?: number;
    cantidad: number;
  }>;
}

export type ScannerTriggerMode = 'enter' | 'auto';

export interface ScannerConfig {
  triggerMode: ScannerTriggerMode;
  continuousFocus: boolean;
  hideSoftKeyboard: boolean;
}

