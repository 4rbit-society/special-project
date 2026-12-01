import { afterEach, expect, it, vi } from 'vitest';
import { clearLegacyToken, clearSession, readSession, sessionKey, writeSession } from '../src/lib/session';
function memoryStorage() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => items.set(key, value), removeItem: (key: string) => items.delete(key) };
}
afterEach(() => vi.unstubAllGlobals());
it('logout clears browser session markers', () => {
  const tab = memoryStorage(), local = memoryStorage();
  tab.setItem(sessionKey, '1'); local.setItem(sessionKey, '1');
  vi.stubGlobal('sessionStorage', tab); vi.stubGlobal('localStorage', local);
  clearSession();
  expect(tab.getItem(sessionKey)).toBeNull(); expect(local.getItem(sessionKey)).toBeNull();
});
it('stores only a non-secret marker for a tab-only session', () => {
  const tab = memoryStorage(), local = memoryStorage();
  vi.stubGlobal('sessionStorage', tab); vi.stubGlobal('localStorage', local);
  expect(writeSession(false)).toBe(true);
  expect(readSession()).toBe(true);
  expect(tab.getItem(sessionKey)).toBe('1'); expect(local.getItem(sessionKey)).toBeNull();
});
it('clears legacy bearer tokens and handles unavailable session storage', () => {
  const local = memoryStorage(); local.setItem(sessionKey, '1'); local.setItem('araw-session-token-v1', 'legacy-secret');
  vi.stubGlobal('localStorage', local); vi.stubGlobal('sessionStorage', { getItem() { throw new Error('Storage blocked'); } });
  expect(readSession()).toBe(true);
  expect(local.getItem('araw-session-token-v1')).toBeNull();
  clearLegacyToken();
});
