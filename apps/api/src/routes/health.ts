import type { FastifyInstance } from 'fastify';
import { getLocalDayAndNextMidnight } from '@donde-flor/shared';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async (_request, reply) => {
    const windowInfo = getLocalDayAndNextMidnight(new Date(), env.TZ);

    try {
      await prisma.$queryRaw`SELECT 1`;
      return reply.send({
        status: 'ok',
        dbConnected: true,
        serverTime: new Date().toISOString(),
        sessionDay: windowInfo.sessionDay,
        msUntilMidnight: windowInfo.msUntilMidnight,
      });
    } catch {
      return reply.code(503).send({
        status: 'degraded',
        dbConnected: false,
        serverTime: new Date().toISOString(),
        sessionDay: windowInfo.sessionDay,
        msUntilMidnight: windowInfo.msUntilMidnight,
      });
    }
  });
}
