const sessionKey = 'araw-session-active-v1';
const legacyTokenKey = 'araw-session-token-v1';

function storage(kind: 'sessionStorage' | 'localStorage'): Storage | undefined {
  try { return globalThis[kind]; } catch { return undefined; }
}

function read(kind: 'sessionStorage' | 'localStorage', key: string) {
  try { return storage(kind)?.getItem(key) ?? null; } catch { return null; }
}

export function clearLegacyToken(): void {
  for (const kind of ['sessionStorage', 'localStorage'] as const) {
    try { storage(kind)?.removeItem(legacyTokenKey); } catch { /* The server will reject old bearer tokens. */ }
  }
}

export const readSession = () => {
  clearLegacyToken();
  return read('sessionStorage', sessionKey) === '1' || read('localStorage', sessionKey) === '1';
};

export function clearSession(): void {
  for (const kind of ['sessionStorage', 'localStorage'] as const) {
    try { storage(kind)?.removeItem(sessionKey); } catch { /* The HttpOnly cookie is revoked by the API. */ }
  }
}

export function writeSession(remember: boolean): boolean {
  clearSession();
  try {
    const store = storage(remember ? 'localStorage' : 'sessionStorage');
    if (!store) return false;
    store.setItem(sessionKey, '1');
    return true;
  } catch { return false; }
}

export { sessionKey };
