import { z } from 'zod';
import {
  IGV_AFFECTATIONS,
  LOSS_REASONS,
  PAYMENT_METHODS,
  TERMINAL_PREFIXES,
} from './constants';

export const loginSchema = z.object({
  username: z.string().trim().min(2, 'Usuario requerido').max(50),
  password: z.string().min(4, 'Contrasena requerida').max(100),
  terminalPrefijo: z.enum(TERMINAL_PREFIXES).default('PC1'),
});

export const productInputSchema = z.object({
  codigoInterno: z
    .string()
    .trim()
    .max(24)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => v === null || (v.length >= 2 && /^[A-Za-z0-9_-]+$/.test(v)),
      'Codigo interno debe tener 2-24 caracteres (solo letras, numeros, guion o guion bajo)',
    ),
  codigoBarras: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  nombre: z.string().trim().min(2, 'Nombre requerido').max(120),
  presentacion: z
    .string()
    .trim()
    .max(60)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  contenidoNeto: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === '') return null;
      const parsed = Number(v);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : NaN;
    })
    .refine((v) => v === null || !Number.isNaN(v), 'Contenido neto invalido'),
  unidadContenido: z
    .string()
    .trim()
    .max(20)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  variante: z
    .string()
    .trim()
    .max(100)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  categoriaId: z.coerce.number().int().positive('Categoria requerida'),
  unidadStockId: z.coerce.number().int().positive('Unidad de stock requerida'),
  permiteDecimal: z.boolean().default(false),
  permiteVentaPorMonto: z.boolean().default(false),
  precioVenta: z.coerce.number().finite().positive('Precio de venta debe ser mayor a 0'),
  costoReferencia: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === '') return null;
      const parsed = Number(v);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : NaN;
    })
    .refine((v) => v === null || !Number.isNaN(v), 'Costo de referencia invalido'),
  stockActual: z.coerce.number().finite().min(-999999).default(0),
  stockMinimo: z.coerce.number().finite().min(0, 'Stock minimo no puede ser negativo').default(0),
  stockPendienteAprobacion: z.coerce.number().finite().min(0).default(0),
  tipoAfectacionIgv: z.enum(IGV_AFFECTATIONS).default('GRAVADO_18'),
  visibleEcommerce: z.boolean().default(true),
  activo: z.boolean().default(true),
});

export const saleLineInputSchema = z
  .object({
    productId: z.coerce.number().int().positive().optional(),
    promotionId: z.coerce.number().int().positive().optional(),
    cantidad: z.coerce.number().finite().positive('Cantidad debe ser mayor a 0'),
  })
  .refine(
    (line) => (line.productId && !line.promotionId) || (!line.productId && line.promotionId),
    'Cada linea debe apuntar a un producto o a una promocion',
  );

export const createSaleSchema = z.object({
  idempotencyKey: z.string().uuid('idempotencyKey debe ser UUID valido'),
  terminalPrefijo: z.enum(TERMINAL_PREFIXES).default('PC1'),
  localSeq: z.coerce.number().int().positive().optional().nullable(),
  origen: z.enum(['POS_WEB', 'APP_MOVIL']).default('POS_WEB'),
  deviceCreatedAt: z.string().datetime().optional(),
  clienteNombre: z
    .string()
    .trim()
    .max(120)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  metodoPago: z.enum(PAYMENT_METHODS).default('EFECTIVO'),
  efectivoRecibido: z.coerce.number().finite().min(0, 'Monto recibido invalido').default(0),
  confirmarBajoAlerta: z.boolean().default(false),
  items: z.array(saleLineInputSchema).min(1, 'Agrega al menos un producto al ticket'),
});

export const resolveAlertSchema = z.object({
  notaResolucion: z.string().trim().min(2).max(240),
});

export const purchaseLineInputSchema = z
  .object({
    productId: z.coerce.number().int().positive().optional(),
    promotionId: z.coerce.number().int().positive().optional(),
    cantidad: z.coerce.number().finite().positive('Cantidad debe ser mayor a 0'),
    costoUnitario: z.coerce.number().finite().min(0, 'Costo unitario invalido'),
  })
  .refine(
    (line) => (line.productId && !line.promotionId) || (!line.productId && line.promotionId),
    'Cada linea debe apuntar a un producto o a un combo',
  );

export const createPurchaseSchema = z.object({
  supplierId: z.coerce.number().int().positive().optional().nullable(),
  proveedorNombre: z.string().trim().min(2, 'Proveedor requerido').max(140),
  numeroDocumento: z
    .string()
    .trim()
    .max(50)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  observacion: z
    .string()
    .trim()
    .max(255)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  items: z.array(purchaseLineInputSchema).min(1, 'Agrega al menos un item a la compra'),
});

export const reviewPurchaseSchema = z.object({
  accion: z.enum(['APROBAR', 'RECHAZAR']),
  notaRevision: z
    .string()
    .trim()
    .max(255)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const createStockLossSchema = z.object({
  productId: z.coerce.number().int().positive('Producto requerido'),
  cantidad: z.coerce.number().finite().positive('Cantidad debe ser mayor a 0'),
  motivoTipo: z.enum(LOSS_REASONS),
  detalle: z
    .string()
    .trim()
    .max(255)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const createSupplierSchema = z.object({
  nombre: z.string().trim().min(2, 'Nombre del proveedor requerido').max(120),
  ruc: z
    .string()
    .trim()
    .max(20)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  telefono: z
    .string()
    .trim()
    .max(40)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ProductInput = z.infer<typeof productInputSchema>;
export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type CreatePurchaseInput = z.infer<typeof createPurchaseSchema>;
export type ReviewPurchaseInput = z.infer<typeof reviewPurchaseSchema>;
export type CreateStockLossInput = z.infer<typeof createStockLossSchema>;
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
