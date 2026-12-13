import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import {
  canApprovePurchases,
  createPurchaseSchema,
  createSupplierSchema,
  reviewPurchaseSchema,
  roundMoney,
  roundQty,
} from '@donde-flor/shared';
import { prisma } from '../lib/prisma';
import { authenticateRequest, requireRole } from '../plugins/auth';

class PurchaseDomainError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function serializePurchase(
  purchase: Prisma.PurchaseGetPayload<{
    include: {
      supplier: true;
      registradoPor: { select: { id: true; username: true; nombreCompleto: true } };
      aprobadoPor: { select: { id: true; username: true; nombreCompleto: true } };
      items: {
        include: {
          product: { include: { unidadStock: true } };
          promotion: true;
        };
      };
    };
  }>,
) {
  return {
    id: purchase.id,
    numeroCompra: purchase.numeroCompra,
    supplierId: purchase.supplierId,
    proveedorNombre: purchase.proveedorNombre,
    numeroDocumento: purchase.numeroDocumento,
    estado: purchase.estado,
    total: Number(purchase.total),
    observacion: purchase.observacion,
    notaRevision: purchase.notaRevision,
    createdAt: purchase.createdAt.toISOString(),
    aprobadoAt: purchase.aprobadoAt ? purchase.aprobadoAt.toISOString() : null,
    registradoPor: purchase.registradoPor,
    aprobadoPor: purchase.aprobadoPor,
    items: purchase.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productoCodigo: item.product.codigoInterno,
      productoNombre: item.product.nombre,
      unidadSimbolo: item.product.unidadStock.simbolo,
      promotionId: item.promotionId,
      promocionNombre: item.promotion?.nombre ?? null,
      cantidad: Number(item.cantidad),
      costoUnitario: Number(item.costoUnitario),
      subtotal: Number(item.subtotal),
    })),
  };
}

export async function purchasesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/suppliers', { preHandler: authenticateRequest }, async (_request, reply) => {
    const suppliers = await prisma.supplier.findMany({
      where: { activo: true },
      orderBy: { nombre: 'asc' },
    });
    return reply.send({ suppliers });
  });

  app.post('/api/suppliers', { preHandler: authenticateRequest }, async (request, reply) => {
    const parsed = createSupplierSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Datos de proveedor invalidos.',
      });
    }

    const supplier = await prisma.supplier.create({
      data: {
        nombre: parsed.data.nombre,
        ruc: parsed.data.ruc,
        telefono: parsed.data.telefono,
        activo: true,
      },
    });
    return reply.code(201).send({ supplier });
  });

  app.get('/api/purchases', { preHandler: authenticateRequest }, async (request, reply) => {
    const query = request.query as { estado?: string };
    const isAdmin = canApprovePurchases(request.authUser!.role);

    const where: Prisma.PurchaseWhereInput = {
      ...(isAdmin ? {} : { registradoPorId: request.authUser!.id }),
      ...(query.estado && ['PENDIENTE', 'APROBADA', 'RECHAZADA'].includes(query.estado)
        ? { estado: query.estado }
        : {}),
    };

    const [purchases, pendingCount] = await Promise.all([
      prisma.purchase.findMany({
        where,
        include: {
          supplier: true,
          registradoPor: { select: { id: true, username: true, nombreCompleto: true } },
          aprobadoPor: { select: { id: true, username: true, nombreCompleto: true } },
          items: {
            include: {
              product: { include: { unidadStock: true } },
              promotion: true,
            },
          },
        },
        orderBy: { id: 'desc' },
        take: 80,
      }),
      prisma.purchase.count({
        where: isAdmin
          ? { estado: 'PENDIENTE' }
          : { estado: 'PENDIENTE', registradoPorId: request.authUser!.id },
      }),
    ]);

    return reply.send({
      purchases: purchases.map(serializePurchase),
      pendingCount,
    });
  });

  app.post('/api/purchases', { preHandler: authenticateRequest }, async (request, reply) => {
    const parsed = createPurchaseSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Datos de compra invalidos.',
      });
    }

    const input = parsed.data;
    const isAdmin = canApprovePurchases(request.authUser!.role);

    try {
      const created = await prisma.$transaction(async (tx) => {
        const directProductIds = input.items
          .filter((i) => i.productId)
          .map((i) => i.productId as number);
        const promoIds = input.items
          .filter((i) => i.promotionId)
          .map((i) => i.promotionId as number);

        const promos = promoIds.length
          ? await tx.promotion.findMany({
              where: { id: { in: promoIds } },
              include: { items: true },
            })
          : [];
        const promoMap = new Map(promos.map((p) => [p.id, p]));

        for (const pid of promoIds) {
          if (!promoMap.has(pid)) {
            throw new PurchaseDomainError(404, 'PROMO_NOT_FOUND', 'Combo no encontrado.');
          }
        }

        const allProductIds = new Set<number>(directProductIds);
        for (const promo of promos) {
          for (const comp of promo.items) {
            allProductIds.add(comp.productId);
          }
        }

        const sortedProductIds = Array.from(allProductIds).sort((a, b) => a - b);
        if (sortedProductIds.length === 0) {
          throw new PurchaseDomainError(400, 'EMPTY_PURCHASE', 'No se encontraron productos validos.');
        }

        const products = await tx.product.findMany({
          where: { id: { in: sortedProductIds } },
          orderBy: { id: 'asc' },
        });
        const productMap = new Map(products.map((p) => [p.id, p]));

        // Expandir items (productos directos y combos hacia sus componentes)
        const preparedItems: Array<{
          productId: number;
          promotionId: number | null;
          cantidad: Decimal;
          costoUnitario: Decimal;
          subtotal: Decimal;
        }> = [];
        let totalSum = new Decimal(0);

        for (const line of input.items) {
          if (line.productId) {
            const prod = productMap.get(line.productId);
            if (!prod) {
              throw new PurchaseDomainError(404, 'PRODUCT_NOT_FOUND', 'Producto no encontrado.');
            }
            const qty = new Decimal(roundQty(line.cantidad, prod.permiteDecimal));
            if (qty.lte(0)) {
              throw new PurchaseDomainError(400, 'INVALID_QTY', `Cantidad invalida para ${prod.nombre}.`);
            }
            const unitCost = new Decimal(roundMoney(line.costoUnitario));
            const lineSubtotal = new Decimal(roundMoney(qty.times(unitCost)));
            totalSum = totalSum.plus(lineSubtotal);
            preparedItems.push({
              productId: prod.id,
              promotionId: null,
              cantidad: qty,
              costoUnitario: unitCost,
              subtotal: lineSubtotal,
            });
          } else if (line.promotionId) {
            const promo = promoMap.get(line.promotionId)!;
            const comboQty = new Decimal(roundQty(line.cantidad, false));
            const comboUnitCost = new Decimal(roundMoney(line.costoUnitario));
            const comboSubtotal = new Decimal(roundMoney(comboQty.times(comboUnitCost)));
            totalSum = totalSum.plus(comboSubtotal);

            const totalUnitsInCombo = promo.items.reduce(
              (acc, item) => acc.plus(new Decimal(item.cantidadRequerida)),
              new Decimal(0),
            );
            const fallbackShare = totalUnitsInCombo.gt(0)
              ? comboUnitCost.div(totalUnitsInCombo)
              : new Decimal(0);

            for (const comp of promo.items) {
              const compQty = new Decimal(comp.cantidadRequerida).times(comboQty);
              const compUnitCost = new Decimal(roundMoney(fallbackShare));
              const compSubtotal = new Decimal(roundMoney(compQty.times(compUnitCost)));
              preparedItems.push({
                productId: comp.productId,
                promotionId: promo.id,
                cantidad: compQty,
                costoUnitario: compUnitCost,
                subtotal: compSubtotal,
              });
            }
          }
        }

        // Secuencia atomica CMP-000001
        const seqRows = await tx.$queryRaw<Array<{ ultimo_numero: number }>>`
          INSERT INTO secuencias_comprobante (prefijo, ultimo_numero)
          VALUES ('CMP', 1)
          ON CONFLICT (prefijo) DO UPDATE
            SET ultimo_numero = secuencias_comprobante.ultimo_numero + 1
          RETURNING ultimo_numero
        `;
        const numeroCompra = `CMP-${String(seqRows[0].ultimo_numero).padStart(6, '0')}`;

        const now = new Date();
        const purchase = await tx.purchase.create({
          data: {
            numeroCompra,
            supplierId: input.supplierId ?? null,
            proveedorNombre: input.proveedorNombre,
            numeroDocumento: input.numeroDocumento,
            estado: isAdmin ? 'APROBADA' : 'PENDIENTE',
            total: roundMoney(totalSum).toFixed(2),
            observacion: input.observacion,
            registradoPorId: request.authUser!.id,
            aprobadoPorId: isAdmin ? request.authUser!.id : null,
            aprobadoAt: isAdmin ? now : null,
            items: {
              create: preparedItems.map((item) => ({
                productId: item.productId,
                promotionId: item.promotionId,
                cantidad: item.cantidad.toFixed(3),
                costoUnitario: item.costoUnitario.toFixed(2),
                subtotal: item.subtotal.toFixed(2),
              })),
            },
          },
          include: {
            supplier: true,
            registradoPor: { select: { id: true, username: true, nombreCompleto: true } },
            aprobadoPor: { select: { id: true, username: true, nombreCompleto: true } },
            items: {
              include: {
                product: { include: { unidadStock: true } },
                promotion: true,
              },
            },
          },
        });

        // Agrupar por productId para actualizar inventario
        const deltaByProduct = new Map<number, { qty: Decimal; lastCost: Decimal }>();
        for (const item of preparedItems) {
          const prev = deltaByProduct.get(item.productId);
          deltaByProduct.set(item.productId, {
            qty: (prev?.qty ?? new Decimal(0)).plus(item.cantidad),
            lastCost: item.costoUnitario.gt(0) ? item.costoUnitario : (prev?.lastCost ?? new Decimal(0)),
          });
        }

        for (const [productId, agg] of deltaByProduct.entries()) {
          const prod = await tx.product.findUnique({ where: { id: productId } });
          if (!prod) continue;

          if (isAdmin) {
            const prevStock = new Decimal(prod.stockActual);
            const nextStock = prevStock.plus(agg.qty);
            await tx.product.update({
              where: { id: productId },
              data: {
                stockActual: nextStock.toFixed(3),
                ...(agg.lastCost.gt(0) ? { costoReferencia: agg.lastCost.toFixed(2) } : {}),
              },
            });

            await tx.inventoryMovement.create({
              data: {
                productId,
                tipo: 'ENTRADA_COMPRA',
                cantidadDelta: agg.qty.toFixed(3),
                stockAntes: prevStock.toFixed(3),
                stockDespues: nextStock.toFixed(3),
                referenciaTipo: 'COMPRA',
                referenciaId: purchase.id,
                motivo: `Compra ${numeroCompra} (${input.proveedorNombre}) aprobada directamente`,
                userId: request.authUser!.id,
              },
            });
          } else {
            const nextPending = new Decimal(prod.stockPendienteAprobacion).plus(agg.qty);
            await tx.product.update({
              where: { id: productId },
              data: { stockPendienteAprobacion: nextPending.toFixed(3) },
            });
          }
        }

        return purchase;
      });

      return reply.code(201).send({ purchase: serializePurchase(created) });
    } catch (err) {
      if (err instanceof PurchaseDomainError) {
        return reply.code(err.statusCode).send({ error: err.code, message: err.message });
      }
      throw err;
    }
  });

  app.post(
    '/api/purchases/:id/review',
    { preHandler: [authenticateRequest, requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (!Number.isInteger(id) || id <= 0) {
        return reply.code(400).send({ error: 'INVALID_ID', message: 'ID de compra invalido.' });
      }

      const parsed = reviewPurchaseSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Datos de revision invalidos.',
        });
      }

      const { accion, notaRevision } = parsed.data;

      try {
        const updated = await prisma.$transaction(async (tx) => {
          const purchase = await tx.purchase.findUnique({
            where: { id },
            include: { items: true },
          });

          if (!purchase) {
            throw new PurchaseDomainError(404, 'NOT_FOUND', 'Compra no encontrada.');
          }
          if (purchase.estado !== 'PENDIENTE') {
            throw new PurchaseDomainError(
              409,
              'ALREADY_REVIEWED',
              `La compra ${purchase.numeroCompra} ya fue ${purchase.estado.toLowerCase()}.`,
            );
          }

          const deltaByProduct = new Map<number, { qty: Decimal; lastCost: Decimal }>();
          for (const item of purchase.items) {
            const prev = deltaByProduct.get(item.productId);
            const itemCost = new Decimal(item.costoUnitario);
            deltaByProduct.set(item.productId, {
              qty: (prev?.qty ?? new Decimal(0)).plus(new Decimal(item.cantidad)),
              lastCost: itemCost.gt(0) ? itemCost : (prev?.lastCost ?? new Decimal(0)),
            });
          }

          for (const [productId, agg] of deltaByProduct.entries()) {
            const prod = await tx.product.findUnique({ where: { id: productId } });
            if (!prod) continue;

            const prevPending = new Decimal(prod.stockPendienteAprobacion);
            const nextPending = Decimal.max(new Decimal(0), prevPending.minus(agg.qty));

            if (accion === 'APROBAR') {
              const prevStock = new Decimal(prod.stockActual);
              const nextStock = prevStock.plus(agg.qty);
              await tx.product.update({
                where: { id: productId },
                data: {
                  stockActual: nextStock.toFixed(3),
                  stockPendienteAprobacion: nextPending.toFixed(3),
                  ...(agg.lastCost.gt(0) ? { costoReferencia: agg.lastCost.toFixed(2) } : {}),
                },
              });

              await tx.inventoryMovement.create({
                data: {
                  productId,
                  tipo: 'ENTRADA_COMPRA',
                  cantidadDelta: agg.qty.toFixed(3),
                  stockAntes: prevStock.toFixed(3),
                  stockDespues: nextStock.toFixed(3),
                  referenciaTipo: 'COMPRA',
                  referenciaId: purchase.id,
                  motivo: `Aprobacion compra ${purchase.numeroCompra} (${purchase.proveedorNombre})`,
                  userId: request.authUser!.id,
                },
              });
            } else {
              await tx.product.update({
                where: { id: productId },
                data: {
                  stockPendienteAprobacion: nextPending.toFixed(3),
                },
              });
            }
          }

          return tx.purchase.update({
            where: { id },
            data: {
              estado: accion === 'APROBAR' ? 'APROBADA' : 'RECHAZADA',
              aprobadoPorId: request.authUser!.id,
              aprobadoAt: new Date(),
              notaRevision: notaRevision ?? null,
            },
            include: {
              supplier: true,
              registradoPor: { select: { id: true, username: true, nombreCompleto: true } },
              aprobadoPor: { select: { id: true, username: true, nombreCompleto: true } },
              items: {
                include: {
                  product: { include: { unidadStock: true } },
                  promotion: true,
                },
              },
            },
          });
        });

        return reply.send({ purchase: serializePurchase(updated) });
      } catch (err) {
        if (err instanceof PurchaseDomainError) {
          return reply.code(err.statusCode).send({ error: err.code, message: err.message });
        }
        throw err;
      }
    },
  );
}
