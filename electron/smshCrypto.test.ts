import { describe, expect, it } from 'vitest'
import { encryptSmsh, decryptSmsh } from './smshCrypto'
import { DEFAULT_MODEL_PERMISSIONS } from '../src/lib/smsh/permissions'
import { SmshFormatError } from '../src/lib/smsh/container'

const FAST_SCRYPT = { N: 1024, r: 8, p: 1, maxmem: 32 * 1024 * 1024 }

describe('electron/smshCrypto', () => {
  it('round-trips plaintext and permissions', async () => {
    const plaintext = new TextEncoder().encode('hello-protected-mesh-payload')
    const permissions = {
      ...DEFAULT_MODEL_PERMISSIONS,
      allowExport: false,
      watermark: 'PREVIEW',
    }
    const encrypted = await encryptSmsh({
      plaintext,
      password: 'correct-horse-battery-staple',
      permissions,
      scrypt: FAST_SCRYPT,
    })

    const decrypted = await decryptSmsh(encrypted, 'correct-horse-battery-staple')
    expect(Buffer.from(decrypted.plaintext).toString('utf8')).toBe('hello-protected-mesh-payload')
    expect(decrypted.permissions).toEqual(permissions)
  })

  it('rejects wrong password with SmshFormatError', async () => {
    const encrypted = await encryptSmsh({
      plaintext: new Uint8Array([1, 2, 3, 4]),
      password: 'right-password',
      permissions: DEFAULT_MODEL_PERMISSIONS,
      scrypt: FAST_SCRYPT,
    })

    await expect(decryptSmsh(encrypted, 'wrong-password')).rejects.toBeInstanceOf(SmshFormatError)
  })

  it('rejects tampered ciphertext', async () => {
    const encrypted = await encryptSmsh({
      plaintext: new Uint8Array([10, 20, 30, 40, 50]),
      password: 'secret',
      permissions: DEFAULT_MODEL_PERMISSIONS,
      scrypt: FAST_SCRYPT,
    })

    const tampered = new Uint8Array(encrypted)
    tampered[tampered.length - 1] ^= 0xff
    await expect(decryptSmsh(tampered, 'secret')).rejects.toBeInstanceOf(SmshFormatError)
  })
})
