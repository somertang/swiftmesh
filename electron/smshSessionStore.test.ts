import { describe, expect, it } from 'vitest'
import { SmshSessionStore } from './smshSessionStore'
import type { ModelPermissions } from '../src/lib/smsh/permissions'

const RESTRICTED: ModelPermissions = {
  allowExport: false,
  allowRecordVideo: false,
  allowRecordImages: true,
  allowInspectAssets: false,
  expiresAt: null,
  watermark: 'CONFIDENTIAL',
}

const ALLOW_ALL: ModelPermissions = {
  allowExport: true,
  allowRecordVideo: true,
  allowRecordImages: true,
  allowInspectAssets: true,
  expiresAt: null,
  watermark: null,
}

describe('electron/smshSessionStore', () => {
  it('allows actions without a sessionId when no protected sessions are open', () => {
    const store = new SmshSessionStore()
    expect(store.hasProtectedSessions()).toBe(false)
    expect(store.shouldBlockDevTools()).toBe(false)
    expect(store.shouldEnforceContentProtection()).toBe(false)
    expect(store.authorize(undefined, p => p.allowExport)).toEqual({ ok: true })
  })

  it('denies missing or forged sessionIds while any protected session is open', () => {
    const store = new SmshSessionStore()
    const id = store.createSession('/secret/asset.smsh', RESTRICTED)

    expect(store.hasProtectedSessions()).toBe(true)
    expect(store.shouldBlockDevTools()).toBe(true)
    expect(store.shouldEnforceContentProtection()).toBe(true)

    // Omitting sessionId (e.g. spoofing an unprotected path) must fail closed.
    expect(store.authorize(undefined, p => p.allowExport)).toEqual({
      ok: false,
      reason: 'permission-denied',
    })
    expect(store.authorize('', p => p.allowRecordImages)).toEqual({
      ok: false,
      reason: 'permission-denied',
    })
    // Forged / unknown sessionId must fail closed.
    expect(store.authorize('forged-session-id', p => p.allowExport)).toEqual({
      ok: false,
      reason: 'permission-denied',
    })
    // Real sessionId enforces its own permission flags.
    expect(store.authorize(id, p => p.allowExport)).toEqual({
      ok: false,
      reason: 'permission-denied',
    })
    expect(store.authorize(id, p => p.allowRecordVideo)).toEqual({
      ok: false,
      reason: 'permission-denied',
    })
    expect(store.authorize(id, p => p.allowRecordImages)).toEqual({ ok: true })
  })

  it('denies actions when a protected session has expired', () => {
    const store = new SmshSessionStore()
    const before = new Date('2026-12-09T12:00:00Z').getTime()
    const after = new Date('2026-12-12T12:00:00Z').getTime()
    const id = store.createSession(
      '/secret/expiring.smsh',
      { ...ALLOW_ALL, expiresAt: '2026-12-10' },
      before
    )

    expect(store.authorize(id, p => p.allowExport, before)).toEqual({ ok: true })
    expect(store.authorize(id, p => p.allowExport, after)).toEqual({
      ok: false,
      reason: 'expired',
    })
  })

  it('restores unprotected state once all protected sessions are closed', () => {
    const store = new SmshSessionStore()
    const id = store.createSession('/secret/a.smsh', RESTRICTED)

    expect(store.closeSession(id)).toBe(true)
    expect(store.hasProtectedSessions()).toBe(false)
    expect(store.shouldBlockDevTools()).toBe(false)
    expect(store.shouldEnforceContentProtection()).toBe(false)
    // Closed sessionId is still rejected if passed explicitly.
    expect(store.authorize(id, p => p.allowExport)).toEqual({
      ok: false,
      reason: 'permission-denied',
    })
    // Unprotected calls without sessionId work again.
    expect(store.authorize(undefined, p => p.allowExport)).toEqual({ ok: true })
  })
})
