import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { InMemoryUserRepository } from '../../src/users/userRepository.js';
import { InMemoryAuthSessionRepository } from '../../src/auth/sessionRepository.js';
import { AUTH_COOKIE_CONFIG } from '../../src/config.js';

const valid = { name: 'Ana', email: 'ana@example.com', password: 'password123', role: 'caregiver' };
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  app = createApp(new InMemoryUserRepository(), undefined, new InMemoryAuthSessionRepository());
});

async function loginCookie(): Promise<string> {
  await request(app).post('/api/auth/register').send(valid);
  const res = await request(app).post('/api/auth/login').send({ email: valid.email, password: valid.password });
  return (res.headers['set-cookie'] as string[])[0]!.split(';', 1)[0]!;
}

describe('register', () => {
  it('rejects passwords longer than 72 UTF-8 bytes instead of silently truncating them', async () => {
    const password = 'é'.repeat(36) + 'x';
    const res = await request(app).post('/api/auth/register').send({ ...valid, password });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('72');
  });
  it('accepts exactly 72 UTF-8 bytes and rejects a truncated-password login', async () => {
    const password = '\u00e9'.repeat(36);
    expect((await request(app).post('/api/auth/register').send({ ...valid, password })).status).toBe(201);
    expect((await request(app).post('/api/auth/login').send({ email: valid.email, password })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: valid.email, password: password + 'x' })).status).toBe(400);
  });
  it('creates a user without exposing the hash', async () => {
    const res = await request(app).post('/api/auth/register').send(valid);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 1, name: 'Ana', email: 'ana@example.com', role: 'caregiver' });
  });

  it.each([
    ['missing name', { ...valid, name: '' }],
    ['bad email', { ...valid, email: 'nope' }],
    ['short password', { ...valid, password: 'short' }],
    ['bad role', { ...valid, role: 'admin' }],
    ['no body', undefined],
  ])('rejects %s with 400', async (_label, body) => {
    const res = await request(app).post('/api/auth/register').send(body);
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe('string');
  });

  it('rejects a duplicate email (case-insensitive) with 409', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const res = await request(app).post('/api/auth/register').send({ ...valid, email: 'ANA@example.com' });
    expect(res.status).toBe(409);
  });
});

describe('login', () => {
  it('sets a short-lived HttpOnly cookie and does not expose the token to JavaScript', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const login = await request(app).post('/api/auth/login').send({ email: valid.email, password: valid.password });
    const cookie = (login.headers['set-cookie'] as string[])[0]!;
    const token = cookie.split(';', 1)[0]!.split('=').slice(1).join('=');
    const payload = jwt.decode(token) as { sub: string; iat: number; exp: number };
    expect(payload.sub).toBe('1');
    expect(payload.exp - payload.iat).toBe(3600);
    expect(cookie).toContain(`${AUTH_COOKIE_CONFIG.name}=`);
    expect(cookie).toContain(`Path=${AUTH_COOKIE_CONFIG.path}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain(`SameSite=${AUTH_COOKIE_CONFIG.sameSite}`);
    expect(cookie.includes('Secure')).toBe(AUTH_COOKIE_CONFIG.secure);
    expect(login.body).not.toHaveProperty('token');
  });

  it('gives the same generic 401 for wrong password and unknown email', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const wrong = await request(app).post('/api/auth/login').send({ email: valid.email, password: 'wrongpass1' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'x@example.com', password: 'wrongpass1' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });
});

describe('logout', () => {
  it('clears the configured authentication cookie', async () => {
    const cookie = await loginCookie();
    const response = await request(app).post('/api/auth/logout').set('Cookie', cookie);
    const clearedCookie = (response.headers['set-cookie'] as string[])[0]!;

    expect(response.status).toBe(204);
    expect(clearedCookie).toContain(`${AUTH_COOKIE_CONFIG.name}=`);
    expect(clearedCookie).toContain(`Path=${AUTH_COOKIE_CONFIG.path}`);
    expect(clearedCookie).toContain('HttpOnly');
    expect(clearedCookie).toContain(`SameSite=${AUTH_COOKIE_CONFIG.sameSite}`);
    expect(clearedCookie).toContain('Max-Age=0');
    expect(clearedCookie.includes('Secure')).toBe(AUTH_COOKIE_CONFIG.secure);
  });
});

describe('me / protected routes', () => {
  it('returns id, name, email, role for a valid token', async () => {
    const cookie = await loginCookie();
    const res = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 1, name: 'Ana', email: 'ana@example.com', role: 'caregiver' });
  });

  it('rejects a missing token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  it('rejects a malformed token', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', `${AUTH_COOKIE_CONFIG.name}=garbage`);
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const expired = jwt.sign({}, process.env.JWT_SECRET!, { subject: '1', jwtid: 'expired-session', expiresIn: -10 });
    const res = await request(app).get('/api/auth/me').set('Cookie', `${AUTH_COOKIE_CONFIG.name}=${expired}`);
    expect(res.status).toBe(401);
  });

  it('rejects a token signed with another secret', async () => {
    await loginCookie();
    const forged = jwt.sign({}, 'some-other-secret-value-xx', { subject: '1' });
    const res = await request(app).get('/api/auth/me').set('Cookie', `${AUTH_COOKIE_CONFIG.name}=${forged}`);
    expect(res.status).toBe(401);
  });
});

describe('errors', () => {
  it('keeps the JSON 404 and returns 400 for malformed JSON', async () => {
    expect((await request(app).get('/api/nope')).body).toEqual({ error: 'Not found' });
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON body' });
  });
});
