import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import {
  canViewCostAndMargin,
  createSaleSchema,
  roundMoney,
  roundQty,
} from '@donde-flor/shared';
import { prisma } from '../lib/prisma';
import { authenticateRequest } from '../plugins/auth';
import { buildProductTechnicalDetail } from './catalog';

interface LockedProductRow {
  id: number;
  codigoInterno: string;
  nombre: string;
  variante: string | null;
  presentacion: string | null;
  contenidoNeto: string | null;
  unidadContenido: string | null;
  precioVenta: string;
  costoReferencia: string | null;
  stockActual: string;
  stockMinimo: string;
  stockPendienteAprobacion: string;
  permiteDecimal: boolean;
  activo: boolean;
  unidadSimbolo: string;
}

class SaleDomainError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

function serializeSale(
  sale: Prisma.SaleGetPayload<{
    include: {
      user: { select: { id: true; username: true; nombreCompleto: true } };
      items: true;
    };
  }>,
) {
  return {
    id: sale.id,
    idempotencyKey: sale.idempotencyKey,
    numeroComprobante: sale.numeroComprobante,
    terminalPrefijo: sale.terminalPrefijo,
    clienteNombre: sale.clienteNombre,
    estado: sale.estado,
    metodoPago: sale.metodoPago,
    subtotal: Number(sale.subtotal),
    igv: Number(sale.igv),
    total: Number(sale.total),
    efectivoRecibido: Number(sale.efectivoRecibido),
    vuelto: Number(sale.vuelto),
    tieneAlertaStock: sale.tieneAlertaStock,
    notaAlerta: sale.notaAlerta,
    origen: sale.origen,
    deviceCreatedAt: sale.deviceCreatedAt.toISOString(),
    serverCreatedAt: sale.serverCreatedAt.toISOString(),
    cajero: sale.user,
    items: sale.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      promotionId: item.promotionId,
      codigoSnapshot: item.codigoSnapshot,
      nombreSnapshot: item.nombreSnapshot,
      detalleSnapshot: item.detalleSnapshot,
      unidadSnapshot: item.unidadSnapshot,
      cantidad: Number(item.cantidad),
      precioUnitario: Number(item.precioUnitario),
      subtotal: Number(item.subtotal),
      ventaBajoAlerta: item.ventaBajoAlerta,
    })),
  };
}

export async function salesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/sales', { preHandler: authenticateRequest }, async (request, reply) => {
    const canSeeAll = canViewCostAndMargin(request.authUser!.role);
    const sales = await prisma.sale.findMany({
      where: canSeeAll ? {} : { userId: request.authUser!.id },
      include: {
        user: { select: { id: true, username: true, nombreCompleto: true } },
        items: true,
      },
      orderBy: { id: 'desc' },
      take: 60,
    });

    return reply.send({
      sales: sales.map(serializeSale),
    });
  });

  app.get('/api/sales/:id', { preHandler: authenticateRequest }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) {
      return reply.code(400).send({ error: 'INVALID_ID', message: 'ID de venta invalido.' });
    }

    const sale = await prisma.sale.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, username: true, nombreCompleto: true } },
        items: true,
      },
    });

    if (!sale) {
      return reply.code(404).send({ error: 'NOT_FOUND', message: 'Boleta no encontrada.' });
    }

    const canSeeAll = canViewCostAndMargin(request.authUser!.role);
    if (!canSeeAll && sale.userId !== request.authUser!.id) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Acceso denegado a esta boleta.' });
    }

    return reply.send({ sale: serializeSale(sale) });
  });

  app.post('/api/sales', { preHandler: authenticateRequest }, async (request, reply) => {
    const parsed = createSaleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Datos de venta invalidos.',
      });
    }

    const input = parsed.data;

    // 1) Idempotencia (#15 Doble Envio)
    const existingSale = await prisma.sale.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: {
        user: { select: { id: true, username: true, nombreCompleto: true } },
        items: true,
      },
    });
    if (existingSale) {
      return reply.send({
        sale: serializeSale(existingSale),
        idempotentReplay: true,
      });
    }

    try {
      const createdSale = await prisma.$transaction(async (tx) => {
        const storeConfig = await tx.storeConfig.findUnique({ where: { id: 1 } });
        const allowAlertSale = storeConfig?.permitirVentaConAlertaStock ?? true;

        const directProductIds = input.items
          .filter((i) => i.productId)
          .map((i) => i.productId as number);
        const promoIds = input.items
          .filter((i) => i.promotionId)
          .map((i) => i.promotionId as number);

        const promos = promoIds.length
          ? await tx.promotion.findMany({
              where: { id: { in: promoIds }, activo: true },
              include: { items: true },
            })
          : [];

        const promoMap = new Map(promos.map((p) => [p.id, p]));
        for (const pid of promoIds) {
          if (!promoMap.has(pid)) {
            throw new SaleDomainError(404, 'PROMO_NOT_FOUND', 'Promocion no encontrada o inactiva.');
          }
        }

        const allProductIdsSet = new Set<number>(directProductIds);
        for (const promo of promos) {
          for (const comp of promo.items) {
            allProductIdsSet.add(comp.productId);
          }
        }

        const sortedProductIds = Array.from(allProductIdsSet).sort((a, b) => a - b);
        if (sortedProductIds.length === 0) {
          throw new SaleDomainError(400, 'EMPTY_SALE', 'No se encontraron productos validos.');
        }

        // 2) Bloqueo pesimista ordenado en PostgreSQL para evitar carreras entre PC 1 y PC 2
        const lockedRows = await tx.$queryRaw<LockedProductRow[]>`
          SELECT
            p.id,
            p.codigo_interno AS "codigoInterno",
            p.nombre,
            p.variante,
            p.presentacion,
            p.contenido_neto::text AS "contenidoNeto",
            p.unidad_contenido AS "unidadContenido",
            p.precio_venta::text AS "precioVenta",
            p.costo_referencia::text AS "costoReferencia",
            p.stock_actual::text AS "stockActual",
            p.stock_minimo::text AS "stockMinimo",
            p.stock_pendiente_aprobacion::text AS "stockPendienteAprobacion",
            p.permite_decimal AS "permiteDecimal",
            p.activo,
            u.simbolo AS "unidadSimbolo"
          FROM productos p
          JOIN unidades_medida u ON u.id = p.unidad_stock_id
          WHERE p.id IN (${Prisma.join(sortedProductIds)})
          ORDER BY p.id ASC
          FOR UPDATE OF p
        `;

        const productMap = new Map(lockedRows.map((row) => [row.id, row]));

        // 3) Calcular demanda total fisica por producto y lineas de boleta en Decimal exacto
        const requiredByProduct = new Map<number, Decimal>();
        const preparedLines: Array<{
          productId: number | null;
          promotionId: number | null;
          codigoSnapshot: string;
          nombreSnapshot: string;
          detalleSnapshot: string | null;
          unidadSnapshot: string;
          cantidad: Decimal;
          precioUnitario: Decimal;
          costoUnitarioSnapshot: Decimal | null;
          subtotal: Decimal;
          affectedProductIds: number[];
        }> = [];

        let subtotalSum = new Decimal(0);

        for (const line of input.items) {
          if (line.productId) {
            const prod = productMap.get(line.productId);
            if (!prod || !prod.activo) {
              throw new SaleDomainError(
                404,
                'PRODUCT_NOT_FOUND',
                'Uno de los productos ya no esta activo en el catalogo.',
              );
            }

            const qty = new Decimal(roundQty(line.cantidad, prod.permiteDecimal));
            if (qty.lte(0)) {
              throw new SaleDomainError(400, 'INVALID_QTY', `Cantidad invalida para ${prod.nombre}.`);
            }
            if (!prod.permiteDecimal && !new Decimal(line.cantidad).isInteger()) {
              throw new SaleDomainError(
                400,
                'INTEGER_QTY_REQUIRED',
                `${prod.nombre} solo admite cantidades enteras.`,
              );
            }

            const unitPrice = new Decimal(prod.precioVenta);
            const lineSubtotal = new Decimal(roundMoney(qty.times(unitPrice)));
            subtotalSum = subtotalSum.plus(lineSubtotal);

            requiredByProduct.set(
              prod.id,
              (requiredByProduct.get(prod.id) ?? new Decimal(0)).plus(qty),
            );

            const detalleComercial = buildProductTechnicalDetail(prod);
            preparedLines.push({
              productId: prod.id,
              promotionId: null,
              codigoSnapshot: prod.codigoInterno,
              nombreSnapshot: prod.nombre,
              detalleSnapshot: detalleComercial,
              unidadSnapshot: prod.unidadSimbolo,
              cantidad: qty,
              precioUnitario: unitPrice,
              costoUnitarioSnapshot: prod.costoReferencia ? new Decimal(prod.costoReferencia) : null,
              subtotal: lineSubtotal,
              affectedProductIds: [prod.id],
            });
          } else if (line.promotionId) {
            const promo = promoMap.get(line.promotionId)!;
            const qty = new Decimal(roundQty(line.cantidad, false));
            if (qty.lte(0) || !new Decimal(line.cantidad).isInteger()) {
              throw new SaleDomainError(
                400,
                'INTEGER_QTY_REQUIRED',
                `La promocion ${promo.nombre} se vende en cantidades enteras.`,
              );
            }

            const unitPrice = new Decimal(promo.precioPromo);
            const lineSubtotal = new Decimal(roundMoney(qty.times(unitPrice)));
            subtotalSum = subtotalSum.plus(lineSubtotal);

            const affectedIds: number[] = [];
            let comboUnitCost = new Decimal(0);
            for (const comp of promo.items) {
              const compProd = productMap.get(comp.productId);
              if (!compProd || !compProd.activo) {
                throw new SaleDomainError(
                  409,
                  'COMBO_COMPONENT_INACTIVE',
                  `Un componente de la promocion ${promo.nombre} esta inactivo.`,
                );
              }
              const compReq = new Decimal(comp.cantidadRequerida);
              const totalCompQty = compReq.times(qty);
              requiredByProduct.set(
                comp.productId,
                (requiredByProduct.get(comp.productId) ?? new Decimal(0)).plus(totalCompQty),
              );
              if (compProd.costoReferencia) {
                comboUnitCost = comboUnitCost.plus(new Decimal(compProd.costoReferencia).times(compReq));
              }
              affectedIds.push(comp.productId);
            }

            preparedLines.push({
              productId: null,
              promotionId: promo.id,
              codigoSnapshot: promo.codigo,
              nombreSnapshot: promo.nombre,
              detalleSnapshot: `Combo ${promo.codigo}`,
              unidadSnapshot: 'combo',
              cantidad: qty,
              precioUnitario: unitPrice,
              costoUnitarioSnapshot: comboUnitCost.gt(0) ? new Decimal(roundMoney(comboUnitCost)) : null,
              subtotal: lineSubtotal,
              affectedProductIds: affectedIds,
            });
          }
        }

        const total = new Decimal(roundMoney(subtotalSum));
        const isCash = input.metodoPago === 'EFECTIVO';
        const efectivoRecibido = isCash ? new Decimal(roundMoney(input.efectivoRecibido)) : total;

        if (isCash && efectivoRecibido.lt(total)) {
          throw new SaleDomainError(
            400,
            'INSUFFICIENT_CASH',
            `El efectivo recibido (${efectivoRecibido.toFixed(2)}) es menor al total (${total.toFixed(2)}). Todas las ventas son al contado.`,
          );
        }

        const vuelto = isCash ? new Decimal(roundMoney(efectivoRecibido.minus(total))) : new Decimal(0);

        // 4) Validar disponibilidad real frente a politicas de concurrencia y venta bajo alerta
        const shortages: Array<{
          productId: number;
          codigoInterno: string;
          nombre: string;
          unidadSimbolo: string;
          stockActual: number;
          stockPendienteAprobacion: number;
          solicitado: number;
        }> = [];
        const shortageIds = new Set<number>();

        for (const [productId, reqQty] of requiredByProduct.entries()) {
          const prod = productMap.get(productId)!;
          const currentStock = new Decimal(prod.stockActual);
          if (currentStock.lt(reqQty)) {
            shortageIds.add(productId);
            shortages.push({
              productId,
              codigoInterno: prod.codigoInterno,
              nombre: prod.nombre,
              unidadSimbolo: prod.unidadSimbolo,
              stockActual: currentStock.toNumber(),
              stockPendienteAprobacion: new Decimal(prod.stockPendienteAprobacion).toNumber(),
              solicitado: reqQty.toNumber(),
            });
          }
        }

        if (shortages.length > 0 && (!input.confirmarBajoAlerta || !allowAlertSale)) {
          throw new SaleDomainError(
            409,
            'INSUFFICIENT_STOCK',
            'Stock insuficiente en uno o mas productos. Verifica fisicamente o confirma venta bajo alerta.',
            { shortages },
          );
        }

        const tieneAlertaStock = shortages.length > 0;
        const notaAlerta = tieneAlertaStock
          ? shortages
              .map((s) =>
                s.stockPendienteAprobacion > 0
                  ? `${s.nombre} (disp: ${s.stockActual}, en recepcion: +${s.stockPendienteAprobacion})`
                  : `${s.nombre} (disp: ${s.stockActual}, vend: ${s.solicitado})`,
              )
              .join(' | ')
          : null;

        // 5) Secuencia atomica por prefijo terminal (PC1-000001, PC2-000001)
        const seqRows = await tx.$queryRaw<Array<{ ultimo_numero: number }>>`
          INSERT INTO secuencias_comprobante (prefijo, ultimo_numero)
          VALUES (${input.terminalPrefijo}, 1)
          ON CONFLICT (prefijo) DO UPDATE
            SET ultimo_numero = secuencias_comprobante.ultimo_numero + 1
          RETURNING ultimo_numero
        `;
        const nextNum = seqRows[0].ultimo_numero;
        const numeroComprobante = `${input.terminalPrefijo}-${String(nextNum).padStart(6, '0')}`;

        // 6) Crear Orden y Detalles
        const sale = await tx.sale.create({
          data: {
            idempotencyKey: input.idempotencyKey,
            numeroComprobante,
            terminalPrefijo: input.terminalPrefijo,
            localSeq: input.localSeq ?? null,
            userId: request.authUser!.id,
            clienteNombre: input.clienteNombre,
            estado: 'COMPLETADA',
            metodoPago: input.metodoPago,
            subtotal: total.toFixed(2),
            igv: '0.00',
            total: total.toFixed(2),
            efectivoRecibido: efectivoRecibido.toFixed(2),
            vuelto: vuelto.toFixed(2),
            tieneAlertaStock,
            notaAlerta: notaAlerta ? notaAlerta.slice(0, 255) : null,
            origen: input.origen ?? 'POS_WEB',
            ...(input.deviceCreatedAt ? { deviceCreatedAt: new Date(input.deviceCreatedAt) } : {}),
            items: {
              create: preparedLines.map((l) => ({
                productId: l.productId,
                promotionId: l.promotionId,
                codigoSnapshot: l.codigoSnapshot,
                nombreSnapshot: l.nombreSnapshot,
                detalleSnapshot: l.detalleSnapshot,
                unidadSnapshot: l.unidadSnapshot,
                cantidad: l.cantidad.toFixed(3),
                precioUnitario: l.precioUnitario.toFixed(2),
                costoUnitarioSnapshot: l.costoUnitarioSnapshot
                  ? l.costoUnitarioSnapshot.toFixed(2)
                  : null,
                subtotal: l.subtotal.toFixed(2),
                ventaBajoAlerta: l.affectedProductIds.some((id) => shortageIds.has(id)),
              })),
            },
          },
          include: {
            user: { select: { id: true, username: true, nombreCompleto: true } },
            items: true,
          },
        });

        // 7) Actualizar stock, registrar Kardex y emitir alertas automaticas
        for (const [productId, reqQty] of requiredByProduct.entries()) {
          const prod = productMap.get(productId)!;
          const prevStock = new Decimal(prod.stockActual);
          const nextStock = prevStock.minus(reqQty);
          const minStock = new Decimal(prod.stockMinimo);
          const pending = new Decimal(prod.stockPendienteAprobacion);

          await tx.product.update({
            where: { id: productId },
            data: { stockActual: nextStock.toFixed(3) },
          });

          await tx.inventoryMovement.create({
            data: {
              productId,
              tipo: 'SALIDA_VENTA',
              cantidadDelta: reqQty.negated().toFixed(3),
              stockAntes: prevStock.toFixed(3),
              stockDespues: nextStock.toFixed(3),
              referenciaTipo: 'VENTA',
              referenciaId: sale.id,
              motivo: shortageIds.has(productId)
                ? `Venta ${numeroComprobante} confirmada bajo alerta de stock`
                : `Venta ${numeroComprobante}`,
              userId: request.authUser!.id,
            },
          });

          if (shortageIds.has(productId)) {
            await tx.inventoryAlert.create({
              data: {
                tipo: 'VENTA_BAJO_ALERTA',
                productId,
                saleId: sale.id,
                mensaje:
                  pending.gt(0)
                    ? `Boleta ${numeroComprobante}: venta de ${reqQty.toFixed(3)} ${prod.unidadSimbolo} con stock ${prevStock.toFixed(3)} y +${pending.toFixed(3)} pendiente de aprobacion.`
                    : `Boleta ${numeroComprobante}: venta de ${reqQty.toFixed(3)} ${prod.unidadSimbolo} con stock previo ${prevStock.toFixed(3)} (requiere regularizacion).`,
              },
            });
          } else if (nextStock.lte(minStock)) {
            await tx.inventoryAlert.create({
              data: {
                tipo: 'STOCK_MINIMO',
                productId,
                saleId: sale.id,
                mensaje: `Stock bajo en ${prod.nombre}: quedo en ${nextStock.toFixed(3)} ${prod.unidadSimbolo} (minimo ${minStock.toFixed(3)}).`,
              },
            });
          }
        }

        return sale;
      });

      return reply.code(201).send({
        sale: serializeSale(createdSale),
        idempotentReplay: false,
      });
    } catch (err) {
      if (err instanceof SaleDomainError) {
        return reply.code(err.statusCode).send({
          error: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        });
      }
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const replayed = await prisma.sale.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: {
            user: { select: { id: true, username: true, nombreCompleto: true } },
            items: true,
          },
        });
        if (replayed) {
          return reply.send({ sale: serializeSale(replayed), idempotentReplay: true });
        }
      }
      throw err;
    }
  });
}
