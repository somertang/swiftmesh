/**
 * Main-process session registry for unlocked `.smsh` protected models.
 * Permissions are bound strictly to opaque main-issued session IDs, never to
 * renderer-supplied file paths.
 *
 * Pure module (no `electron` imports) so it is directly unit-testable under Vitest.
 */
import crypto from 'node:crypto'
import {
  isPermissionExpired,
  normalizePermissions,
  type ModelPermissions,
} from '../src/lib/smsh/permissions'

export type ProtectedSessionRecord = {
  id: string
  filePath: string
  permissions: ModelPermissions
  createdAt: number
}

export type SessionAuthResult =
  | { ok: true }
  | { ok: false; reason: 'permission-denied' | 'expired' }

export class SmshSessionStore {
  private readonly sessions = new Map<string, ProtectedSessionRecord>()

  createSession(filePath: string, permissions: ModelPermissions, now = Date.now()): string {
    const id = crypto.randomUUID()
    this.sessions.set(id, {
      id,
      filePath,
      permissions: normalizePermissions(permissions),
      createdAt: now,
    })
    return id
  }

  getSession(sessionId: string): ProtectedSessionRecord | undefined {
    return this.sessions.get(sessionId)
  }

  closeSession(sessionId: string): boolean {
    return this.sessions.delete(sessionId)
  }

  clearAll(): void {
    this.sessions.clear()
  }

  get size(): number {
    return this.sessions.size
  }

  hasProtectedSessions(): boolean {
    return this.sessions.size > 0
  }

  shouldBlockDevTools(): boolean {
    return this.hasProtectedSessions()
  }

  shouldEnforceContentProtection(): boolean {
    return this.hasProtectedSessions()
  }

  /**
   * Authorize a sensitive action (export, video/image recording) against
   * main-process session state.
   *
   * Rules:
   * - If `sessionId` is supplied:
   *   - Must resolve to an active session; unknown IDs are denied.
   *   - Must not be expired and must satisfy `allowed(permissions)`.
   * - If `sessionId` is omitted/empty:
   *   - When ANY protected session is active, fail closed (`permission-denied`)
   *     so a compromised renderer cannot bypass permissions by omitting the
   *     session ID or spoofing an unprotected path.
   *   - When no protected sessions are active, allow.
   */
  authorize(
    sessionId: string | undefined | null,
    allowed: (p: ModelPermissions) => boolean,
    now = Date.now()
  ): SessionAuthResult {
    const trimmed = typeof sessionId === 'string' ? sessionId.trim() : ''

    if (!trimmed) {
      if (this.sessions.size > 0) {
        return { ok: false, reason: 'permission-denied' }
      }
      return { ok: true }
    }

    const record = this.sessions.get(trimmed)
    if (!record) {
      return { ok: false, reason: 'permission-denied' }
    }

    if (isPermissionExpired(record.permissions, new Date(now))) {
      return { ok: false, reason: 'expired' }
    }

    if (!allowed(record.permissions)) {
      return { ok: false, reason: 'permission-denied' }
    }

    return { ok: true }
  }
}
