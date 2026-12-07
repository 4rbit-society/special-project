import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { loginSchema, registerSchema, staffPinSchema, updateStaffPinSchema } from '../auth/schemas.js';
import { clearAuthCookie, cookieValue, setAuthCookie } from '../auth/cookies.js';
import type { AuthSessionRepository } from '../auth/sessionRepository.js';
import { AUTH_COOKIE_CONFIG, getJwtSecret, JWT_EXPIRES_IN, REMEMBERED_SESSION_EXPIRES_IN } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import { requireAuth } from '../middleware/requireAuth.js';
import type { UserRepository } from '../users/userRepository.js';
import { updateProfileSchema } from '@starter/shared';

const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown so login timing doesn't reveal it.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export function authRouter(users: UserRepository, sessions: AuthSessionRepository): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const input = parse(registerSchema, req.body);
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const user = await users.insert({
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
    });
    if (!user) throw new HttpError(409, 'Email is already registered');
    res.status(201).json(user);
  });

  router.post('/login', async (req, res) => {
    const input = parse(loginSchema, req.body);
    const row = await users.findByEmailWithHash(input.email);
    const ok = await bcrypt.compare(input.password, row?.passwordHash ?? DUMMY_HASH);
    if (!row || !ok) throw new HttpError(401, 'Invalid email or password');

    const expiresIn = input.remember ? REMEMBERED_SESSION_EXPIRES_IN : JWT_EXPIRES_IN;
    const maxAgeSeconds = input.remember ? 7 * 24 * 60 * 60 : 60 * 60;
    const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000);
    const sessionId = randomUUID();
    await sessions.create(sessionId, row.id, expiresAt);
    const token = jwt.sign({}, getJwtSecret(), {
      algorithm: 'HS256',
      subject: String(row.id),
      jwtid: sessionId,
      expiresIn,
    });
    setAuthCookie(res, token, input.remember ? maxAgeSeconds : undefined);
    res.json({ user: { id: row.id, name: row.name, email: row.email, role: row.role } });
  });

  router.post('/logout', async (req, res) => {
    const token = cookieValue(req.headers.cookie, AUTH_COOKIE_CONFIG.name);
    let sessionId = '';
    if (token) {
      try {
        const payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
        sessionId = typeof payload === 'object' ? String(payload.jti ?? '') : '';
      } catch { /* Clear an expired or malformed cookie as well. */ }
    }
    if (sessionId) await sessions.revoke(sessionId);
    clearAuthCookie(res);
    res.status(204).end();
  });

  router.get('/me', requireAuth(users, sessions), (req, res) => {
    const { id, name, email, role } = req.user!;
    res.json({ id, name, email, role });
  });

  router.patch('/me', requireAuth(users, sessions), async (req, res) => {
    const { name } = parse(updateProfileSchema, req.body);
    const user = await users.updateName(req.user!.id, name);
    if (!user) throw new HttpError(404, 'User not found');
    res.json(user);
  });

  router.get('/me/pin', requireAuth(users, sessions), async (req, res) => {
    res.json({ configured: Boolean(await users.getStaffPinHash(req.user!.id)) });
  });

  router.put('/me/pin', requireAuth(users, sessions), async (req, res) => {
    const { currentPassword, pin } = parse(updateStaffPinSchema, req.body);
    const credential = await users.findByEmailWithHash(req.user!.email);
    if (!credential || !(await bcrypt.compare(currentPassword, credential.passwordHash))) {
      throw new HttpError(403, 'Invalid password');
    }
    await users.setStaffPinHash(req.user!.id, await bcrypt.hash(pin, BCRYPT_ROUNDS));
    await sessions.clearPinFailures(req.authSessionId!);
    res.json({ configured: true });
  });

  router.post('/me/verify-pin', requireAuth(users, sessions), async (req, res) => {
    const { pin } = parse(staffPinSchema, req.body);
    const lockUntil = await sessions.pinLockUntil(req.authSessionId!);
    if (lockUntil && lockUntil > Date.now()) {
      throw new HttpError(429, 'Too many incorrect PIN attempts. Please wait 5 minutes and try again.');
    }
    const hash = await users.getStaffPinHash(req.user!.id);
    if (!hash) throw new HttpError(409, 'Set up your staff PIN in Settings first.');
    if (!(await bcrypt.compare(pin, hash))) {
      await sessions.recordPinFailure(req.authSessionId!);
      throw new HttpError(403, 'Incorrect staff PIN. Please try again.');
    }
    await sessions.clearPinFailures(req.authSessionId!);
    res.json({ verified: true });
  });

  return router;
}
