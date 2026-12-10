/**
 * Pure validators for IPC payloads coming from the renderer.
 * No `electron` imports so this module is unit-testable under Vitest.
 */
import path from 'node:path'
import type {
  RecordingExportFormat,
  RecordingImagesOptions,
  RecordingQuality,
  RecordingSessionFormat,
  WindowMenuAction,
} from '../src/desktopTypes'

export const MAX_PATH_LENGTH = 4096
export const MAX_CLIPBOARD_TEXT_LENGTH = 64 * 1024
export const MAX_WATCHED_MODEL_PATHS = 64
export const MAX_RECORDING_SESSIONS = 2
export const MAX_RECORDING_FRAMES = 100_000
export const MAX_RECORDING_FPS = 240
/** Upper bound for one captured PNG frame (8K RGBA PNG worst case). */
export const MAX_FRAME_BYTES = 256 * 1024 * 1024
/** Upper bound for an in-memory MediaRecorder WebM blob. */
export const MAX_RECORDING_BLOB_BYTES = 2 * 1024 * 1024 * 1024
/** Upper bound for an exported model file. */
export const MAX_MODEL_EXPORT_BYTES = 2 * 1024 * 1024 * 1024
export const MAX_DEFAULT_NAME_LENGTH = 255

const RECORDING_EXPORT_FORMATS: readonly RecordingExportFormat[] = ['mp4', 'webm', 'both']
const RECORDING_SESSION_FORMATS: readonly RecordingSessionFormat[] = [
  ...RECORDING_EXPORT_FORMATS,
  'images',
]
const RECORDING_QUALITIES: readonly RecordingQuality[] = ['standard', 'high', 'maxCompatible']
const WINDOW_MENU_ACTIONS: readonly WindowMenuAction[] = [
  'quit',
  'reload',
  'toggleDevTools',
  'resetZoom',
  'zoomIn',
  'zoomOut',
  'toggleFullscreen',
  'showAbout',
  'openUserGuide',
]

/**
 * Extensions that `shell.openPath` would execute or that act as launchers.
 * We never hand these to the OS, even when they come from our own output registry.
 */
const EXECUTABLE_EXTENSIONS = new Set([
  '.app',
  '.applescript',
  '.bat',
  '.cmd',
  '.com',
  '.command',
  '.cpl',
  '.desktop',
  '.dll',
  '.exe',
  '.hta',
  '.jar',
  '.js',
  '.jse',
  '.lnk',
  '.msc',
  '.msi',
  '.msp',
  '.pif',
  '.pkg',
  '.ps1',
  '.reg',
  '.scf',
  '.scr',
  '.sh',
  '.url',
  '.vbe',
  '.vbs',
  '.workflow',
  '.ws',
  '.wsf',
  '.wsh',
])

export function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

export function isRecordingExportFormat(value: unknown): value is RecordingExportFormat {
  return isOneOf(value, RECORDING_EXPORT_FORMATS)
}

export function isRecordingSessionFormat(value: unknown): value is RecordingSessionFormat {
  return isOneOf(value, RECORDING_SESSION_FORMATS)
}

export function isRecordingQuality(value: unknown): value is RecordingQuality {
  return isOneOf(value, RECORDING_QUALITIES)
}

export function isWindowMenuAction(value: unknown): value is WindowMenuAction {
  return isOneOf(value, WINDOW_MENU_ACTIONS)
}

/** Trimmed absolute path without NUL bytes, or null. */
export function asAbsolutePath(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > MAX_PATH_LENGTH) return null
  if (trimmed.includes('\0')) return null
  if (!path.isAbsolute(trimmed)) return null
  return path.normalize(trimmed)
}

/** Empty string means "unset"; otherwise must be an absolute path. */
export function asOptionalAbsolutePath(value: unknown): string | null {
  if (value == null) return ''
  if (typeof value !== 'string') return null
  if (!value.trim()) return ''
  return asAbsolutePath(value)
}

const SAFE_OPEN_FILE_EXTENSIONS = new Set([
  '.mp4',
  '.webm',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.zip',
  '.json',
  '.glb',
  '.gltf',
  '.obj',
  '.fbx',
  '.smsh',
])

const ALLOWED_DEFAULT_APP_EXTS = new Set(['glb', 'gltf', 'obj', 'fbx', 'smsh'])

export function isExecutableLikePath(filePath: string): boolean {
  return EXECUTABLE_EXTENSIONS.has(path.extname(filePath).toLowerCase())
}

/** True when a file path has an extension SwiftMesh produces or opens (never executables). */
export function isSafeOpenFileExtension(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase()
  return Boolean(ext) && !EXECUTABLE_EXTENSIONS.has(ext) && SAFE_OPEN_FILE_EXTENSIONS.has(ext)
}

export function asAllowedDefaultAppExt(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const normalized = value.trim().replace(/^\./, '').toLowerCase()
  return ALLOWED_DEFAULT_APP_EXTS.has(normalized) ? normalized : undefined
}

export function asDefaultName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  if (!trimmed) return fallback
  return trimmed.slice(0, MAX_DEFAULT_NAME_LENGTH)
}

export function asBoundedText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  if (value.length > maxLength) return null
  return value
}

/** Accept ArrayBuffer / typed array views from structured clone; enforce size bounds. */
export function asBinary(value: unknown, maxBytes: number): Uint8Array | null {
  let view: Uint8Array | null = null
  if (value instanceof ArrayBuffer) view = new Uint8Array(value)
  else if (ArrayBuffer.isView(value)) {
    view = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  }
  if (!view || view.byteLength === 0 || view.byteLength > maxBytes) return null
  return view
}

export function isValidFps(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= MAX_RECORDING_FPS
}

export function isValidFrameIndex(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < MAX_RECORDING_FRAMES
  )
}

export function isValidFrameCount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_RECORDING_FRAMES
  )
}

/** Validate images export options; returns a normalized copy or null. */
export function asRecordingImagesOptions(value: unknown): RecordingImagesOptions | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  if (typeof v.exportSequence !== 'boolean' || typeof v.exportAtlas !== 'boolean') return null
  if (!v.exportSequence && !v.exportAtlas) return null
  if (typeof v.exportBackground !== 'boolean') return null
  if (!isOneOf(v.imageFormat, ['png', 'jpeg', 'webp'] as const)) return null
  if (!isOneOf(v.sequencePackage, ['folder', 'zip'] as const)) return null
  const quality = typeof v.imageQuality === 'number' ? v.imageQuality : NaN
  if (!Number.isFinite(quality) || quality < 1 || quality > 100) return null
  if (v.jpegNoBgMode !== undefined && !isOneOf(v.jpegNoBgMode, ['mask', 'solid'] as const)) {
    return null
  }
  if (
    v.imageFlattenColor !== undefined &&
    (typeof v.imageFlattenColor !== 'string' || v.imageFlattenColor.length > 32)
  ) {
    return null
  }
  if (
    v.atlasPackMode !== undefined &&
    !isOneOf(v.atlasPackMode, ['preserve', 'fitSingle'] as const)
  ) {
    return null
  }
  // Keep unknown-but-typed extras (e.g. atlas edge limits) as long as they are primitives.
  const out: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(v)) {
    const t = typeof entry
    if (t === 'string' || t === 'number' || t === 'boolean' || entry === undefined) {
      out[key] = entry
    }
  }
  return out as RecordingImagesOptions
}

/**
 * True when `url` belongs to the app's own UI.
 * - http(s) base (Vite dev server): same origin.
 * - file: base (packaged `dist/`): same directory prefix.
 */
export function isUrlWithinAppBase(url: string, appBase: string): boolean {
  let target: URL
  let base: URL
  try {
    target = new URL(url)
    base = new URL(appBase)
  } catch {
    return false
  }
  if (base.protocol === 'file:') {
    if (target.protocol !== 'file:') return false
    const baseHref = base.href.endsWith('/') ? base.href : `${base.href}/`
    return target.href.startsWith(baseHref)
  }
  if (base.protocol === 'http:' || base.protocol === 'https:') {
    return target.origin === base.origin
  }
  return false
}

export function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

/** Keep only absolute, unique paths, capped to MAX_WATCHED_MODEL_PATHS. */
export function asWatchedPaths(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of value) {
    const abs = asAbsolutePath(raw)
    if (!abs || seen.has(abs)) continue
    seen.add(abs)
    out.push(abs)
    if (out.length >= MAX_WATCHED_MODEL_PATHS) break
  }
  return out
}
