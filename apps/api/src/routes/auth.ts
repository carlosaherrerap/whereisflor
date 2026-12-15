import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { loginSchema, type RoleName } from '@donde-flor/shared';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { verifyPassword } from '../utils/password';
import {
  authenticateRequest,
  createSessionToken,
  requireRole,
  resolveAuthenticatedUser,
  SESSION_COOKIE_NAME,
} from '../plugins/auth';

const storeConfigUpdateSchema = z.object({
  nombreComercial: z.string().trim().min(2).max(120),
  ruc: z.string().trim().max(20).nullable().optional(),
  razonSocial: z.string().trim().max(180).nullable().optional(),
  direccion: z.string().trim().max(255).nullable().optional(),
  telefono: z.string().trim().max(40).nullable().optional(),
  regimenTributario: z.string().trim().max(40).nullable().optional(),
  permitirVentaConAlertaStock: z.boolean().optional(),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/auth/login',
    {
      config: {
        rateLimit: {
          max: 12,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Datos de acceso invalidos.',
        });
      }

      const { username, password, terminalPrefijo } = parsed.data;
      const user = await prisma.user.findUnique({
        where: { username },
        include: { role: true },
      });

      if (!user || !user.activo) {
        return reply.code(401).send({
          error: 'INVALID_CREDENTIALS',
          message: 'Usuario o contrasena incorrectos.',
        });
      }

      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        return reply.code(401).send({
          error: 'INVALID_CREDENTIALS',
          message: 'Usuario o contrasena incorrectos.',
        });
      }

      const { token, windowInfo } = createSessionToken(
        {
          id: user.id,
          username: user.username,
          role: user.role.nombre as RoleName,
        },
        terminalPrefijo,
      );

      reply.setCookie(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        path: '/',
        expires: new Date(windowInfo.nextMidnightEpochSec * 1000),
      });

      const storeConfig = await prisma.storeConfig.findUnique({ where: { id: 1 } });

      return reply.send({
        token,
        user: {
          id: user.id,
          username: user.username,
          nombreCompleto: user.nombreCompleto,
          role: user.role.nombre as RoleName,
          terminalPrefijo,
          sessionDay: windowInfo.sessionDay,
          sessionWindow: windowInfo,
        },
        storeConfig,
      });
    },
  );

  app.post('/api/auth/logout', async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return reply.send({ ok: true });
  });

  app.get('/api/auth/session', async (request, reply) => {
    const resolution = await resolveAuthenticatedUser(request);
    if (!resolution.authenticated && resolution.shouldClearCookie) {
      reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    }
    const storeConfig = await prisma.storeConfig.findUnique({ where: { id: 1 } });
    return reply.send({
      authenticated: resolution.authenticated,
      user: resolution.authenticated ? resolution.user : null,
      storeConfig,
    });
  });

  app.get('/api/auth/me', { preHandler: authenticateRequest }, async (request, reply) => {
    const storeConfig = await prisma.storeConfig.findUnique({ where: { id: 1 } });
    return reply.send({
      user: request.authUser,
      storeConfig,
    });
  });

  app.put(
    '/api/store-config',
    { preHandler: [authenticateRequest, requireRole(['admin'])] },
    async (request, reply) => {
      const parsed = storeConfigUpdateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Configuracion invalida.',
        });
      }

      const updated = await prisma.storeConfig.update({
        where: { id: 1 },
        data: {
          nombreComercial: parsed.data.nombreComercial,
          ruc: parsed.data.ruc || null,
          razonSocial: parsed.data.razonSocial || null,
          direccion: parsed.data.direccion || null,
          telefono: parsed.data.telefono || null,
          regimenTributario: parsed.data.regimenTributario || null,
          ...(parsed.data.permitirVentaConAlertaStock !== undefined
            ? { permitirVentaConAlertaStock: parsed.data.permitirVentaConAlertaStock }
            : {}),
        },
      });

      return reply.send({ storeConfig: updated });
    },
  );
}
