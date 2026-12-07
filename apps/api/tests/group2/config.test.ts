import { describe, expect, it } from 'vitest';
import { getAuthCookieConfig } from '../../src/config.js';

describe('authentication cookie configuration', () => {
  it('uses secure defaults and allows environment-specific cookie values', () => {
    expect(getAuthCookieConfig({})).toEqual({
      name: 'araw_session',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      secure: false,
    });

    expect(getAuthCookieConfig({
      AUTH_COOKIE_NAME: 'session',
      AUTH_COOKIE_PATH: '/api',
      AUTH_COOKIE_SAME_SITE: 'Strict',
      NODE_ENV: 'production',
    })).toEqual({
      name: 'session',
      path: '/api',
      httpOnly: true,
      sameSite: 'Strict',
      secure: true,
    });
  });

  it('rejects invalid cookie settings and insecure SameSite=None', () => {
    expect(() => getAuthCookieConfig({ AUTH_COOKIE_NAME: 'bad;name' })).toThrow(/AUTH_COOKIE_NAME/);
    expect(() => getAuthCookieConfig({ AUTH_COOKIE_PATH: 'api' })).toThrow(/AUTH_COOKIE_PATH/);
    expect(() => getAuthCookieConfig({ AUTH_COOKIE_SAME_SITE: 'cross-site' })).toThrow(/AUTH_COOKIE_SAME_SITE/);
    expect(() => getAuthCookieConfig({ AUTH_COOKIE_SAME_SITE: 'None' })).toThrow(/requires NODE_ENV=production/);
  });
});
