import { dialog, type BrowserWindow } from 'electron'
import { realpathSync, watch as fsWatch, type FSWatcher } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import type {
  OpenedModel,
  OpenedModelCompanion,
  OpenModelResult,
} from '../src/desktopTypes'
import {
  collectGltfSidecarUris,
  collectMtlTextureUris,
  collectObjMtllibs,
  detectModelFormat,
  isEncryptedModelFileName,
  isFbxTextureFileName,
  MODEL_FORMAT_LIST,
  normalizeAssetPath,
  stemFromName,
} from '../src/lib/modelSource'
import {
  isSmshBytes,
  packBundle,
  unpackBundle,
  SmshFormatError,
} from '../src/lib/smsh/container'
import {
  isPermissionExpired,
  normalizePermissions,
  type ModelPermissions,
} from '../src/lib/smsh/permissions'
import { encryptSmsh, decryptSmsh } from './smshCrypto'
import { addRecentPath } from './recentFiles'
import type { MessageKey } from '../src/i18n/messages'

type ModelWatchEntry = {
  watcher: FSWatcher
  timer: ReturnType<typeof setTimeout> | null
}

const modelWatchers = new Map<string, ModelWatchEntry>()

/** Permissions for unlocked .smsh models, keyed by absolute path (normalized). */
const modelPermissionsByPath = new Map<string, ModelPermissions>()

function normalizePermPath(filePath: string): string {
  let resolved: string
  try {
    resolved = realpathSync.native(filePath)
  } catch {
    resolved = path.resolve(filePath)
  }
  return resolved.replace(/\\/g, '/').toLowerCase()
}

export function rememberPermissions(
  filePath: string,
  permissions: ModelPermissions | undefined
) {
  const key = normalizePermPath(filePath)
  if (permissions) modelPermissionsByPath.set(key, permissions)
  else modelPermissionsByPath.delete(key)
}

function getPermissionsForPath(filePath: string | undefined | null): ModelPermissions | null {
  if (!filePath) return null
  return modelPermissionsByPath.get(normalizePermPath(filePath)) ?? null
}

export function denyUnlessAllowed(
  sourcePath: string | undefined,
  allowed: (p: ModelPermissions) => boolean,
  reason: string
): string | null {
  const trimmed = typeof sourcePath === 'string' ? sourcePath.trim() : ''
  if (!trimmed) {
    for (const perms of modelPermissionsByPath.values()) {
      if (isPermissionExpired(perms) || !allowed(perms)) return reason
    }
    return null
  }
  const perms = getPermissionsForPath(trimmed)
  if (!perms) return null
  if (isPermissionExpired(perms) || !allowed(perms)) return reason
  return null
}

function normalizeWatchPath(filePath: string): string {
  return path.normalize(filePath.trim())
}

export function clearModelWatchers() {
  for (const entry of modelWatchers.values()) {
    if (entry.timer) clearTimeout(entry.timer)
    entry.watcher.close()
  }
  modelWatchers.clear()
}

export function syncModelWatchers(
  paths: string[],
  getMainWindow: () => BrowserWindow | null
) {
  const wanted = new Set(
    paths
      .filter(p => typeof p === 'string' && p.trim() && path.isAbsolute(p))
      .map(normalizeWatchPath)
  )

  for (const [watched, entry] of modelWatchers) {
    if (wanted.has(watched)) continue
    if (entry.timer) clearTimeout(entry.timer)
    entry.watcher.close()
    modelWatchers.delete(watched)
  }

  for (const filePath of wanted) {
    if (modelWatchers.has(filePath)) continue
    try {
      const watcher = fsWatch(filePath, () => {
        const entry = modelWatchers.get(filePath)
        if (!entry) return
        if (entry.timer) clearTimeout(entry.timer)
        entry.timer = setTimeout(() => {
          entry.timer = null
          getMainWindow()?.webContents.send('desktop:model-file-changed', filePath)
        }, 400)
      })
      watcher.on('error', () => {
        const entry = modelWatchers.get(filePath)
        if (!entry) return
        if (entry.timer) clearTimeout(entry.timer)
        entry.watcher.close()
        modelWatchers.delete(filePath)
      })
      modelWatchers.set(filePath, { watcher, timer: null })
    } catch {
      /* Missing path or unsupported watch — skip. */
    }
  }
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

async function readCompanionFile(
  baseDir: string,
  relativePath: string
): Promise<OpenedModelCompanion> {
  const normalized = normalizeAssetPath(relativePath)
  const absolute = path.resolve(baseDir, normalized)
  const relative = path.relative(baseDir, absolute)
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Invalid sidecar path: ${relativePath}`)
  }
  const [baseRealDir, targetRealPath] = await Promise.all([
    fs.realpath(baseDir),
    fs.realpath(absolute),
  ])
  const realRelative = path.relative(baseRealDir, targetRealPath)
  if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) {
    throw new Error(`Invalid sidecar path: ${relativePath}`)
  }
  const buffer = await fs.readFile(targetRealPath)
  return { relativePath: normalized, data: toArrayBuffer(buffer) }
}

async function collectSidecars(
  filePath: string,
  format: NonNullable<ReturnType<typeof detectModelFormat>>,
  mainData: ArrayBuffer
): Promise<OpenedModelCompanion[]> {
  const baseDir = path.dirname(filePath)
  const companions: OpenedModelCompanion[] = []
  const seen = new Set<string>()

  const add = async (uri: string) => {
    const key = normalizeAssetPath(uri).toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    companions.push(await readCompanionFile(baseDir, uri))
  }

  if (format === 'glb') return companions

  if (format === 'gltf') {
    let json: unknown
    try {
      json = JSON.parse(new TextDecoder('utf-8').decode(mainData))
    } catch {
      throw new Error('Invalid .gltf file (JSON parse failed).')
    }
    for (const uri of collectGltfSidecarUris(json)) {
      try {
        await add(uri)
      } catch (err) {
        throw new Error(
          `Missing glTF dependency "${uri}": ${err instanceof Error ? err.message : String(err)}`
        )
      }
    }
    return companions
  }

  if (format === 'fbx') {
    const stem = stemFromName(filePath)
    try {
      const entries = await fs.readdir(baseDir, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isFile() || !isFbxTextureFileName(entry.name)) continue
        try {
          await add(entry.name)
        } catch {
          /* optional textures */
        }
      }
    } catch {
      /* ignore unreadable directory */
    }
    const fbmDir = path.join(baseDir, `${stem}.fbm`)
    try {
      const fbmEntries = await fs.readdir(fbmDir, { withFileTypes: true })
      for (const entry of fbmEntries) {
        if (!entry.isFile() || !isFbxTextureFileName(entry.name)) continue
        try {
          await add(`${stem}.fbm/${entry.name}`)
        } catch {
          /* optional textures */
        }
      }
    } catch {
      /* no .fbm folder */
    }
    return companions
  }

  if (format !== 'obj') return companions

  const objText = new TextDecoder('utf-8').decode(mainData)
  for (const mtl of collectObjMtllibs(objText)) {
    try {
      await add(mtl)
    } catch (err) {
      throw new Error(
        `Missing MTL "${mtl}": ${err instanceof Error ? err.message : String(err)}`
      )
    }
    const mtlCompanion = companions.find(c => c.relativePath === normalizeAssetPath(mtl))
    if (!mtlCompanion) continue
    const mtlText = new TextDecoder('utf-8').decode(mtlCompanion.data)
    for (const tex of collectMtlTextureUris(mtlText)) {
      try {
        await add(tex)
      } catch (err) {
        throw new Error(
          `Missing texture "${tex}": ${err instanceof Error ? err.message : String(err)}`
        )
      }
    }
  }
  return companions
}

async function peekSmshMagic(filePath: string): Promise<boolean> {
  const handle = await fs.open(filePath, 'r')
  try {
    const buf = Buffer.alloc(6)
    const { bytesRead } = await handle.read(buf, 0, 6, 0)
    if (bytesRead < 6) return false
    return isSmshBytes(new Uint8Array(buf.buffer, buf.byteOffset, 6))
  } finally {
    await handle.close()
  }
}

export async function readModelFile(filePath: string): Promise<OpenModelResult> {
  if (isEncryptedModelFileName(filePath)) {
    return {
      kind: 'locked',
      name: path.basename(filePath),
      path: filePath,
    }
  }

  const format = detectModelFormat(filePath)
  if (!format) {
    if (await peekSmshMagic(filePath)) {
      return {
        kind: 'locked',
        name: path.basename(filePath),
        path: filePath,
      }
    }
    throw new Error(`Not a supported model file (${MODEL_FORMAT_LIST})`)
  }

  const buffer = await fs.readFile(filePath)
  if (isSmshBytes(new Uint8Array(buffer.buffer, buffer.byteOffset, Math.min(6, buffer.byteLength)))) {
    return {
      kind: 'locked',
      name: path.basename(filePath),
      path: filePath,
    }
  }

  const data = toArrayBuffer(buffer)
  const companions = await collectSidecars(filePath, format, data)
  return {
    kind: 'model',
    name: path.basename(filePath),
    path: filePath,
    data,
    format,
    companions,
  }
}

export async function unlockModelFile(
  filePath: string,
  password: string,
  onRecentAdded: () => void
): Promise<
  | { ok: true; model: OpenedModel }
  | { ok: false; reason: 'bad-password' | 'expired' | string }
> {
  try {
    const buffer = await fs.readFile(filePath)
    const fileBytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
    let decrypted: Awaited<ReturnType<typeof decryptSmsh>>
    try {
      decrypted = await decryptSmsh(fileBytes, password)
    } catch (err) {
      if (err instanceof SmshFormatError) {
        return { ok: false, reason: 'bad-password' }
      }
      throw err
    }

    const permissions = normalizePermissions(decrypted.permissions)
    if (isPermissionExpired(permissions)) {
      return { ok: false, reason: 'expired' }
    }

    const bundle = unpackBundle(decrypted.plaintext)
    const mainEntry = bundle.entries.find(e => e.path === bundle.manifest.mainPath)
    if (!mainEntry) {
      return { ok: false, reason: 'Bundle missing main entry' }
    }

    const companions: OpenedModelCompanion[] = bundle.entries
      .filter(e => e.path !== bundle.manifest.mainPath)
      .map(e => ({
        relativePath: e.path,
        data: toArrayBuffer(e.data),
      }))

    const model: OpenedModel = {
      name: path.basename(filePath),
      path: filePath,
      data: toArrayBuffer(mainEntry.data),
      format: bundle.manifest.format,
      companions,
      permissions,
    }

    rememberPermissions(filePath, permissions)
    await addRecentPath(filePath)
    onRecentAdded()
    return { ok: true, model }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { ok: false, reason }
  }
}

async function buildEncryptedSmshBytes(
  sourcePath: string,
  password: string,
  permissions: ModelPermissions
): Promise<Uint8Array> {
  const opened = await readModelFile(sourcePath)
  if (opened.kind !== 'model') {
    throw new Error('Source is not a plain model file')
  }

  const mainPath = opened.name || path.basename(sourcePath)
  const entries = [
    { path: mainPath, data: new Uint8Array(opened.data) },
    ...(opened.companions ?? []).map(c => ({
      path: c.relativePath,
      data: new Uint8Array(c.data),
    })),
  ]
  const plaintext = packBundle({
    manifest: {
      format: opened.format,
      mainPath,
      entries: entries.map(e => ({ path: e.path, byteLength: e.data.byteLength })),
    },
    entries,
  })

  return encryptSmsh({ plaintext, password, permissions: normalizePermissions(permissions) })
}

export async function encryptModelFile(payload: {
  sourcePath: string
  password: string
  permissions: ModelPermissions
  win: BrowserWindow | null
  t: (key: MessageKey) => string
}): Promise<{ ok: true; path: string } | { ok: false; reason: string }> {
  if (!payload.win) return { ok: false, reason: 'No window' }

  const sourcePath = typeof payload?.sourcePath === 'string' ? payload.sourcePath.trim() : ''
  if (!sourcePath) return { ok: false, reason: 'Missing source path' }
  if (isEncryptedModelFileName(sourcePath)) {
    return { ok: false, reason: 'Source is already an encrypted .smsh file' }
  }

  const password = typeof payload?.password === 'string' ? payload.password : ''
  if (!password) return { ok: false, reason: 'Missing password' }

  try {
    const encrypted = await buildEncryptedSmshBytes(sourcePath, password, payload.permissions)

    const stem = stemFromName(sourcePath).replace(/[<>:"/\\|?*]/g, '_') || 'model'
    const result = await dialog.showSaveDialog(payload.win, {
      title: payload.t('menu.encryptDialogTitle'),
      defaultPath: `${stem}.smsh`,
      filters: [{ name: payload.t('menu.filterSmsh'), extensions: ['smsh'] }],
    })
    if (result.canceled || !result.filePath) {
      return { ok: false, reason: 'canceled' }
    }
    const outPath = result.filePath.toLowerCase().endsWith('.smsh')
      ? result.filePath
      : `${result.filePath}.smsh`

    await fs.writeFile(outPath, Buffer.from(encrypted))
    return { ok: true, path: outPath }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { ok: false, reason }
  }
}
