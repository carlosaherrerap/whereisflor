import type {
  LossReason,
  PaymentMethod,
  PurchaseStatus,
  RoleName,
  TerminalPrefix,
} from '@donde-flor/shared';

export interface StoreConfigDto {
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

export interface SessionWindowDto {
  sessionDay: string;
  msUntilMidnight: number;
  nextMidnightEpochSec: number;
  nextMidnightIso: string;
}

export interface AuthUserDto {
  id: number;
  username: string;
  nombreCompleto: string;
  role: RoleName;
  terminalPrefijo: TerminalPrefix;
  sessionDay: string;
  sessionWindow: SessionWindowDto;
}

export interface CategoryDto {
  id: number;
  codigo: string;
  nombre: string;
  activo: boolean;
}

export interface UnitDto {
  id: number;
  codigo: string;
  nombre: string;
  simbolo: string;
  permiteDecimal: boolean;
}

export interface SupplierDto {
  id: number;
  nombre: string;
  ruc: string | null;
  telefono: string | null;
  activo: boolean;
}

export interface ProductImageDto {
  id: number;
  url: string;
  orden: number;
  esPrincipal: boolean;
  altText: string | null;
}

export interface ProductDto {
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
  images: ProductImageDto[];
  activo: boolean;
  updatedAt: string;
}

export interface PromotionComponentDto {
  productId: number;
  nombre: string;
  unidadSimbolo: string;
  cantidadRequerida: number;
  stockActual: number;
}

export interface PromotionDto {
  id: number;
  codigo: string;
  nombre: string;
  precioPromo: number;
  items: PromotionComponentDto[];
}

export interface SaleItemDto {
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

export interface SaleDto {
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
  items: SaleItemDto[];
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

export interface InventoryAlertDto {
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

export interface PurchaseItemDto {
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

export interface PurchaseDto {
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
  items: PurchaseItemDto[];
}

export interface StockLossDto {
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

export interface AnalyticsDashboardDto {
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

export interface NotificationItemDto {
  id: string;
  tipo: 'STOCK_AGOTADO' | 'STOCK_BAJO' | 'COMPRA_PENDIENTE' | 'VENTA_BAJO_ALERTA';
  severidad: 'alta' | 'media';
  titulo: string;
  mensaje: string;
  linkTo: string;
  createdAt: string;
}

export interface CriticalStockBannerItemDto {
  id: string;
  productId: number;
  productoNombre: string;
  stockActual: number;
  stockMinimo: number;
  unidadSimbolo: string;
  agotado: boolean;
  mensaje: string;
}

export interface NotificationsResponseDto {
  totalCount: number;
  criticalStockCount: number;
  criticalBannerItems: CriticalStockBannerItemDto[];
  notifications: NotificationItemDto[];
}

export interface HealthDto {
  status: string;
  dbConnected: boolean;
  serverTime: string;
  timezone: string;
}
