import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { ensureProductUploadsDir, getUploadsRootDir } from './lib/uploads';
import { healthRoutes } from './routes/health';
import { authRoutes } from './routes/auth';
import { catalogRoutes } from './routes/catalog';
import { salesRoutes } from './routes/sales';
import { alertsRoutes } from './routes/alerts';
import { purchasesRoutes } from './routes/purchases';
import { analyticsRoutes } from './routes/analytics';
import { backupRoutes } from './routes/backup';

export async function buildApp() {
  const app = Fastify({
    logger: env.NODE_ENV !== 'test',
  });

  const imgSrcDirectives = ["'self'", 'data:', 'blob:'];
  if (env.R2_PUBLIC_URL) {
    try {
      imgSrcDirectives.push(new URL(env.R2_PUBLIC_URL).origin);
    } catch {
      // Ignorar URL publica invalida en R2_PUBLIC_URL.
    }
  }

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: imgSrcDirectives,
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
  });

  await app.register(cookie);

  await app.register(multipart, {
    limits: {
      fileSize: 5 * 1024 * 1024,
      files: 10,
    },
  });

  const allowedOrigins = env.CORS_ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    credentials: true,
  });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  // Servir imagenes locales subidas en PC1 (/uploads/products/...)
  ensureProductUploadsDir();
  await app.register(fastifyStatic, {
    root: getUploadsRootDir(),
    prefix: '/uploads/',
    decorateReply: false,
  });

  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(catalogRoutes);
  await app.register(salesRoutes);
  await app.register(alertsRoutes);
  await app.register(purchasesRoutes);
  await app.register(analyticsRoutes);
  await app.register(backupRoutes);

  const webDistDir = env.WEB_DIST_DIR
    ? path.resolve(env.WEB_DIST_DIR)
    : path.resolve(__dirname, '../../web/dist');

  if (fs.existsSync(webDistDir) && fs.existsSync(path.join(webDistDir, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/') || request.url.startsWith('/uploads/')) {
        return reply.code(404).send({
          error: 'NOT_FOUND',
          message: 'Recurso no encontrado.',
        });
      }
      return reply.sendFile('index.html');
    });
  } else {
    app.setNotFoundHandler((request, reply) => {
      return reply.code(404).send({
        error: 'NOT_FOUND',
        message: `Ruta no encontrada: ${request.url}`,
      });
    });
  }

  return app;
}

async function start(): Promise<void> {
  const app = await buildApp();

  const shutdown = async () => {
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ host: env.HOST, port: env.PORT });
}

if (require.main === module) {
  start().catch(async (err) => {
    console.error('Error fatal al iniciar servidor:', err);
    await prisma.$disconnect();
    process.exit(1);
  });
}
