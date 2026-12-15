import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { DEFAULT_TIMEZONE } from '@donde-flor/shared';

function loadRootEnvIfPresent(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      if (typeof process.loadEnvFile === 'function') {
        try {
          process.loadEnvFile(envPath);
        } catch {
          // Variables ya presentes en el entorno tienen prioridad.
        }
      }
      break;
    }
  }
}

loadRootEnvIfPresent();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  TZ: z.string().min(1).default(DEFAULT_TIMEZONE),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria en .env'),
  JWT_SECRET: z.string().min(24, 'JWT_SECRET debe tener al menos 24 caracteres en .env'),
  BACKUP_PIN: z.string().trim().optional().default(''),
  COOKIE_SECURE: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  CORS_ALLOWED_ORIGINS: z.string().optional().default(''),
  WEB_DIST_DIR: z.string().optional().default(''),
  UPLOADS_DIR: z.string().optional().default(''),
  R2_ACCOUNT_ID: z.string().trim().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().trim().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().trim().optional().default(''),
  R2_BUCKET_NAME: z.string().trim().optional().default(''),
  R2_PUBLIC_URL: z
    .string()
    .trim()
    .optional()
    .default('')
    .transform((v) => v.replace(/\/+$/, '')),
});

export const env = envSchema.parse(process.env);
