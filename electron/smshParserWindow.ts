import { app, BrowserWindow, ipcMain, session } from 'electron'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ModelFormat } from '../src/lib/modelSource'
import { isRenderPayload, type RenderPayload } from '../src/lib/smsh/renderPayload'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const PARSER_PARTITION = 'smsh-parser-isolated'
const PARSER_IDLE_MS = 60_000
const PARSER_TIMEOUT_MS = 90_000

type PendingParse = {
  resolve: (payload: RenderPayload) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

let parserWindow: BrowserWindow | null = null
let parserReadyPromise: Promise<BrowserWindow> | null = null
let idleTimer: ReturnType<typeof setTimeout> | null = null
let ipcRegistered = false
let partitionConfigured = false
const pendingParses = new Map<string, PendingParse>()

function clearIdleTimer(): void {
  if (idleTimer) {
    clearTimeout(idleTimer)
    idleTimer = null
  }
}

function scheduleIdleDestroy(): void {
  clearIdleTimer()
  if (pendingParses.size > 0) return
  idleTimer = setTimeout(() => {
    idleTimer = null
    if (pendingParses.size === 0) {
      destroyParserWindow()
    }
  }, PARSER_IDLE_MS)
}

function configureIsolatedPartition(): void {
  if (partitionConfigured) return
  partitionConfigured = true
  const ses = session.fromPartition(PARSER_PARTITION, { cache: false })
  const devOrigin = !app.isPackaged && process.env.VITE_DEV_SERVER_URL
    ? new URL(process.env.VITE_DEV_SERVER_URL).origin
    : null

  ses.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url
    if (url.startsWith('file://') || url.startsWith('blob:') || url.startsWith('data:')) {
      callback({ cancel: false })
      return
    }
    if (devOrigin && url.startsWith(devOrigin)) {
      callback({ cancel: false })
      return
    }
    callback({ cancel: true })
  })
}

function ensureParserIpc(): void {
  if (ipcRegistered) return
  ipcRegistered = true
  ipcMain.handle(
    'smsh-parser:result',
    (
      event,
      res: { requestId?: string; ok?: boolean; payload?: unknown; error?: string }
    ) => {
      if (!parserWindow || parserWindow.isDestroyed() || event.sender !== parserWindow.webContents) {
        throw new Error('Rejected parser IPC: untrusted sender')
      }
      const requestId = typeof res?.requestId === 'string' ? res.requestId : ''
      const pending = pendingParses.get(requestId)
      if (!pending) return
      pendingParses.delete(requestId)
      clearTimeout(pending.timer)
      if (res?.ok === true && isRenderPayload(res.payload)) {
        pending.resolve(res.payload)
      } else {
        pending.reject(new Error(typeof res?.error === 'string' ? res.error : 'Failed to parse protected model'))
      }
      scheduleIdleDestroy()
    }
  )
}

function ensureParserWindow(): Promise<BrowserWindow> {
  if (parserWindow && !parserWindow.isDestroyed() && parserReadyPromise) {
    return parserReadyPromise
  }

  configureIsolatedPartition()
  ensureParserIpc()

  const win = new BrowserWindow({
    width: 64,
    height: 64,
    show: false,
    frame: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'parserPreload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      partition: PARSER_PARTITION,
      backgroundThrottling: false,
    },
  })

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.webContents.on('will-attach-webview', event => event.preventDefault())
  win.webContents.on('devtools-opened', () => {
    win.webContents.closeDevTools()
  })

  win.on('closed', () => {
    clearIdleTimer()
    parserWindow = null
    parserReadyPromise = null
    for (const [id, pending] of pendingParses) {
      clearTimeout(pending.timer)
      pending.reject(new Error('Protected model parser closed unexpectedly'))
      pendingParses.delete(id)
    }
  })

  parserWindow = win
  const isDev = !app.isPackaged
  const devUrl = isDev ? process.env.VITE_DEV_SERVER_URL : undefined

  parserReadyPromise = new Promise<BrowserWindow>((resolve, reject) => {
    win.webContents.once('did-finish-load', () => resolve(win))
    win.webContents.once('did-fail-load', (_e, code, desc) => {
      reject(new Error(`Parser window failed to load (${code}): ${desc}`))
    })
    if (devUrl) {
      const target = new URL('parser.html', devUrl.endsWith('/') ? devUrl : `${devUrl}/`).toString()
      void win.loadURL(target).catch(reject)
    } else {
      const htmlPath = path.join(__dirname, '../dist/parser.html')
      void win.loadFile(htmlPath).catch(reject)
    }
  })

  return parserReadyPromise
}

export function destroyParserWindow(): void {
  clearIdleTimer()
  if (parserWindow && !parserWindow.isDestroyed()) {
    parserWindow.destroy()
  }
  parserWindow = null
  parserReadyPromise = null
}

/**
 * Parse decrypted `.smsh` bundle bytes inside the isolated, sandboxed, offline
 * hidden parser window and return a sanitized RenderPayload (no raw bytes).
 */
export async function parseProtectedBundleInIsolatedWindow(input: {
  format: ModelFormat
  mainData: ArrayBuffer
  companions: Array<{ relativePath: string; data: ArrayBuffer }>
}): Promise<RenderPayload> {
  clearIdleTimer()
  const win = await ensureParserWindow()
  const requestId = crypto.randomUUID()

  return new Promise<RenderPayload>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingParses.delete(requestId)
      scheduleIdleDestroy()
      reject(new Error('Timed out while parsing protected model'))
    }, PARSER_TIMEOUT_MS)

    pendingParses.set(requestId, { resolve, reject, timer })
    win.webContents.send('smsh-parser:parse', {
      requestId,
      format: input.format,
      mainData: input.mainData,
      companions: input.companions,
    })
  })
}
