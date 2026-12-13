-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "configuracion_tienda" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "nombre_comercial" VARCHAR(120) NOT NULL DEFAULT 'Donde Flor',
    "moneda_codigo" VARCHAR(10) NOT NULL DEFAULT 'PEN',
    "moneda_simbolo" VARCHAR(10) NOT NULL DEFAULT 'S/',
    "logo_url" VARCHAR(255),
    "ruc" VARCHAR(20),
    "razon_social" VARCHAR(180),
    "direccion" VARCHAR(255),
    "telefono" VARCHAR(40),
    "regimen_tributario" VARCHAR(40),
    "igv_porcentaje_default" DECIMAL(5,2) NOT NULL DEFAULT 18.00,
    "permitir_venta_con_alerta_stock" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracion_tienda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "descripcion" VARCHAR(200),

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" SERIAL NOT NULL,
    "username" VARCHAR(50) NOT NULL,
    "nombre_completo" VARCHAR(120) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role_id" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unidades_medida" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "simbolo" VARCHAR(15) NOT NULL,
    "permite_decimal" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "unidades_medida_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categorias" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(24) NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "categorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proveedores" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "ruc" VARCHAR(20),
    "telefono" VARCHAR(40),
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos" (
    "id" SERIAL NOT NULL,
    "codigo_interno" VARCHAR(24) NOT NULL,
    "codigo_barras" VARCHAR(64),
    "nombre" VARCHAR(120) NOT NULL,
    "presentacion" VARCHAR(60),
    "contenido_neto" DECIMAL(10,3),
    "unidad_contenido" VARCHAR(20),
    "variante" VARCHAR(100),
    "categoria_id" INTEGER NOT NULL,
    "unidad_stock_id" INTEGER NOT NULL,
    "permite_decimal" BOOLEAN NOT NULL DEFAULT false,
    "permite_venta_por_monto" BOOLEAN NOT NULL DEFAULT false,
    "precio_venta" DECIMAL(12,2) NOT NULL,
    "costo_referencia" DECIMAL(12,2),
    "stock_actual" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "stock_minimo" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "stock_pendiente_aprobacion" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "tipo_afectacion_igv" VARCHAR(30) NOT NULL DEFAULT 'GRAVADO_18',
    "visible_ecommerce" BOOLEAN NOT NULL DEFAULT true,
    "slug" VARCHAR(150),
    "imagen_url" VARCHAR(255),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "productos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promociones" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(24) NOT NULL,
    "nombre" VARCHAR(140) NOT NULL,
    "precio_promo" DECIMAL(12,2) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "fecha_inicio" TIMESTAMP(3),
    "fecha_fin" TIMESTAMP(3),

    CONSTRAINT "promociones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promocion_detalles" (
    "id" SERIAL NOT NULL,
    "promotion_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "cantidad_requerida" DECIMAL(12,3) NOT NULL,

    CONSTRAINT "promocion_detalles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "secuencias_comprobante" (
    "prefijo" VARCHAR(10) NOT NULL,
    "ultimo_numero" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "secuencias_comprobante_pkey" PRIMARY KEY ("prefijo")
);

-- CreateTable
CREATE TABLE "ordenes" (
    "id" SERIAL NOT NULL,
    "idempotency_key" VARCHAR(64) NOT NULL,
    "numero_comprobante" VARCHAR(32) NOT NULL,
    "terminal_prefijo" VARCHAR(10) NOT NULL DEFAULT 'PC1',
    "local_seq" INTEGER,
    "user_id" INTEGER NOT NULL,
    "estado" VARCHAR(30) NOT NULL DEFAULT 'COMPLETADA',
    "metodo_pago" VARCHAR(30) NOT NULL DEFAULT 'EFECTIVO',
    "subtotal" DECIMAL(12,2) NOT NULL,
    "igv" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,
    "efectivo_recibido" DECIMAL(12,2) NOT NULL,
    "vuelto" DECIMAL(12,2) NOT NULL,
    "tiene_alerta_stock" BOOLEAN NOT NULL DEFAULT false,
    "nota_alerta" VARCHAR(255),
    "origen" VARCHAR(30) NOT NULL DEFAULT 'POS_WEB',
    "device_created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "server_created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ordenes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orden_detalles" (
    "id" SERIAL NOT NULL,
    "sale_id" INTEGER NOT NULL,
    "product_id" INTEGER,
    "promotion_id" INTEGER,
    "codigo_snapshot" VARCHAR(32) NOT NULL,
    "nombre_snapshot" VARCHAR(160) NOT NULL,
    "unidad_snapshot" VARCHAR(24) NOT NULL,
    "cantidad" DECIMAL(12,3) NOT NULL,
    "precio_unitario" DECIMAL(12,2) NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,
    "venta_bajo_alerta" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "orden_detalles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_inventario" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "cantidad_delta" DECIMAL(12,3) NOT NULL,
    "stock_antes" DECIMAL(12,3) NOT NULL,
    "stock_despues" DECIMAL(12,3) NOT NULL,
    "referencia_tipo" VARCHAR(40),
    "referencia_id" INTEGER,
    "motivo" VARCHAR(200),
    "user_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alertas_inventario" (
    "id" SERIAL NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "product_id" INTEGER NOT NULL,
    "sale_id" INTEGER,
    "mensaje" VARCHAR(255) NOT NULL,
    "resuelta" BOOLEAN NOT NULL DEFAULT false,
    "nota_resolucion" VARCHAR(255),
    "resuelta_por_id" INTEGER,
    "resuelta_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alertas_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_nombre_key" ON "roles"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_username_key" ON "usuarios"("username");

-- CreateIndex
CREATE UNIQUE INDEX "unidades_medida_codigo_key" ON "unidades_medida"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "categorias_codigo_key" ON "categorias"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "categorias_nombre_key" ON "categorias"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "productos_codigo_interno_key" ON "productos"("codigo_interno");

-- CreateIndex
CREATE UNIQUE INDEX "productos_codigo_barras_key" ON "productos"("codigo_barras");

-- CreateIndex
CREATE UNIQUE INDEX "productos_slug_key" ON "productos"("slug");

-- CreateIndex
CREATE INDEX "productos_nombre_idx" ON "productos"("nombre");

-- CreateIndex
CREATE INDEX "productos_categoria_id_idx" ON "productos"("categoria_id");

-- CreateIndex
CREATE INDEX "productos_activo_idx" ON "productos"("activo");

-- CreateIndex
CREATE UNIQUE INDEX "promociones_codigo_key" ON "promociones"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "promocion_detalles_promotion_id_product_id_key" ON "promocion_detalles"("promotion_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "ordenes_idempotency_key_key" ON "ordenes"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "ordenes_numero_comprobante_key" ON "ordenes"("numero_comprobante");

-- CreateIndex
CREATE INDEX "ordenes_server_created_at_idx" ON "ordenes"("server_created_at");

-- CreateIndex
CREATE INDEX "ordenes_user_id_idx" ON "ordenes"("user_id");

-- CreateIndex
CREATE INDEX "orden_detalles_sale_id_idx" ON "orden_detalles"("sale_id");

-- CreateIndex
CREATE INDEX "movimientos_inventario_product_id_created_at_idx" ON "movimientos_inventario"("product_id", "created_at");

-- CreateIndex
CREATE INDEX "alertas_inventario_resuelta_created_at_idx" ON "alertas_inventario"("resuelta", "created_at");

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_unidad_stock_id_fkey" FOREIGN KEY ("unidad_stock_id") REFERENCES "unidades_medida"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promocion_detalles" ADD CONSTRAINT "promocion_detalles_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promociones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promocion_detalles" ADD CONSTRAINT "promocion_detalles_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes" ADD CONSTRAINT "ordenes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orden_detalles" ADD CONSTRAINT "orden_detalles_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "ordenes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orden_detalles" ADD CONSTRAINT "orden_detalles_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "productos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orden_detalles" ADD CONSTRAINT "orden_detalles_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promociones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alertas_inventario" ADD CONSTRAINT "alertas_inventario_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alertas_inventario" ADD CONSTRAINT "alertas_inventario_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "ordenes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alertas_inventario" ADD CONSTRAINT "alertas_inventario_resuelta_por_id_fkey" FOREIGN KEY ("resuelta_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
