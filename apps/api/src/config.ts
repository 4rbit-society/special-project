export const JWT_EXPIRES_IN = '1h';
export const REMEMBERED_SESSION_EXPIRES_IN = '7d';

export type AuthCookieSameSite = 'Strict' | 'Lax' | 'None';

export interface AuthCookieConfig {
  name: string;
  path: string;
  httpOnly: true;
  sameSite: AuthCookieSameSite;
  secure: boolean;
}

export function getAuthCookieConfig(environment: NodeJS.ProcessEnv = process.env): AuthCookieConfig {
  const name = environment.AUTH_COOKIE_NAME?.trim() || 'araw_session';
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) {
    throw new Error('AUTH_COOKIE_NAME must be a valid cookie name');
  }

  const path = environment.AUTH_COOKIE_PATH?.trim() || '/';
  if (!path.startsWith('/') || /[\u0000-\u001f\u007f;]/.test(path)) {
    throw new Error('AUTH_COOKIE_PATH must be an absolute cookie path');
  }

  const configuredSameSite = environment.AUTH_COOKIE_SAME_SITE?.trim().toLowerCase() || 'lax';
  const sameSiteValues: Record<string, AuthCookieSameSite> = {
    strict: 'Strict',
    lax: 'Lax',
    none: 'None',
  };
  const sameSite = sameSiteValues[configuredSameSite];
  if (!sameSite) {
    throw new Error('AUTH_COOKIE_SAME_SITE must be Strict, Lax, or None');
  }

  const secure = environment.NODE_ENV === 'production';
  if (sameSite === 'None' && !secure) {
    throw new Error('AUTH_COOKIE_SAME_SITE=None requires NODE_ENV=production so the cookie is Secure');
  }

  return { name, path, httpOnly: true, sameSite, secure };
}

export const AUTH_COOKIE_CONFIG = getAuthCookieConfig();

/** JWT signing secret from the environment (NFR-SEC-01). Never hard-coded. */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET must be set (at least 16 characters). See apps/api/.env.example');
  }
  return secret;
}
