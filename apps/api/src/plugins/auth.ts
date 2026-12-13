import type { FastifyReply, FastifyRequest } from 'fastify';
import jwt from 'jsonwebtoken';
import {
  getLocalDayAndNextMidnight,
  type LocalMidnightWindow,
  type RoleName,
  type TerminalPrefix,
} from '@donde-flor/shared';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';

export const SESSION_COOKIE_NAME = 'df_session';

export interface SessionTokenPayload {
  sub: number;
  username: string;
  role: RoleName;
  terminalPrefijo: TerminalPrefix;
  sessionDay: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  id: number;
  username: string;
  nombreCompleto: string;
  role: RoleName;
  terminalPrefijo: TerminalPrefix;
  sessionDay: string;
  sessionWindow: LocalMidnightWindow;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthenticatedUser;
  }
}

export function createSessionToken(
  user: { id: number; username: string; role: RoleName },
  terminalPrefijo: TerminalPrefix,
  now: Date = new Date(),
): { token: string; windowInfo: LocalMidnightWindow } {
  const windowInfo = getLocalDayAndNextMidnight(now, env.TZ);

  const payload: Omit<SessionTokenPayload, 'iat' | 'exp'> = {
    sub: user.id,
    username: user.username,
    role: user.role,
    terminalPrefijo,
    sessionDay: windowInfo.sessionDay,
  };

  const token = jwt.sign(payload, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: Math.max(1, Math.floor(windowInfo.msUntilMidnight / 1000)),
  });

  return { token, windowInfo };
}

export function verifySessionToken(
  token: string,
  now: Date = new Date(),
  secret: string = env.JWT_SECRET,
  timeZone: string = env.TZ,
): { valid: true; payload: SessionTokenPayload; windowInfo: LocalMidnightWindow } | { valid: false; reason: string } {
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
    }) as unknown as SessionTokenPayload;

    const currentWindow = getLocalDayAndNextMidnight(now, timeZone);
    if (!decoded || typeof decoded.sub !== 'number' || decoded.sessionDay !== currentWindow.sessionDay) {
      return { valid: false, reason: 'SESSION_EXPIRED_MIDNIGHT' };
    }

    return { valid: true, payload: decoded, windowInfo: currentWindow };
  } catch {
    return { valid: false, reason: 'SESSION_INVALID_OR_EXPIRED' };
  }
}

type AuthResolution =
  | { authenticated: true; user: AuthenticatedUser }
  | { authenticated: false; error: string; message: string; shouldClearCookie: boolean };

export async function resolveAuthenticatedUser(request: FastifyRequest): Promise<AuthResolution> {
  const cookieToken = request.cookies?.[SESSION_COOKIE_NAME];
  const authHeader = request.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const token = cookieToken || bearerToken;

  if (!token) {
    return {
      authenticated: false,
      error: 'UNAUTHORIZED',
      message: 'Sesion no iniciada. Ingresa con tu usuario para continuar.',
      shouldClearCookie: false,
    };
  }

  const verified = verifySessionToken(token);
  if (!verified.valid) {
    return {
      authenticated: false,
      error: verified.reason,
      message:
        verified.reason === 'SESSION_EXPIRED_MIDNIGHT'
          ? 'Tu sesion expiro al llegar las 00:00. Inicia sesion nuevamente.'
          : 'Tu sesion ha expirado o no es valida.',
      shouldClearCookie: Boolean(cookieToken),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: verified.payload.sub },
    include: { role: true },
  });

  if (!user || !user.activo) {
    return {
      authenticated: false,
      error: 'USER_INACTIVE',
      message: 'Cuenta desactivada o inexistente.',
      shouldClearCookie: Boolean(cookieToken),
    };
  }

  return {
    authenticated: true,
    user: {
      id: user.id,
      username: user.username,
      nombreCompleto: user.nombreCompleto,
      role: user.role.nombre as RoleName,
      terminalPrefijo: verified.payload.terminalPrefijo,
      sessionDay: verified.payload.sessionDay,
      sessionWindow: verified.windowInfo,
    },
  };
}

export async function authenticateRequest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const resolution = await resolveAuthenticatedUser(request);
  if (!resolution.authenticated) {
    if (resolution.shouldClearCookie) {
      reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    }
    reply.code(401).send({
      error: resolution.error,
      message: resolution.message,
    });
    return;
  }

  request.authUser = resolution.user;
}

export function requireRole(allowedRoles: RoleName[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.authUser) {
      reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Autenticacion requerida.' });
      return;
    }
    if (!allowedRoles.includes(request.authUser.role)) {
      reply.code(403).send({
        error: 'FORBIDDEN',
        message: 'Tu rol actual no tiene permisos para esta accion.',
      });
    }
  };
}
