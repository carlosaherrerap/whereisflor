import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DEFAULT_TIMEZONE } from '@donde-flor/shared';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { authenticateRequest, requireRole } from '../plugins/auth';

const backupPinBodySchema = z.object({
  pin: z.string().trim().min(1, 'Ingresa el PIN de desarrollador.').max(120),
});

interface ExportTableSpec {
  table: string;
  orderBy: string;
  hasSerialId: boolean;
}

/**
 * Orden exacto respetando claves foraneas para restauracion limpia en cualquier PostgreSQL.
 */
const EXPORT_TABLES: ExportTableSpec[] = [
  { table: 'configuracion_tienda', orderBy: 'id', hasSerialId: false },
  { table: 'roles', orderBy: 'id', hasSerialId: true },
  { table: 'usuarios', orderBy: 'id', hasSerialId: true },
  { table: 'unidades_medida', orderBy: 'id', hasSerialId: true },
  { table: 'categorias', orderBy: 'id', hasSerialId: true },
  { table: 'proveedores', orderBy: 'id', hasSerialId: true },
  { table: 'productos', orderBy: 'id', hasSerialId: true },
  { table: 'imagenes_producto', orderBy: 'id', hasSerialId: true },
  { table: 'promociones', orderBy: 'id', hasSerialId: true },
  { table: 'promocion_detalles', orderBy: 'id', hasSerialId: true },
  { table: 'secuencias_comprobante', orderBy: 'prefijo', hasSerialId: false },
  { table: 'ordenes', orderBy: 'id', hasSerialId: true },
  { table: 'orden_detalles', orderBy: 'id', hasSerialId: true },
  { table: 'compras', orderBy: 'id', hasSerialId: true },
  { table: 'compra_detalles', orderBy: 'id', hasSerialId: true },
  { table: 'perdidas_stock', orderBy: 'id', hasSerialId: true },
  { table: 'movimientos_inventario', orderBy: 'id', hasSerialId: true },
  { table: 'alertas_inventario', orderBy: 'id', hasSerialId: true },
];

function safePinMatches(expected: string, provided: string): boolean {
  const expectedHash = crypto.createHash('sha256').update(expected, 'utf8').digest();
  const providedHash = crypto.createHash('sha256').update(provided, 'utf8').digest();
  return crypto.timingSafeEqual(expectedHash, providedHash);
}

export function formatSqlLiteral(value: unknown): string {
  if (value === null || value === undefined) {
    return 'NULL';
  }
  if (typeof value === 'boolean') {
    return value ? 'TRUE' : 'FALSE';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'NULL';
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (value instanceof Date) {
    return `'${value.toISOString()}'`;
  }
  // Prisma Decimal u objetos numericos con toString()
  if (typeof value === 'object') {
    const asRecord = value as { constructor?: { name?: string }; toString?: () => string };
    if (
      asRecord.constructor?.name === 'Decimal' ||
      (typeof asRecord.toString === 'function' && asRecord.toString() !== '[object Object]')
    ) {
      const str = asRecord.toString!();
      if (/^-?\d+(\.\d+)?$/.test(str)) {
        return str;
      }
      return `'${str.replace(/'/g, "''")}'`;
    }
    return `'${JSON.stringify(value).replace(/'/g, "''")}'`;
  }

  const str = String(value);
  return `'${str.replace(/'/g, "''")}'`;
}

function buildBackupFilename(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DEFAULT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `backup_donde_flor_${map.year}-${map.month}-${map.day}_${map.hour}-${map.minute}.sql`;
}

export async function generateDatabaseSqlDump(): Promise<string> {
  const now = new Date();
  const lines: string[] = [
    '-- ============================================================',
    '-- Respaldo SQL estandar - Donde Flor POS (PostgreSQL 16)',
    `-- Generado: ${now.toISOString()} (${DEFAULT_TIMEZONE})`,
    '-- Compatible con psql local (Docker) y PostgreSQL en la nube.',
    '-- Nota: Ejecutar sobre una BD con las migraciones Prisma aplicadas.',
    '-- ============================================================',
    '',
    'BEGIN;',
    'SET standard_conforming_strings = on;',
    '',
    `TRUNCATE TABLE ${EXPORT_TABLES.map((t) => `public."${t.table}"`).join(', ')} RESTART IDENTITY CASCADE;`,
    '',
  ];

  for (const spec of EXPORT_TABLES) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT * FROM public."${spec.table}" ORDER BY "${spec.orderBy}" ASC`,
    );

    lines.push(`-- Tabla: ${spec.table} (${rows.length} registros)`);
    if (rows.length > 0) {
      const columns = Object.keys(rows[0]);
      const colList = columns.map((c) => `"${c}"`).join(', ');
      for (const row of rows) {
        const vals = columns.map((c) => formatSqlLiteral(row[c])).join(', ');
        lines.push(`INSERT INTO public."${spec.table}" (${colList}) VALUES (${vals});`);
      }
    }

    if (spec.hasSerialId) {
      lines.push(
        `SELECT setval(pg_get_serial_sequence('public."${spec.table}"', 'id'), COALESCE((SELECT MAX(id) FROM public."${spec.table}"), 1), (SELECT COUNT(*) > 0 FROM public."${spec.table}"));`,
      );
    }
    lines.push('');
  }

  lines.push('COMMIT;');
  lines.push('');
  return lines.join('\n');
}

export async function backupRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/admin/backup/sql',
    {
      preHandler: [authenticateRequest, requireRole(['admin'])],
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      if (!env.BACKUP_PIN || env.BACKUP_PIN.length < 4) {
        return reply.code(503).send({
          error: 'BACKUP_PIN_NOT_CONFIGURED',
          message: 'Define BACKUP_PIN en el archivo .env para habilitar descargas de respaldo.',
        });
      }

      const parsed = backupPinBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'PIN invalido.',
        });
      }

      if (!safePinMatches(env.BACKUP_PIN, parsed.data.pin)) {
        return reply.code(403).send({
          error: 'INVALID_BACKUP_PIN',
          message: 'PIN de desarrollador incorrecto.',
        });
      }

      const sql = await generateDatabaseSqlDump();
      const filename = buildBackupFilename(new Date());

      return reply
        .header('Content-Type', 'application/sql; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .header('Cache-Control', 'no-store')
        .send(sql);
    },
  );
}
