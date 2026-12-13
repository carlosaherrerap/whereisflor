-- AlterTable: ordenes (nombre opcional de cliente)
ALTER TABLE "ordenes" ADD COLUMN IF NOT EXISTS "cliente_nombre" VARCHAR(120);

-- AlterTable: orden_detalles (detalle comercial limpio y costo historico para KPIs)
ALTER TABLE "orden_detalles" ADD COLUMN IF NOT EXISTS "detalle_snapshot" VARCHAR(160);
ALTER TABLE "orden_detalles" ADD COLUMN IF NOT EXISTS "costo_unitario_snapshot" DECIMAL(12,2);

-- CreateTable: imagenes_producto (soporta 5 o mas fotos por producto)
CREATE TABLE IF NOT EXISTS "imagenes_producto" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 1,
    "es_principal" BOOLEAN NOT NULL DEFAULT false,
    "alt_text" VARCHAR(160),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "imagenes_producto_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "imagenes_producto_product_id_orden_idx" ON "imagenes_producto"("product_id", "orden");

ALTER TABLE "imagenes_producto" ADD CONSTRAINT "imagenes_producto_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: compras (abastecimiento a proveedores con aprobacion por rol)
CREATE TABLE IF NOT EXISTS "compras" (
    "id" SERIAL NOT NULL,
    "numero_compra" VARCHAR(32) NOT NULL,
    "supplier_id" INTEGER,
    "proveedor_nombre" VARCHAR(140) NOT NULL,
    "numero_documento" VARCHAR(50),
    "estado" VARCHAR(24) NOT NULL DEFAULT 'PENDIENTE',
    "total" DECIMAL(12,2) NOT NULL,
    "observacion" VARCHAR(255),
    "registrado_por_id" INTEGER NOT NULL,
    "aprobado_por_id" INTEGER,
    "aprobado_at" TIMESTAMP(3),
    "nota_revision" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compras_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "compras_numero_compra_key" ON "compras"("numero_compra");
CREATE INDEX IF NOT EXISTS "compras_estado_created_at_idx" ON "compras"("estado", "created_at");

ALTER TABLE "compras" ADD CONSTRAINT "compras_supplier_id_fkey"
    FOREIGN KEY ("supplier_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "compras" ADD CONSTRAINT "compras_registrado_por_id_fkey"
    FOREIGN KEY ("registrado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "compras" ADD CONSTRAINT "compras_aprobado_por_id_fkey"
    FOREIGN KEY ("aprobado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: compra_detalles
CREATE TABLE IF NOT EXISTS "compra_detalles" (
    "id" SERIAL NOT NULL,
    "purchase_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "promotion_id" INTEGER,
    "cantidad" DECIMAL(12,3) NOT NULL,
    "costo_unitario" DECIMAL(12,2) NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "compra_detalles_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "compra_detalles_purchase_id_idx" ON "compra_detalles"("purchase_id");

ALTER TABLE "compra_detalles" ADD CONSTRAINT "compra_detalles_purchase_id_fkey"
    FOREIGN KEY ("purchase_id") REFERENCES "compras"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "compra_detalles" ADD CONSTRAINT "compra_detalles_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "compra_detalles" ADD CONSTRAINT "compra_detalles_promotion_id_fkey"
    FOREIGN KEY ("promotion_id") REFERENCES "promociones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: perdidas_stock (mermas, consumo interno, robos, sin justificacion)
CREATE TABLE IF NOT EXISTS "perdidas_stock" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "cantidad" DECIMAL(12,3) NOT NULL,
    "costo_unitario" DECIMAL(12,2) NOT NULL,
    "valor_perdida" DECIMAL(12,2) NOT NULL,
    "motivo_tipo" VARCHAR(40) NOT NULL,
    "detalle" VARCHAR(255),
    "user_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "perdidas_stock_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "perdidas_stock_created_at_idx" ON "perdidas_stock"("created_at");
CREATE INDEX IF NOT EXISTS "perdidas_stock_product_id_idx" ON "perdidas_stock"("product_id");

ALTER TABLE "perdidas_stock" ADD CONSTRAINT "perdidas_stock_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "perdidas_stock" ADD CONSTRAINT "perdidas_stock_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
