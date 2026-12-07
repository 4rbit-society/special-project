import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { AUTH_COOKIE_CONFIG, getJwtSecret } from '../config.js';
import { cookieValue } from '../auth/cookies.js';
import type { AuthSessionRepository } from '../auth/sessionRepository.js';
import { HttpError } from '../lib/errors.js';
import type { PublicUser, UserRepository } from '../users/userRepository.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: PublicUser;
    authSessionId?: string;
  }
}

/** The authenticated user; only valid on routes behind requireAuth. */
export function currentUser(req: Request): PublicUser {
  if (!req.user) throw new HttpError(401, 'Authentication required');
  return req.user;
}

/** Verifies the HttpOnly session cookie and attaches the user to the request (FR-AUTH-05). */
export function requireAuth(users: UserRepository, sessions: AuthSessionRepository): RequestHandler {
  return async (req, _res, next) => {
    const token = cookieValue(req.headers.cookie, AUTH_COOKIE_CONFIG.name);
    if (!token) throw new HttpError(401, 'Authentication required');

    let userId: number;
    let sessionId: string;
    try {
      const payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
      userId = Number(typeof payload === 'object' ? payload.sub : NaN);
      sessionId = typeof payload === 'object' ? String(payload.jti ?? '') : '';
    } catch {
      throw new HttpError(401, 'Invalid or expired token');
    }
    if (!sessionId || !(await sessions.isActive(sessionId, userId))) {
      throw new HttpError(401, 'Invalid or expired token');
    }
    const user = Number.isInteger(userId) ? await users.findById(userId) : null;
    if (!user) throw new HttpError(401, 'Invalid or expired token');
    req.user = user;
    req.authSessionId = sessionId;
    next();
  };
}
