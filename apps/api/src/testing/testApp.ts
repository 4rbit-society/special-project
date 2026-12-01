import request from 'supertest';
import { createApp } from '../app.js';
import { InMemoryGroup5Repository } from '../mocks/group5Repository.js';
import { InMemoryUserRepository } from '../users/userRepository.js';
import { InMemoryAuthSessionRepository } from '../auth/sessionRepository.js';

/**
 * App backed by an in-memory user store with two registered users, logged in
 * through the real auth endpoints. Ids match the mock data owners (alice = 1, bob = 2).
 */
export async function createTestApp() {
  const group5Repository = new InMemoryGroup5Repository();
  const app = createApp(new InMemoryUserRepository(), group5Repository, new InMemoryAuthSessionRepository());

  async function signUp(name: string, role: 'caregiver' | 'ot') {
    const email = `${name.toLowerCase()}@example.com`;
    const password = 'password123';
    await request(app).post('/api/auth/register').send({ name, email, password, role });
    const res = await request(app).post('/api/auth/login').send({ email, password });
    const setCookie = res.headers['set-cookie'];
    const cookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie)?.split(';', 1)[0];
    if (!cookie) throw new Error('Login response did not set the session cookie.');
    return { Cookie: cookie };
  }

  const alice = await signUp('Alice', 'caregiver');
  const bob = await signUp('Bob', 'ot');
  return { app, alice, bob, group5Repository };
}
