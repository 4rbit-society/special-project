import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getDatabasePool } from '../db/pool.js';

export interface AuthSessionRepository {
  create(id: string, userId: number, expiresAt: Date): Promise<void>;
  isActive(id: string, userId: number): Promise<boolean>;
  revoke(id: string): Promise<void>;
  pinLockUntil(id: string): Promise<number | null>;
  recordPinFailure(id: string): Promise<void>;
  clearPinFailures(id: string): Promise<void>;
}

export class InMemoryAuthSessionRepository implements AuthSessionRepository {
  private readonly sessions = new Map<string, { userId: number; expiresAt: number; revoked: boolean; pinFailures: number; pinLockedUntil: number | null }>();

  async create(id: string, userId: number, expiresAt: Date): Promise<void> {
    this.sessions.set(id, { userId, expiresAt: expiresAt.getTime(), revoked: false, pinFailures: 0, pinLockedUntil: null });
  }

  async isActive(id: string, userId: number): Promise<boolean> {
    const session = this.sessions.get(id);
    return !!session && session.userId === userId && !session.revoked && session.expiresAt > Date.now();
  }

  async revoke(id: string): Promise<void> {
    const session = this.sessions.get(id);
    if (session) session.revoked = true;
  }

  async pinLockUntil(id: string): Promise<number | null> { return this.sessions.get(id)?.pinLockedUntil ?? null; }

  async recordPinFailure(id: string): Promise<void> {
    const session = this.sessions.get(id);
    if (!session) return;
    if (session.pinLockedUntil && session.pinLockedUntil <= Date.now()) { session.pinFailures = 0; session.pinLockedUntil = null; }
    if (session.pinLockedUntil && session.pinLockedUntil > Date.now()) return;
    session.pinFailures++;
    if (session.pinFailures >= 5) session.pinLockedUntil = Date.now() + 5 * 60_000;
  }

  async clearPinFailures(id: string): Promise<void> {
    const session = this.sessions.get(id);
    if (session) { session.pinFailures = 0; session.pinLockedUntil = null; }
  }
}

interface SessionRow extends RowDataPacket { id: string }

export class MySqlAuthSessionRepository implements AuthSessionRepository {
  async create(id: string, userId: number, expiresAt: Date): Promise<void> {
    await getDatabasePool().execute<ResultSetHeader>(
      'INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (?, ?, ?)',
      [id, userId, expiresAt.toISOString().slice(0, 19).replace('T', ' ')],
    );
  }

  async isActive(id: string, userId: number): Promise<boolean> {
    const [rows] = await getDatabasePool().execute<SessionRow[]>(
      'SELECT id FROM auth_sessions WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP() LIMIT 1',
      [id, userId],
    );
    return rows.length > 0;
  }

  async revoke(id: string): Promise<void> {
    await getDatabasePool().execute<ResultSetHeader>(
      'UPDATE auth_sessions SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND revoked_at IS NULL',
      [id],
    );
  }

  async pinLockUntil(id: string): Promise<number | null> {
    const [rows] = await getDatabasePool().execute<Array<RowDataPacket & { pin_locked_until_ms: number | string | null }>>(
      'SELECT UNIX_TIMESTAMP(pin_locked_until) * 1000 AS pin_locked_until_ms FROM auth_sessions WHERE id = ? LIMIT 1', [id],
    );
    const value = rows[0]?.pin_locked_until_ms;
    return value === null || value === undefined ? null : Number(value);
  }

  async recordPinFailure(id: string): Promise<void> {
    await getDatabasePool().execute<ResultSetHeader>(
      `UPDATE auth_sessions
       SET pin_failures = CASE WHEN pin_locked_until > UTC_TIMESTAMP() THEN pin_failures
             WHEN pin_locked_until IS NOT NULL AND pin_locked_until <= UTC_TIMESTAMP() THEN 1 ELSE pin_failures + 1 END,
           pin_locked_until = CASE WHEN pin_locked_until > UTC_TIMESTAMP() THEN pin_locked_until
             WHEN pin_failures >= 5 THEN DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 MINUTE) ELSE NULL END
       WHERE id = ?`, [id],
    );
  }

  async clearPinFailures(id: string): Promise<void> {
    await getDatabasePool().execute<ResultSetHeader>(
      'UPDATE auth_sessions SET pin_failures = 0, pin_locked_until = NULL WHERE id = ?', [id],
    );
  }
}
