import type { FastifyInstance } from 'fastify';
import Decimal from 'decimal.js';
import {
  createStockLossSchema,
  DEFAULT_TIMEZONE,
  LOSS_REASON_LABELS,
  PAYMENT_METHOD_LABELS,
  roundMoney,
  roundQty,
  type LossReason,
  type PaymentMethod,
} from '@donde-flor/shared';
import { prisma } from '../lib/prisma';
import { authenticateRequest, requireRole } from '../plugins/auth';

function toLimaDateKey(date: Date): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: DEFAULT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

function formatShortDayLabel(isoDay: string): string {
  const [, month, day] = isoDay.split('-');
  return `${day}/${month}`;
}

export async function analyticsRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/losses',
    { preHandler: authenticateRequest },
    async (_request, reply) => {
      const losses = await prisma.stockLoss.findMany({
        include: {
          product: { include: { unidadStock: true } },
          user: { select: { id: true, username: true, nombreCompleto: true } },
        },
        orderBy: { id: 'desc' },
        take: 100,
      });

      return reply.send({
        losses: losses.map((l) => ({
          id: l.id,
          productId: l.productId,
          productoCodigo: l.product.codigoInterno,
          productoNombre: l.product.nombre,
          unidadSimbolo: l.product.unidadStock.simbolo,
          cantidad: Number(l.cantidad),
          costoUnitario: Number(l.costoUnitario),
          valorPerdida: Number(l.valorPerdida),
          motivoTipo: l.motivoTipo,
          motivoLabel: LOSS_REASON_LABELS[l.motivoTipo as LossReason] ?? l.motivoTipo,
          detalle: l.detalle,
          registradoPor: l.user,
          createdAt: l.createdAt.toISOString(),
        })),
      });
    },
  );

  app.post(
    '/api/losses',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const parsed = createStockLossSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Datos de perdida invalidos.',
        });
      }

      const input = parsed.data;

      const created = await prisma.$transaction(async (tx) => {
        const prod = await tx.product.findUnique({
          where: { id: input.productId },
          include: { unidadStock: true },
        });
        if (!prod) {
          return null;
        }

        const qty = new Decimal(roundQty(input.cantidad, prod.permiteDecimal));
        const unitCost = prod.costoReferencia
          ? new Decimal(prod.costoReferencia)
          : new Decimal(prod.precioVenta);
        const valorPerdida = new Decimal(roundMoney(qty.times(unitCost)));

        const prevStock = new Decimal(prod.stockActual);
        const nextStock = prevStock.minus(qty);

        await tx.product.update({
          where: { id: prod.id },
          data: { stockActual: nextStock.toFixed(3) },
        });

        const loss = await tx.stockLoss.create({
          data: {
            productId: prod.id,
            cantidad: qty.toFixed(3),
            costoUnitario: unitCost.toFixed(2),
            valorPerdida: valorPerdida.toFixed(2),
            motivoTipo: input.motivoTipo,
            detalle: input.detalle,
            userId: request.authUser!.id,
          },
          include: {
            product: { include: { unidadStock: true } },
            user: { select: { id: true, username: true, nombreCompleto: true } },
          },
        });

        await tx.inventoryMovement.create({
          data: {
            productId: prod.id,
            tipo: 'SALIDA_PERDIDA',
            cantidadDelta: qty.negated().toFixed(3),
            stockAntes: prevStock.toFixed(3),
            stockDespues: nextStock.toFixed(3),
            referenciaTipo: 'PERDIDA',
            referenciaId: loss.id,
            motivo: `${LOSS_REASON_LABELS[input.motivoTipo]}: ${input.detalle ?? 'Sin detalle adicional'}`,
            userId: request.authUser!.id,
          },
        });

        return loss;
      });

      if (!created) {
        return reply.code(404).send({ error: 'NOT_FOUND', message: 'Producto no encontrado.' });
      }

      return reply.code(201).send({
        loss: {
          id: created.id,
          productId: created.productId,
          productoCodigo: created.product.codigoInterno,
          productoNombre: created.product.nombre,
          unidadSimbolo: created.product.unidadStock.simbolo,
          cantidad: Number(created.cantidad),
          costoUnitario: Number(created.costoUnitario),
          valorPerdida: Number(created.valorPerdida),
          motivoTipo: created.motivoTipo,
          motivoLabel: LOSS_REASON_LABELS[created.motivoTipo as LossReason] ?? created.motivoTipo,
          detalle: created.detalle,
          registradoPor: created.user,
          createdAt: created.createdAt.toISOString(),
        },
      });
    },
  );

  app.get(
    '/api/analytics/dashboard',
    { preHandler: [authenticateRequest, requireRole(['admin'])] },
    async (request, reply) => {
      const rawDays = Number((request.query as { days?: string }).days ?? 14);
      const days = [7, 14, 30, 90].includes(rawDays) ? rawDays : 14;

      const now = new Date();
      const startDate = new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
      startDate.setHours(0, 0, 0, 0);

      const [sales, approvedPurchases, pendingPurchasesCount, losses, openAlertsCount, products] =
        await Promise.all([
          prisma.sale.findMany({
            where: { serverCreatedAt: { gte: startDate } },
            include: { items: true },
            orderBy: { serverCreatedAt: 'asc' },
          }),
          prisma.purchase.findMany({
            where: { estado: 'APROBADA', createdAt: { gte: startDate } },
            orderBy: { createdAt: 'asc' },
          }),
          prisma.purchase.count({ where: { estado: 'PENDIENTE' } }),
          prisma.stockLoss.findMany({
            where: { createdAt: { gte: startDate } },
            include: { product: true },
            orderBy: { createdAt: 'asc' },
          }),
          prisma.inventoryAlert.count({ where: { resuelta: false } }),
          prisma.product.findMany({
            where: { activo: true },
            select: { id: true, costoReferencia: true },
          }),
        ]);

      const fallbackCostMap = new Map<number, Decimal>(
        products.map((p) => [p.id, p.costoReferencia ? new Decimal(p.costoReferencia) : new Decimal(0)]),
      );

      // Inicializar buckets diarios
      const dayBuckets = new Map<
        string,
        {
          fecha: string;
          label: string;
          ventas: Decimal;
          compras: Decimal;
          perdidas: Decimal;
          costoVentas: Decimal;
          cantidadVentas: number;
        }
      >();

      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
        const key = toLimaDateKey(d);
        if (!dayBuckets.has(key)) {
          dayBuckets.set(key, {
            fecha: key,
            label: formatShortDayLabel(key),
            ventas: new Decimal(0),
            compras: new Decimal(0),
            perdidas: new Decimal(0),
            costoVentas: new Decimal(0),
            cantidadVentas: 0,
          });
        }
      }

      let totalVentas = new Decimal(0);
      let costoMercaderiaVendida = new Decimal(0);
      const paymentMap = new Map<string, { monto: Decimal; cantidad: number }>();
      const topProductsMap = new Map<string, { nombre: string; cantidad: Decimal; monto: Decimal }>();

      for (const sale of sales) {
        const saleTotal = new Decimal(sale.total);
        totalVentas = totalVentas.plus(saleTotal);

        const dayKey = toLimaDateKey(sale.serverCreatedAt);
        const bucket = dayBuckets.get(dayKey);

        let saleCost = new Decimal(0);
        for (const item of sale.items) {
          const itemQty = new Decimal(item.cantidad);
          const unitCost = item.costoUnitarioSnapshot
            ? new Decimal(item.costoUnitarioSnapshot)
            : item.productId
              ? (fallbackCostMap.get(item.productId) ?? new Decimal(0))
              : new Decimal(0);
          saleCost = saleCost.plus(itemQty.times(unitCost));

          const prevProd = topProductsMap.get(item.nombreSnapshot);
          topProductsMap.set(item.nombreSnapshot, {
            nombre: item.nombreSnapshot,
            cantidad: (prevProd?.cantidad ?? new Decimal(0)).plus(itemQty),
            monto: (prevProd?.monto ?? new Decimal(0)).plus(new Decimal(item.subtotal)),
          });
        }

        costoMercaderiaVendida = costoMercaderiaVendida.plus(saleCost);

        if (bucket) {
          bucket.ventas = bucket.ventas.plus(saleTotal);
          bucket.costoVentas = bucket.costoVentas.plus(saleCost);
          bucket.cantidadVentas += 1;
        }

        const prevPay = paymentMap.get(sale.metodoPago);
        paymentMap.set(sale.metodoPago, {
          monto: (prevPay?.monto ?? new Decimal(0)).plus(saleTotal),
          cantidad: (prevPay?.cantidad ?? 0) + 1,
        });
      }

      let totalCompras = new Decimal(0);
      for (const purchase of approvedPurchases) {
        const pTotal = new Decimal(purchase.total);
        totalCompras = totalCompras.plus(pTotal);
        const dayKey = toLimaDateKey(purchase.createdAt);
        const bucket = dayBuckets.get(dayKey);
        if (bucket) {
          bucket.compras = bucket.compras.plus(pTotal);
        }
      }

      let totalPerdidas = new Decimal(0);
      const lossReasonMap = new Map<string, { monto: Decimal; cantidad: number }>();
      for (const loss of losses) {
        const lVal = new Decimal(loss.valorPerdida);
        totalPerdidas = totalPerdidas.plus(lVal);
        const dayKey = toLimaDateKey(loss.createdAt);
        const bucket = dayBuckets.get(dayKey);
        if (bucket) {
          bucket.perdidas = bucket.perdidas.plus(lVal);
        }

        const prevReason = lossReasonMap.get(loss.motivoTipo);
        lossReasonMap.set(loss.motivoTipo, {
          monto: (prevReason?.monto ?? new Decimal(0)).plus(lVal),
          cantidad: (prevReason?.cantidad ?? 0) + 1,
        });
      }

      const cantidadVentas = sales.length;
      const ticketPromedio =
        cantidadVentas > 0 ? roundMoney(totalVentas.div(cantidadVentas)) : 0;
      const gananciaBruta = totalVentas.minus(costoMercaderiaVendida);
      const gananciaNeta = gananciaBruta.minus(totalPerdidas);
      const margenPorcentaje = totalVentas.gt(0)
        ? Number(gananciaNeta.div(totalVentas).times(100).toFixed(1))
        : 0;

      const seriesDiaria = Array.from(dayBuckets.values()).map((b) => {
        const gananciaDia = b.ventas.minus(b.costoVentas).minus(b.perdidas);
        return {
          fecha: b.fecha,
          label: b.label,
          ventas: roundMoney(b.ventas),
          compras: roundMoney(b.compras),
          perdidas: roundMoney(b.perdidas),
          ganancia: roundMoney(gananciaDia),
          cantidadVentas: b.cantidadVentas,
        };
      });

      const ventasPorMetodo = Array.from(paymentMap.entries()).map(([metodo, agg]) => ({
        metodo,
        label: PAYMENT_METHOD_LABELS[metodo as PaymentMethod] ?? metodo,
        monto: roundMoney(agg.monto),
        cantidad: agg.cantidad,
      }));

      const perdidasPorMotivo = Array.from(lossReasonMap.entries()).map(([motivo, agg]) => ({
        motivo,
        label: LOSS_REASON_LABELS[motivo as LossReason] ?? motivo,
        monto: roundMoney(agg.monto),
        cantidad: agg.cantidad,
      }));

      const topProductos = Array.from(topProductsMap.values())
        .sort((a, b) => b.monto.comparedTo(a.monto))
        .slice(0, 6)
        .map((p) => ({
          nombre: p.nombre,
          cantidad: Number(p.cantidad.toFixed(2)),
          monto: roundMoney(p.monto),
        }));

      return reply.send({
        days,
        kpis: {
          totalVentas: roundMoney(totalVentas),
          cantidadVentas,
          ticketPromedio,
          totalCompras: roundMoney(totalCompras),
          comprasPendientes: pendingPurchasesCount,
          totalPerdidas: roundMoney(totalPerdidas),
          cantidadPerdidas: losses.length,
          costoMercaderiaVendida: roundMoney(costoMercaderiaVendida),
          gananciaBruta: roundMoney(gananciaBruta),
          gananciaNeta: roundMoney(gananciaNeta),
          margenPorcentaje,
          alertasActivas: openAlertsCount,
        },
        seriesDiaria,
        ventasPorMetodo,
        perdidasPorMotivo,
        topProductos,
      });
    },
  );
}
