import type { FastifyInstance } from 'fastify';
import Decimal from 'decimal.js';
import {
  canApprovePurchases,
  canManageAlerts,
  formatQty,
  resolveAlertSchema,
} from '@donde-flor/shared';
import { prisma } from '../lib/prisma';
import { authenticateRequest, requireRole } from '../plugins/auth';
import { buildProductTechnicalDetail } from './catalog';

export async function alertsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/notifications', { preHandler: authenticateRequest }, async (request, reply) => {
    const role = request.authUser!.role;
    const isAdmin = canApprovePurchases(role);
    const canSeeAlerts = canManageAlerts(role);

    const [activeProducts, pendingPurchases, openUnderAlert] = await Promise.all([
      prisma.product.findMany({
        where: { activo: true },
        include: { unidadStock: true },
        orderBy: [{ stockActual: 'asc' }, { nombre: 'asc' }],
      }),
      isAdmin
        ? prisma.purchase.findMany({
            where: { estado: 'PENDIENTE' },
            include: {
              registradoPor: { select: { nombreCompleto: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 15,
          })
        : Promise.resolve([]),
      canSeeAlerts
        ? prisma.inventoryAlert.findMany({
            where: { resuelta: false, tipo: 'VENTA_BAJO_ALERTA' },
            include: {
              product: { select: { nombre: true, codigoInterno: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 15,
          })
        : Promise.resolve([]),
    ]);

    const lowStockProducts = activeProducts.filter((p) =>
      new Decimal(p.stockActual).lte(new Decimal(p.stockMinimo)),
    );

    const criticalBannerItems = lowStockProducts.map((p) => {
      const stockNum = Number(p.stockActual);
      const minNum = Number(p.stockMinimo);
      const agotado = stockNum <= 0;
      const detalle = buildProductTechnicalDetail(p);
      const stockFmt = `${formatQty(stockNum, p.permiteDecimal)} ${p.unidadStock.simbolo}`;
      const minFmt = `${formatQty(minNum, p.permiteDecimal)} ${p.unidadStock.simbolo}`;

      return {
        id: `stock-${p.id}`,
        productId: p.id,
        productoNombre: p.nombre,
        stockActual: stockNum,
        stockMinimo: minNum,
        unidadSimbolo: p.unidadStock.simbolo,
        agotado,
        mensaje: agotado
          ? `STOCK AGOTADO DE ${p.nombre.toUpperCase()} (${detalle}): quedan ${stockFmt}`
          : `SE ESTA AGOTANDO EL STOCK DE ${p.nombre.toUpperCase()} (${detalle}): quedan ${stockFmt} (minimo ${minFmt})`,
      };
    });

    const notifications: Array<{
      id: string;
      tipo: 'STOCK_AGOTADO' | 'STOCK_BAJO' | 'COMPRA_PENDIENTE' | 'VENTA_BAJO_ALERTA';
      severidad: 'alta' | 'media';
      titulo: string;
      mensaje: string;
      linkTo: string;
      createdAt: string;
    }> = [];

    for (const item of criticalBannerItems) {
      notifications.push({
        id: item.id,
        tipo: item.agotado ? 'STOCK_AGOTADO' : 'STOCK_BAJO',
        severidad: item.agotado ? 'alta' : 'media',
        titulo: item.agotado ? 'Stock agotado' : 'Stock agotandose',
        mensaje: item.mensaje,
        linkTo: isAdmin ? '/compras' : '/productos',
        createdAt: new Date().toISOString(),
      });
    }

    for (const purchase of pendingPurchases) {
      notifications.push({
        id: `purchase-${purchase.id}`,
        tipo: 'COMPRA_PENDIENTE',
        severidad: 'media',
        titulo: `Compra pendiente ${purchase.numeroCompra}`,
        mensaje: `${purchase.registradoPor.nombreCompleto} registro ingreso de ${purchase.proveedorNombre} esperando aprobacion.`,
        linkTo: '/compras',
        createdAt: purchase.createdAt.toISOString(),
      });
    }

    for (const alert of openUnderAlert) {
      notifications.push({
        id: `alert-${alert.id}`,
        tipo: 'VENTA_BAJO_ALERTA',
        severidad: 'alta',
        titulo: `Conciliar alerta (${alert.product.codigoInterno})`,
        mensaje: alert.mensaje,
        linkTo: '/ventas',
        createdAt: alert.createdAt.toISOString(),
      });
    }

    return reply.send({
      totalCount: notifications.length,
      criticalStockCount: criticalBannerItems.length,
      criticalBannerItems,
      notifications,
    });
  });

  app.get(
    '/api/alerts',
    { preHandler: [authenticateRequest, requireRole(['admin', 'jefe_tienda'])] },
    async (request, reply) => {
      const onlyOpen = (request.query as { onlyOpen?: string }).onlyOpen !== 'false';
      const alerts = await prisma.inventoryAlert.findMany({
        where: onlyOpen ? { resuelta: false } : {},
        include: {
          product: {
            select: {
              id: true,
              codigoInterno: true,
              nombre: true,
              stockActual: true,
              stockPendienteAprobacion: true,
            },
          },
          sale: { select: { id: true, numeroComprobante: true } },
          resueltaPor: { select: { id: true, nombreCompleto: true } },
        },
        orderBy: [{ resuelta: 'asc' }, { id: 'desc' }],
        take: 60,
      });

      return reply.send({
        alerts: alerts.map((a) => ({
          id: a.id,
          tipo: a.tipo,
          mensaje: a.mensaje,
          resuelta: a.resuelta,
          notaResolucion: a.notaResolucion,
          createdAt: a.createdAt.toISOString(),
          resueltaAt: a.resueltaAt ? a.resueltaAt.toISOString() : null,
          product: {
            ...a.product,
            stockActual: Number(a.product.stockActual),
            stockPendienteAprobacion: Number(a.product.stockPendienteAprobacion),
          },
          sale: a.sale,
          resueltaPor: a.resueltaPor,
        })),
      });
    },
  );

  app.post(
    '/api/alerts/:id/resolve',
    { preHandler: [authenticateRequest, requireRole(['admin', 'jefe_tienda'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (!Number.isInteger(id) || id <= 0) {
        return reply.code(400).send({ error: 'INVALID_ID', message: 'ID de alerta invalido.' });
      }

      const parsed = resolveAlertSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Ingresa una nota breve de resolucion.',
        });
      }

      const existing = await prisma.inventoryAlert.findUnique({ where: { id } });
      if (!existing) {
        return reply.code(404).send({ error: 'NOT_FOUND', message: 'Alerta no encontrada.' });
      }

      const updated = await prisma.inventoryAlert.update({
        where: { id },
        data: {
          resuelta: true,
          notaResolucion: parsed.data.notaResolucion,
          resueltaPorId: request.authUser!.id,
          resueltaAt: new Date(),
        },
      });

      return reply.send({ alert: updated });
    },
  );
}
