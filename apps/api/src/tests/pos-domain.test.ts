import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://dondeflor:local_test@localhost:5432/donde_flor_pos';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test_secret_donde_flor_32_characters_minimum';
process.env.TZ = 'America/Lima';
process.env.NODE_ENV = 'test';

import {
  createPurchaseSchema,
  createSaleSchema,
  createStockLossSchema,
  productInputSchema,
} from '@donde-flor/shared';
import { hashPassword, verifyPassword } from '../utils/password';
import { createSessionToken, verifySessionToken } from '../plugins/auth';
import { formatSqlLiteral } from '../routes/backup';
import { buildApp } from '../server';

test('hashPassword y verifyPassword validan de forma segura', async () => {
  const hash = await hashPassword('FlorCaja2026');
  assert.ok(hash.includes(':'));
  assert.equal(await verifyPassword('FlorCaja2026', hash), true);
  assert.equal(await verifyPassword('clave_erronea', hash), false);
});

test('sesion expira exactamente al cruzar las 00:00 America/Lima', () => {
  // 2026-12-13 23:55:00 America/Lima = 2026-12-14T04:55:00Z
  const beforeMidnight = new Date('2026-12-14T04:55:00.000Z');
  const { token, windowInfo } = createSessionToken(
    { id: 1, username: 'caja1', role: 'vendedor' },
    'PC1',
    beforeMidnight,
  );

  assert.equal(windowInfo.sessionDay, '2026-12-13');

  // Aun antes de medianoche: 23:59:30 Lima
  const stillValid = verifySessionToken(token, new Date('2026-12-14T04:59:30.000Z'));
  assert.equal(stillValid.valid, true);

  // Justo despues de medianoche: 00:00:02 Lima = 2026-12-14T05:00:02Z
  const afterMidnight = verifySessionToken(token, new Date('2026-12-14T05:00:02.000Z'));
  assert.equal(afterMidnight.valid, false);
});

test('Fastify protege rutas privadas, valida esquemas y sirve SPA con cabeceras seguras', async (t) => {
  const app = await buildApp();
  t.after(async () => {
    await app.close();
  });

  const unauthProducts = await app.inject({ method: 'GET', url: '/api/products' });
  assert.equal(unauthProducts.statusCode, 401);
  assert.equal(unauthProducts.headers['x-content-type-options'], 'nosniff');

  const unauthSales = await app.inject({ method: 'POST', url: '/api/sales', payload: {} });
  assert.equal(unauthSales.statusCode, 401);

  const unauthPurchases = await app.inject({ method: 'GET', url: '/api/purchases' });
  assert.equal(unauthPurchases.statusCode, 401);

  const unauthAnalytics = await app.inject({ method: 'GET', url: '/api/analytics/dashboard' });
  assert.equal(unauthAnalytics.statusCode, 401);

  const unauthLosses = await app.inject({ method: 'GET', url: '/api/losses' });
  assert.equal(unauthLosses.statusCode, 401);

  const unauthNotifications = await app.inject({ method: 'GET', url: '/api/notifications' });
  assert.equal(unauthNotifications.statusCode, 401);

  const unauthBackup = await app.inject({
    method: 'POST',
    url: '/api/admin/backup/sql',
    payload: { pin: '1234' },
  });
  assert.equal(unauthBackup.statusCode, 401);

  const badLogin = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username: 'a', password: '1' },
  });
  assert.equal(badLogin.statusCode, 400);

  const spaHtml = await app.inject({ method: 'GET', url: '/' });
  assert.equal(spaHtml.statusCode, 200);
  assert.ok(spaHtml.body.includes('Donde Flor'));
  const csp = String(spaHtml.headers['content-security-policy'] || '');
  assert.equal(csp.includes('upgrade-insecure-requests'), false);
});

test('esquemas soportan codigos opcionales, pagos Yape/Plin, cliente opcional, compras y perdidas', () => {
  const prod = productInputSchema.safeParse({
    codigoInterno: '',
    codigoBarras: '',
    nombre: 'Leche Evaporada',
    presentacion: 'Tarro azul chico',
    contenidoNeto: 500,
    unidadContenido: 'ml',
    categoriaId: 1,
    unidadStockId: 1,
    precioVenta: 4.5,
  });
  assert.equal(prod.success, true);
  if (prod.success) {
    assert.equal(prod.data.codigoInterno, null);
    assert.equal(prod.data.codigoBarras, null);
  }

  const saleYape = createSaleSchema.safeParse({
    idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
    terminalPrefijo: 'PC1',
    clienteNombre: 'Maria Quispe',
    metodoPago: 'YAPE',
    efectivoRecibido: 0,
    items: [{ productId: 1, cantidad: 2 }],
  });
  assert.equal(saleYape.success, true);

  const purchase = createPurchaseSchema.safeParse({
    proveedorNombre: 'Distribuidora Central',
    items: [{ productId: 1, cantidad: 12, costoUnitario: 3.5 }],
  });
  assert.equal(purchase.success, true);

  const loss = createStockLossSchema.safeParse({
    productId: 1,
    cantidad: 2,
    motivoTipo: 'ROBO',
    detalle: 'Faltante en estante',
  });
  assert.equal(loss.success, true);

  assert.equal(formatSqlLiteral(null), 'NULL');
  assert.equal(formatSqlLiteral(true), 'TRUE');
  assert.equal(formatSqlLiteral(42.5), '42.5');
  assert.equal(formatSqlLiteral("Leche D'Flor"), "'Leche D''Flor'");
});
