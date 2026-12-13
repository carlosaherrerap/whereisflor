export const ROLES = ['admin', 'jefe_tienda', 'vendedor'] as const;
export type RoleName = (typeof ROLES)[number];

export const TERMINAL_PREFIXES = ['PC1', 'PC2', 'M1'] as const;
export type TerminalPrefix = (typeof TERMINAL_PREFIXES)[number];

export const IGV_AFFECTATIONS = ['GRAVADO_18', 'EXONERADO', 'INAFECTO'] as const;
export type IgvAffectation = (typeof IGV_AFFECTATIONS)[number];

export const PAYMENT_METHODS = ['EFECTIVO', 'YAPE', 'PLIN', 'TARJETA_TRANSFERENCIA'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: 'Efectivo',
  YAPE: 'Yape',
  PLIN: 'Plin',
  TARJETA_TRANSFERENCIA: 'Tarjeta / Transf.',
};

export const PURCHASE_STATUSES = ['PENDIENTE', 'APROBADA', 'RECHAZADA'] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

export const LOSS_REASONS = [
  'CONSUMO_INTERNO',
  'ROBO',
  'MERMA_VENCIMIENTO',
  'SIN_JUSTIFICACION',
] as const;
export type LossReason = (typeof LOSS_REASONS)[number];

export const LOSS_REASON_LABELS: Record<LossReason, string> = {
  CONSUMO_INTERNO: 'Consumo interno',
  ROBO: 'Robo / Faltante',
  MERMA_VENCIMIENTO: 'Merma / Vencido',
  SIN_JUSTIFICACION: 'Perdida sin justificacion',
};

export const DEFAULT_TIMEZONE = 'America/Lima';

export const ROLE_LABELS: Record<RoleName, string> = {
  admin: 'Administradora',
  jefe_tienda: 'Jefe de Tienda',
  vendedor: 'Vendedor / Caja',
};

export function canManageCatalog(role: string): boolean {
  return role === 'admin' || role === 'jefe_tienda';
}

export function canViewCostAndMargin(role: string): boolean {
  return role === 'admin' || role === 'jefe_tienda';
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
