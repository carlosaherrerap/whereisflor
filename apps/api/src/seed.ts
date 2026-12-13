import './config/env';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from './utils/password';

const prisma = new PrismaClient();

export async function runSeedIfNeeded(): Promise<void> {
  await prisma.storeConfig.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      nombreComercial: 'Donde Flor',
      monedaCodigo: 'PEN',
      monedaSimbolo: 'S/',
      igvPorcentajeDefault: '18.00',
      permitirVentaConAlertaStock: true,
    },
  });

  const rolesData = [
    { nombre: 'admin', descripcion: 'Administradora con control total del sistema' },
    { nombre: 'jefe_tienda', descripcion: 'Supervision de catalogo, ventas y alertas' },
    { nombre: 'vendedor', descripcion: 'Operador de caja POS y registro operativo' },
  ];

  for (const r of rolesData) {
    await prisma.role.upsert({
      where: { nombre: r.nombre },
      update: { descripcion: r.descripcion },
      create: r,
    });
  }

  const unitsData = [
    { codigo: 'unidad', nombre: 'Unidad / Pieza', simbolo: 'und', permiteDecimal: false },
    { codigo: 'kg', nombre: 'Kilogramo', simbolo: 'kg', permiteDecimal: true },
    { codigo: 'g', nombre: 'Gramo', simbolo: 'g', permiteDecimal: true },
    { codigo: 'L', nombre: 'Litro', simbolo: 'L', permiteDecimal: true },
    { codigo: 'ml', nombre: 'Mililitro', simbolo: 'ml', permiteDecimal: false },
    { codigo: 'm', nombre: 'Metro', simbolo: 'm', permiteDecimal: true },
  ];

  for (const u of unitsData) {
    await prisma.unitOfMeasure.upsert({
      where: { codigo: u.codigo },
      update: {},
      create: u,
    });
  }

  const categoriesData = [
    { codigo: 'c00001', nombre: 'Abarrotes y Lacteos' },
    { codigo: 'c00002', nombre: 'Bebidas y Gaseosas' },
    { codigo: 'c00003', nombre: 'Mercado y Verduras Frescas' },
    { codigo: 'c00004', nombre: 'Panaderia y Huevos' },
    { codigo: 'c00005', nombre: 'Dulces y Snacks' },
    { codigo: 'c00006', nombre: 'Hogar y Granel por Medida' },
  ];

  for (const c of categoriesData) {
    await prisma.category.upsert({
      where: { codigo: c.codigo },
      update: {},
      create: c,
    });
  }

  const usersCount = await prisma.user.count();
  if (usersCount === 0) {
    const roles = await prisma.role.findMany();
    const roleMap = new Map(roles.map((r) => [r.nombre, r.id]));

    const adminPass = process.env.SEED_ADMIN_PASSWORD || 'FlorAdmin2026';
    const staffPass = process.env.SEED_STAFF_PASSWORD || 'FlorCaja2026';

    await prisma.user.createMany({
      data: [
        {
          username: 'admin',
          nombreCompleto: 'Flor (Administradora)',
          passwordHash: await hashPassword(adminPass),
          roleId: roleMap.get('admin')!,
          activo: true,
        },
        {
          username: 'jefe1',
          nombreCompleto: 'Supervisor Tienda',
          passwordHash: await hashPassword(staffPass),
          roleId: roleMap.get('jefe_tienda')!,
          activo: true,
        },
        {
          username: 'caja1',
          nombreCompleto: 'Vendedor PC 1',
          passwordHash: await hashPassword(staffPass),
          roleId: roleMap.get('vendedor')!,
          activo: true,
        },
        {
          username: 'caja2',
          nombreCompleto: 'Vendedor PC 2',
          passwordHash: await hashPassword(staffPass),
          roleId: roleMap.get('vendedor')!,
          activo: true,
        },
      ],
    });
  }

  const productsCount = await prisma.product.count();
  if (productsCount === 0) {
    const units = await prisma.unitOfMeasure.findMany();
    const cats = await prisma.category.findMany();
    const unitMap = new Map(units.map((u) => [u.codigo, u.id]));
    const catMap = new Map(cats.map((c) => [c.codigo, c.id]));

    const seededProducts = [
      {
        codigoInterno: 'p00001',
        nombre: 'Leche',
        presentacion: 'Tarro azul chico',
        contenidoNeto: '500',
        unidadContenido: 'ml',
        variante: 'Deslactosada',
        categoriaId: catMap.get('c00001')!,
        unidadStockId: unitMap.get('unidad')!,
        permiteDecimal: false,
        permiteVentaPorMonto: false,
        precioVenta: '4.50',
        costoReferencia: '3.70',
        stockActual: '24',
        stockMinimo: '6',
        stockPendienteAprobacion: '0',
        tipoAfectacionIgv: 'GRAVADO_18',
        slug: 'leche-tarro-750ml-azul-deslactosada',
      },
      {
        codigoInterno: 'p00002',
        nombre: 'Chocolate Cusco',
        presentacion: 'Tableta',
        contenidoNeto: '90',
        unidadContenido: 'g',
        variante: 'Clasico',
        categoriaId: catMap.get('c00001')!,
        unidadStockId: unitMap.get('unidad')!,
        permiteDecimal: false,
        permiteVentaPorMonto: false,
        precioVenta: '2.80',
        costoReferencia: '2.10',
        stockActual: '18',
        stockMinimo: '5',
        stockPendienteAprobacion: '0',
        tipoAfectacionIgv: 'GRAVADO_18',
        slug: 'chocolate-cusco-tableta-90g',
      },
      {
        codigoInterno: 'p00003',
        nombre: 'Culantro Suelto',
        presentacion: 'Granel por peso',
        contenidoNeto: null,
        unidadContenido: null,
        variante: 'Por kilo',
        categoriaId: catMap.get('c00003')!,
        unidadStockId: unitMap.get('kg')!,
        permiteDecimal: true,
        permiteVentaPorMonto: true,
        precioVenta: '6.00',
        costoReferencia: '3.50',
        stockActual: '3.500',
        stockMinimo: '1.000',
        stockPendienteAprobacion: '0',
        tipoAfectacionIgv: 'EXONERADO',
        slug: 'culantro-suelto-fresco',
      },
      {
        codigoInterno: 'p00004',
        nombre: 'Huevo Pardo',
        presentacion: 'Por unidad',
        contenidoNeto: null,
        unidadContenido: null,
        variante: 'Mediano',
        categoriaId: catMap.get('c00004')!,
        unidadStockId: unitMap.get('unidad')!,
        permiteDecimal: false,
        permiteVentaPorMonto: false,
        precioVenta: '0.50',
        costoReferencia: '0.38',
        stockActual: '90',
        stockMinimo: '24',
        stockPendienteAprobacion: '0',
        tipoAfectacionIgv: 'EXONERADO',
        slug: 'huevo-pardo-unidad',
      },
      {
        codigoInterno: 'p00005',
        nombre: 'Inca Kola',
        presentacion: 'Botella',
        contenidoNeto: '500',
        unidadContenido: 'ml',
        variante: 'Personal No Retornable',
        categoriaId: catMap.get('c00002')!,
        unidadStockId: unitMap.get('unidad')!,
        permiteDecimal: false,
        permiteVentaPorMonto: false,
        precioVenta: '3.00',
        costoReferencia: '2.20',
        stockActual: '16',
        stockMinimo: '6',
        stockPendienteAprobacion: '12',
        tipoAfectacionIgv: 'GRAVADO_18',
        slug: 'inca-kola-botella-500ml',
      },
      {
        codigoInterno: 'p00006',
        nombre: 'Soguilla Plastica',
        presentacion: 'Rollo por Metro',
        contenidoNeto: null,
        unidadContenido: null,
        variante: 'Nro 4 Multiuso',
        categoriaId: catMap.get('c00006')!,
        unidadStockId: unitMap.get('m')!,
        permiteDecimal: true,
        permiteVentaPorMonto: true,
        precioVenta: '1.20',
        costoReferencia: '0.70',
        stockActual: '45.000',
        stockMinimo: '10.000',
        stockPendienteAprobacion: '0',
        tipoAfectacionIgv: 'GRAVADO_18',
        slug: 'soguilla-plastica-por-metro',
      },
    ];

    for (const p of seededProducts) {
      await prisma.product.create({ data: p });
    }

    const leche = await prisma.product.findUnique({ where: { codigoInterno: 'p00001' } });
    const chocolate = await prisma.product.findUnique({ where: { codigoInterno: 'p00002' } });
    if (leche && chocolate) {
      await prisma.promotion.create({
        data: {
          codigo: 'PR0001',
          nombre: 'Pack Desayuno (1 Leche 500ml + 1 Chocolate Cusco)',
          precioPromo: '6.50',
          activo: true,
          items: {
            create: [
              { productId: leche.id, cantidadRequerida: '1' },
              { productId: chocolate.id, cantidadRequerida: '1' },
            ],
          },
        },
      });
    }
  }

  // Normaliza descripciones antiguas de seed para mostrar detalle tecnico claro en boleta.
  await prisma.product.updateMany({
    where: { codigoInterno: 'p00003', variante: 'Fresco de Mercado' },
    data: { presentacion: 'Granel por peso', variante: 'Por kilo' },
  });
  await prisma.product.updateMany({
    where: { codigoInterno: 'p00004', variante: 'Fresco por Unidad' },
    data: { presentacion: 'Por unidad', variante: 'Mediano' },
  });

  const suppliersCount = await prisma.supplier.count();
  if (suppliersCount === 0) {
    await prisma.supplier.createMany({
      data: [
        { nombre: 'Distribuidora Mayorista Central', ruc: '20512345671', telefono: '987654321' },
        { nombre: 'Mercado Productores Santa Anita', ruc: null, telefono: '987112233' },
        { nombre: 'Lacteos y Bebidas del Sur', ruc: '20609876543', telefono: '991234567' },
      ],
    });
  }
}

if (require.main === module) {
  runSeedIfNeeded()
    .then(() => {
      console.log('Seed inicial de Donde Flor completado.');
      return prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Error ejecutando seed:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
