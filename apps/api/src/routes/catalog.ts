import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import {
  canViewCostAndMargin,
  productInputSchema,
  roundMoney,
  roundQty,
} from '@donde-flor/shared';
import Decimal from 'decimal.js';
import { prisma } from '../lib/prisma';
import { authenticateRequest, requireRole } from '../plugins/auth';
import {
  deleteUploadedProductImage,
  getExtensionForImageMime,
  saveProductImage,
} from '../lib/uploads';

const PRODUCT_INCLUDE = {
  categoria: true,
  unidadStock: true,
  images: {
    orderBy: [{ esPrincipal: 'desc' as const }, { orden: 'asc' as const }, { id: 'asc' as const }],
  },
};

type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof PRODUCT_INCLUDE }>;

export function buildProductTechnicalDetail(p: {
  presentacion: string | null;
  contenidoNeto: Prisma.Decimal | string | number | null;
  unidadContenido: string | null;
  variante: string | null;
  codigoInterno: string;
}): string {
  const parts: string[] = [];
  if (p.presentacion) parts.push(p.presentacion);
  if (p.contenidoNeto !== null && p.contenidoNeto !== undefined && p.unidadContenido) {
    const cleanNum = Number(p.contenidoNeto);
    if (Number.isFinite(cleanNum) && cleanNum > 0) {
      parts.push(`${cleanNum}${p.unidadContenido}`);
    }
  }
  if (p.variante) parts.push(p.variante);
  return parts.length > 0 ? parts.join(' · ') : p.codigoInterno;
}

function serializeProduct(p: ProductWithRelations, includeCost: boolean) {
  const primaryImg = p.images.find((img) => img.esPrincipal) ?? p.images[0] ?? null;

  return {
    id: p.id,
    codigoInterno: p.codigoInterno,
    codigoBarras: p.codigoBarras,
    nombre: p.nombre,
    presentacion: p.presentacion,
    contenidoNeto: p.contenidoNeto ? Number(p.contenidoNeto) : null,
    unidadContenido: p.unidadContenido,
    variante: p.variante,
    detalleComercial: buildProductTechnicalDetail(p),
    categoriaId: p.categoriaId,
    categoriaNombre: p.categoria.nombre,
    unidadStockId: p.unidadStockId,
    unidadStockCodigo: p.unidadStock.codigo,
    unidadStockSimbolo: p.unidadStock.simbolo,
    permiteDecimal: p.permiteDecimal,
    permiteVentaPorMonto: p.permiteVentaPorMonto,
    precioVenta: Number(p.precioVenta),
    costoReferencia: includeCost && p.costoReferencia !== null ? Number(p.costoReferencia) : null,
    stockActual: Number(p.stockActual),
    stockMinimo: Number(p.stockMinimo),
    stockPendienteAprobacion: Number(p.stockPendienteAprobacion),
    tipoAfectacionIgv: p.tipoAfectacionIgv,
    visibleEcommerce: p.visibleEcommerce,
    imagenPrincipalUrl: primaryImg?.url ?? p.imagenUrl ?? null,
    images: p.images.map((img) => ({
      id: img.id,
      url: img.url,
      orden: img.orden,
      esPrincipal: img.esPrincipal,
      altText: img.altText,
    })),
    activo: p.activo,
    updatedAt: p.updatedAt.toISOString(),
  };
}

async function generateNextProductCode(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ max_num: number | null }>>`
    SELECT MAX(CAST(SUBSTRING(codigo_interno FROM 2) AS INTEGER)) AS max_num
    FROM productos
    WHERE codigo_interno ~ '^p[0-9]+$'
  `;
  const next = (rows[0]?.max_num ?? 0) + 1;
  return `p${String(next).padStart(5, '0')}`;
}

export async function catalogRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/catalog/bootstrap', { preHandler: authenticateRequest }, async (_request, reply) => {
    const [categories, units, promotions, storeConfig] = await Promise.all([
      prisma.category.findMany({ where: { activo: true }, orderBy: { nombre: 'asc' } }),
      prisma.unitOfMeasure.findMany({ orderBy: { id: 'asc' } }),
      prisma.promotion.findMany({
        where: { activo: true },
        include: {
          items: {
            include: {
              product: {
                include: { unidadStock: true },
              },
            },
          },
        },
        orderBy: { id: 'asc' },
      }),
      prisma.storeConfig.findUnique({ where: { id: 1 } }),
    ]);

    return reply.send({
      categories,
      units,
      storeConfig,
      promotions: promotions.map((promo) => ({
        id: promo.id,
        codigo: promo.codigo,
        nombre: promo.nombre,
        precioPromo: Number(promo.precioPromo),
        items: promo.items.map((item) => ({
          productId: item.productId,
          nombre: item.product.nombre,
          unidadSimbolo: item.product.unidadStock.simbolo,
          cantidadRequerida: Number(item.cantidadRequerida),
          stockActual: Number(item.product.stockActual),
        })),
      })),
    });
  });

  app.get('/api/products', { preHandler: authenticateRequest }, async (request, reply) => {
    const query = request.query as {
      q?: string;
      categoriaId?: string;
      onlyLowStock?: string;
      includeInactive?: string;
    };

    const userRole = request.authUser!.role;
    const includeCost = canViewCostAndMargin(userRole);
    const includeInactive = query.includeInactive === 'true' && includeCost;

    const where: Prisma.ProductWhereInput = {
      ...(includeInactive ? {} : { activo: true }),
      ...(query.categoriaId ? { categoriaId: Number(query.categoriaId) } : {}),
    };

    const search = query.q?.trim();
    if (search) {
      where.OR = [
        { codigoInterno: { contains: search, mode: 'insensitive' } },
        { codigoBarras: { contains: search, mode: 'insensitive' } },
        { nombre: { contains: search, mode: 'insensitive' } },
        { variante: { contains: search, mode: 'insensitive' } },
        { presentacion: { contains: search, mode: 'insensitive' } },
      ];
    }

    const rows = await prisma.product.findMany({
      where,
      include: PRODUCT_INCLUDE,
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
    });

    const filtered =
      query.onlyLowStock === 'true'
        ? rows.filter((r) => new Decimal(r.stockActual).lte(new Decimal(r.stockMinimo)))
        : rows;

    return reply.send({
      products: filtered.map((p) => serializeProduct(p, includeCost)),
    });
  });

  app.post(
    '/api/products',
    { preHandler: [authenticateRequest, requireRole(['admin', 'jefe_tienda'])] },
    async (request, reply) => {
      const parsed = productInputSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Datos del producto invalidos.',
        });
      }

      const data = parsed.data;
      const includeCost = canViewCostAndMargin(request.authUser!.role);

      try {
        const created = await prisma.$transaction(async (tx) => {
          const initialStock = roundQty(data.stockActual, data.permiteDecimal);
          const resolvedCode = data.codigoInterno ?? (await generateNextProductCode(tx));

          const product = await tx.product.create({
            data: {
              codigoInterno: resolvedCode,
              codigoBarras: data.codigoBarras,
              nombre: data.nombre,
              presentacion: data.presentacion,
              contenidoNeto:
                data.contenidoNeto !== null && data.contenidoNeto !== undefined
                  ? String(data.contenidoNeto)
                  : null,
              unidadContenido: data.unidadContenido,
              variante: data.variante,
              categoriaId: data.categoriaId,
              unidadStockId: data.unidadStockId,
              permiteDecimal: data.permiteDecimal,
              permiteVentaPorMonto: data.permiteVentaPorMonto,
              precioVenta: roundMoney(data.precioVenta).toFixed(2),
              costoReferencia:
                data.costoReferencia !== null && data.costoReferencia !== undefined
                  ? roundMoney(data.costoReferencia).toFixed(2)
                  : null,
              stockActual: String(initialStock),
              stockMinimo: String(roundQty(data.stockMinimo, data.permiteDecimal)),
              stockPendienteAprobacion: String(
                roundQty(data.stockPendienteAprobacion, data.permiteDecimal),
              ),
              tipoAfectacionIgv: data.tipoAfectacionIgv,
              visibleEcommerce: data.visibleEcommerce,
              activo: data.activo,
            },
            include: PRODUCT_INCLUDE,
          });

          if (initialStock !== 0) {
            await tx.inventoryMovement.create({
              data: {
                productId: product.id,
                tipo: 'ENTRADA_INICIAL',
                cantidadDelta: String(initialStock),
                stockAntes: '0',
                stockDespues: String(initialStock),
                motivo: 'Stock inicial al crear producto',
                userId: request.authUser!.id,
              },
            });
          }

          return product;
        });

        return reply.code(201).send({
          product: serializeProduct(created, includeCost),
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          return reply.code(409).send({
            error: 'DUPLICATE_CODE',
            message: 'Ya existe un producto con ese codigo interno o codigo de barras.',
          });
        }
        throw err;
      }
    },
  );

  app.put(
    '/api/products/:id',
    { preHandler: [authenticateRequest, requireRole(['admin', 'jefe_tienda'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      if (!Number.isInteger(id) || id <= 0) {
        return reply.code(400).send({ error: 'INVALID_ID', message: 'ID de producto invalido.' });
      }

      const parsed = productInputSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Datos del producto invalidos.',
        });
      }

      const data = parsed.data;
      const includeCost = canViewCostAndMargin(request.authUser!.role);

      try {
        const updated = await prisma.$transaction(async (tx) => {
          const existing = await tx.product.findUnique({ where: { id } });
          if (!existing) {
            return null;
          }

          const prevStock = new Decimal(existing.stockActual);
          const nextStock = new Decimal(roundQty(data.stockActual, data.permiteDecimal));
          const delta = nextStock.minus(prevStock);

          const product = await tx.product.update({
            where: { id },
            data: {
              codigoInterno: data.codigoInterno ?? existing.codigoInterno,
              codigoBarras: data.codigoBarras,
              nombre: data.nombre,
              presentacion: data.presentacion,
              contenidoNeto:
                data.contenidoNeto !== null && data.contenidoNeto !== undefined
                  ? String(data.contenidoNeto)
                  : null,
              unidadContenido: data.unidadContenido,
              variante: data.variante,
              categoriaId: data.categoriaId,
              unidadStockId: data.unidadStockId,
              permiteDecimal: data.permiteDecimal,
              permiteVentaPorMonto: data.permiteVentaPorMonto,
              precioVenta: roundMoney(data.precioVenta).toFixed(2),
              costoReferencia:
                data.costoReferencia !== null && data.costoReferencia !== undefined
                  ? roundMoney(data.costoReferencia).toFixed(2)
                  : null,
              stockActual: nextStock.toFixed(3),
              stockMinimo: String(roundQty(data.stockMinimo, data.permiteDecimal)),
              stockPendienteAprobacion: String(
                roundQty(data.stockPendienteAprobacion, data.permiteDecimal),
              ),
              tipoAfectacionIgv: data.tipoAfectacionIgv,
              visibleEcommerce: data.visibleEcommerce,
              activo: data.activo,
            },
            include: PRODUCT_INCLUDE,
          });

          if (!delta.isZero()) {
            await tx.inventoryMovement.create({
              data: {
                productId: product.id,
                tipo: 'AJUSTE_MANUAL',
                cantidadDelta: delta.toFixed(3),
                stockAntes: prevStock.toFixed(3),
                stockDespues: nextStock.toFixed(3),
                motivo: 'Ajuste desde edicion de catalogo',
                userId: request.authUser!.id,
              },
            });
          }

          return product;
        });

        if (!updated) {
          return reply.code(404).send({ error: 'NOT_FOUND', message: 'Producto no encontrado.' });
        }

        return reply.send({ product: serializeProduct(updated, includeCost) });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          return reply.code(409).send({
            error: 'DUPLICATE_CODE',
            message: 'Ya existe otro producto con ese codigo interno o codigo de barras.',
          });
        }
        throw err;
      }
    },
  );

  app.post(
    '/api/products/:id/images',
    { preHandler: [authenticateRequest, requireRole(['admin', 'jefe_tienda'])] },
    async (request, reply) => {
      const productId = Number((request.params as { id: string }).id);
      if (!Number.isInteger(productId) || productId <= 0) {
        return reply.code(400).send({ error: 'INVALID_ID', message: 'ID de producto invalido.' });
      }

      const product = await prisma.product.findUnique({
        where: { id: productId },
        include: { images: { orderBy: { orden: 'asc' } } },
      });
      if (!product) {
        return reply.code(404).send({ error: 'NOT_FOUND', message: 'Producto no encontrado.' });
      }

      const existingCount = product.images.length;
      let nextOrder = product.images.reduce((max, img) => Math.max(max, img.orden), 0) + 1;
      let hasPrimary = product.images.some((img) => img.esPrincipal);

      const savedUrls: Array<{ url: string; orden: number; esPrincipal: boolean }> = [];
      const parts = request.parts();

      for await (const part of parts) {
        if (part.type !== 'file') continue;
        if (existingCount + savedUrls.length >= 10) {
          // Consume stream to avoid hanging multipart parser
          await part.toBuffer();
          continue;
        }

        const ext = getExtensionForImageMime(part.mimetype);
        if (!ext) {
          await part.toBuffer();
          return reply.code(400).send({
            error: 'INVALID_FILE_TYPE',
            message: 'Solo se permiten imagenes JPG, PNG, WEBP o GIF.',
          });
        }

        const buf = await part.toBuffer();
        if (buf.length === 0) continue;

        const url = await saveProductImage(productId, buf, ext, part.mimetype);
        const esPrincipal = !hasPrimary;
        if (esPrincipal) hasPrimary = true;
        savedUrls.push({ url, orden: nextOrder++, esPrincipal });
      }

      if (savedUrls.length === 0) {
        return reply.code(400).send({
          error: 'NO_FILES',
          message: 'No se recibieron imagenes validas (maximo 10 por producto).',
        });
      }

      await prisma.$transaction(async (tx) => {
        for (const item of savedUrls) {
          await tx.productImage.create({
            data: {
              productId,
              url: item.url,
              orden: item.orden,
              esPrincipal: item.esPrincipal,
              altText: product.nombre,
            },
          });
        }

        const primary = savedUrls.find((i) => i.esPrincipal);
        if (primary) {
          await tx.product.update({
            where: { id: productId },
            data: { imagenUrl: primary.url },
          });
        }
      });

      const refreshed = await prisma.product.findUnique({
        where: { id: productId },
        include: PRODUCT_INCLUDE,
      });

      return reply.code(201).send({
        product: serializeProduct(refreshed!, canViewCostAndMargin(request.authUser!.role)),
      });
    },
  );

  app.patch(
    '/api/products/:id/images/:imageId/primary',
    { preHandler: [authenticateRequest, requireRole(['admin', 'jefe_tienda'])] },
    async (request, reply) => {
      const { id, imageId } = request.params as { id: string; imageId: string };
      const productId = Number(id);
      const imgId = Number(imageId);
      if (!Number.isInteger(productId) || !Number.isInteger(imgId)) {
        return reply.code(400).send({ error: 'INVALID_ID', message: 'Identificador invalido.' });
      }

      const target = await prisma.productImage.findFirst({
        where: { id: imgId, productId },
      });
      if (!target) {
        return reply.code(404).send({ error: 'NOT_FOUND', message: 'Imagen no encontrada.' });
      }

      await prisma.$transaction(async (tx) => {
        await tx.productImage.updateMany({
          where: { productId },
          data: { esPrincipal: false },
        });
        await tx.productImage.update({
          where: { id: imgId },
          data: { esPrincipal: true },
        });
        await tx.product.update({
          where: { id: productId },
          data: { imagenUrl: target.url },
        });
      });

      const refreshed = await prisma.product.findUnique({
        where: { id: productId },
        include: PRODUCT_INCLUDE,
      });

      return reply.send({
        product: serializeProduct(refreshed!, canViewCostAndMargin(request.authUser!.role)),
      });
    },
  );

  app.delete(
    '/api/products/:id/images/:imageId',
    { preHandler: [authenticateRequest, requireRole(['admin', 'jefe_tienda'])] },
    async (request, reply) => {
      const { id, imageId } = request.params as { id: string; imageId: string };
      const productId = Number(id);
      const imgId = Number(imageId);
      if (!Number.isInteger(productId) || !Number.isInteger(imgId)) {
        return reply.code(400).send({ error: 'INVALID_ID', message: 'Identificador invalido.' });
      }

      const target = await prisma.productImage.findFirst({
        where: { id: imgId, productId },
      });
      if (!target) {
        return reply.code(404).send({ error: 'NOT_FOUND', message: 'Imagen no encontrada.' });
      }

      await prisma.$transaction(async (tx) => {
        await tx.productImage.delete({ where: { id: imgId } });
        const remaining = await tx.productImage.findMany({
          where: { productId },
          orderBy: [{ esPrincipal: 'desc' }, { orden: 'asc' }, { id: 'asc' }],
        });
        const nextPrimary = remaining[0] ?? null;
        if (nextPrimary && !nextPrimary.esPrincipal) {
          await tx.productImage.update({
            where: { id: nextPrimary.id },
            data: { esPrincipal: true },
          });
        }
        await tx.product.update({
          where: { id: productId },
          data: { imagenUrl: nextPrimary?.url ?? null },
        });
      });

      await deleteUploadedProductImage(target.url);

      const refreshed = await prisma.product.findUnique({
        where: { id: productId },
        include: PRODUCT_INCLUDE,
      });

      return reply.send({
        product: serializeProduct(refreshed!, canViewCostAndMargin(request.authUser!.role)),
      });
    },
  );

  app.patch(
    '/api/products/:id/status',
    { preHandler: [authenticateRequest, requireRole(['admin'])] },
    async (request, reply) => {
      const id = Number((request.params as { id: string }).id);
      const body = request.body as { activo?: boolean };
      if (!Number.isInteger(id) || id <= 0 || typeof body?.activo !== 'boolean') {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Solicitud invalida.' });
      }

      const updated = await prisma.product.update({
        where: { id },
        data: { activo: body.activo },
        include: PRODUCT_INCLUDE,
      });

      return reply.send({ product: serializeProduct(updated, true) });
    },
  );
}
