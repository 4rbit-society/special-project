import type { Response } from 'express';
import { AUTH_COOKIE_CONFIG } from '../config.js';

export function cookieValue(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(separator + 1).trim()); } catch { return null; }
  }
  return null;
}

export function setAuthCookie(res: Response, token: string, maxAgeSeconds?: number): void {
  const attributes = [`${AUTH_COOKIE_CONFIG.name}=${encodeURIComponent(token)}`, `Path=${AUTH_COOKIE_CONFIG.path}`];
  if (AUTH_COOKIE_CONFIG.httpOnly) attributes.push('HttpOnly');
  attributes.push(`SameSite=${AUTH_COOKIE_CONFIG.sameSite}`);
  if (AUTH_COOKIE_CONFIG.secure) attributes.push('Secure');
  if (maxAgeSeconds !== undefined) attributes.push(`Max-Age=${maxAgeSeconds}`);
  res.setHeader('Set-Cookie', attributes.join('; '));
}

export function clearAuthCookie(res: Response): void {
  const attributes = [`${AUTH_COOKIE_CONFIG.name}=`, `Path=${AUTH_COOKIE_CONFIG.path}`];
  if (AUTH_COOKIE_CONFIG.httpOnly) attributes.push('HttpOnly');
  attributes.push(`SameSite=${AUTH_COOKIE_CONFIG.sameSite}`, 'Max-Age=0');
  if (AUTH_COOKIE_CONFIG.secure) attributes.push('Secure');
  res.setHeader('Set-Cookie', attributes.join('; '));
}
