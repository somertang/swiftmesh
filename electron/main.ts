import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, shell } from 'electron'
import { constants as fsConstants } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  asAllowedDefaultAppExt,
  asAbsolutePath,
  asBinary,
  asBoundedText,
  asDefaultName,
  asOptionalAbsolutePath,
  asRecordingImagesOptions,
  asWatchedPaths,
  isExecutableLikePath,
  isHttpUrl,
  isRecordingExportFormat,
  isRecordingQuality,
  isRecordingSessionFormat,
  isSafeOpenFileExtension,
  isUrlWithinAppBase,
  isValidFps,
  isValidFrameCount,
  isValidFrameIndex,
  isWindowMenuAction,
  MAX_CLIPBOARD_TEXT_LENGTH,
  MAX_FRAME_BYTES,
  MAX_MODEL_EXPORT_BYTES,
  MAX_RECORDING_BLOB_BYTES,
  MAX_RECORDING_FRAMES,
  MAX_RECORDING_SESSIONS,
} from './ipcValidation'
import {
  convertWebmToMp4,
  encodePngFramesToMp4,
  encodePngFramesToWebm,
  verifyEncodedVideo,
} from './ffmpeg'
import { finishImagesExport } from './recordingImages'
import { needsExportMask } from '../src/lib/recordingPresets'
import type {
  AppendRecordingFramePayload,
  FinishRecordingSessionPayload,
  OpenModelResult,
  RecordingExportFormat,
  RecordingImagesOptions,
  RecordingQuality,
  RecordingSessionFormat,
  SaveRecordingPayload,
  StartRecordingSessionPayload,
  WindowMenuAction,
} from '../src/desktopTypes'
import { isModelFileName } from '../src/lib/modelSource'
import {
  normalizePermissions,
  type ModelPermissions,
} from '../src/lib/smsh/permissions'
import {
  authorizeProtectedAction,
  clearModelWatchers,
  encryptModelFile,
  readModelFile,
  smshSessions,
  syncModelWatchers,
  unlockModelFile,
} from './modelFiles'
import { destroyParserWindow } from './smshParserWindow'
import {
  isLocale,
  translate,
  type Locale,
  type MessageKey,
} from '../src/i18n/messages'
import {
  isPreviewTheme,
} from '../src/lib/previewTheme'
import {
  addRecentPath,
  clearRecentPaths,
  loadRecentPaths,
  removeRecentPath,
  setRecentMax,
} from './recentFiles'
import {
  bindUpdaterContext,
  checkForAppUpdates,
  dismissPendingUpdate,
  downloadPendingUpdate,
  getAppVersion,
  getUpdateStatus,
  quitAndInstallUpdate,
  setAutoUpdateEnabled,
} from './updater'
import { buildDarwinApplicationMenu } from './appMenu'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null
let appLocale: Locale = 'en'
/** Preferred cache/temp root from renderer prefs; empty = OS temp. */
let appCacheDir = ''

async function resolveTempRoot(): Promise<string> {
  const dir = appCacheDir.trim()
  if (!dir) return os.tmpdir()
  try {
    await fs.mkdir(dir, { recursive: true })
    await fs.access(dir, fsConstants.W_OK)
    return dir
  } catch {
    return os.tmpdir()
  }
}

function t(key: MessageKey, vars?: Record<string, string | number>) {
  return translate(appLocale, key, vars)
}

type RecordingSession = {
  senderId: number
  tempDir: string
  framesDir: string
  /** Grayscale mask PNGs (JPEG + no background). */
  masksDir?: string
  defaultName: string
  format: RecordingSessionFormat
  quality: RecordingQuality
  fps: number
  images?: RecordingImagesOptions
  receivedFrames: number
}

const recordingSessions = new Map<string, RecordingSession>()

async function abortRecordingSessionById(sessionId: string): Promise<void> {
  const session = recordingSessions.get(sessionId)
  if (!session) return
  recordingSessions.delete(sessionId)
  await fs.rm(session.tempDir, { recursive: true, force: true }).catch(() => undefined)
}

function cleanupAllRecordingSessions(): void {
  for (const sessionId of [...recordingSessions.keys()]) {
    void abortRecordingSessionById(sessionId)
  }
}

function stripVideoExtension(name: string) {
  return name.replace(/\.(webm|mp4)$/i, '')
}

function sanitizeRecordingStem(name: string) {
  const cleaned = name
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, '_')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned || 'turntable'
}

function buildRecordingStem(defaultName: string) {
  return sanitizeRecordingStem(stripVideoExtension(defaultName) || 'turntable')
}

async function isWritableDirectory(dir: string) {
  try {
    const st = await fs.stat(dir)
    if (!st.isDirectory()) return false
    await fs.access(dir, fsConstants.W_OK)
    return true
  } catch {
    return false
  }
}

async function allocateUniqueFilePath(dir: string, stem: string, ext: string) {
  let candidate = path.join(dir, `${stem}.${ext}`)
  let suffix = 1
  for (;;) {
    try {
      await fs.access(candidate)
      candidate = path.join(dir, `${stem}_${suffix}.${ext}`)
      suffix += 1
    } catch {
      return candidate
    }
  }
}

async function allocateUniqueStem(dir: string, stem: string): Promise<string> {
  let candidate = stem
  let suffix = 1
  for (;;) {
    const framesDir = path.join(dir, `${candidate}_frames`)
    const framesZip = path.join(dir, `${candidate}_frames.zip`)
    const atlasProbe = path.join(dir, `${candidate}_atlas_01.png`)
    const atlasProbeJpg = path.join(dir, `${candidate}_atlas_01.jpg`)
    const atlasProbeWebp = path.join(dir, `${candidate}_atlas_01.webp`)
    const atlasMaskProbe = path.join(dir, `${candidate}_atlas_01_mask.png`)
    try {
      await Promise.any([
        fs.access(framesDir),
        fs.access(framesZip),
        fs.access(atlasProbe),
        fs.access(atlasProbeJpg),
        fs.access(atlasProbeWebp),
        fs.access(atlasMaskProbe),
      ])
      candidate = `${stem}_${suffix}`
      suffix += 1
    } catch {
      return candidate
    }
  }
}

async function resolveExplicitOutputDir(
  win: BrowserWindow,
  rawOutputDir: string | undefined
): Promise<{ dir: string; valid: boolean }> {
  const outputDir = typeof rawOutputDir === 'string' ? rawOutputDir.trim() : ''
  if (!outputDir) return { dir: '', valid: false }
  if (await isWritableDirectory(outputDir)) {
    return { dir: outputDir, valid: true }
  }
  await dialog.showMessageBox(win, {
    type: 'warning',
    title: t('record.outputDir.invalidTitle'),
    message: t('record.outputDir.invalidMessage'),
    detail: outputDir,
    buttons: [t('common.ok')],
    defaultId: 0,
  })
  return { dir: outputDir, valid: false }
}

/**
 * Resolve save path: silent write into outputDir when valid; otherwise Save As.
 * Uses the sanitized defaultName stem; allocateUniqueFilePath adds _1/_2 on collision.
 */
async function resolveRecordingSavePath(options: {
  defaultName: string
  format: RecordingExportFormat
  outputDir?: string
}): Promise<string | null> {
  if (!mainWindow) return null

  const stem = buildRecordingStem(options.defaultName)
  const defaultExt = options.format === 'webm' ? 'webm' : 'mp4'
  const filters =
    options.format === 'webm'
      ? [{ name: 'WebM Video', extensions: ['webm'] }]
      : options.format === 'mp4'
        ? [{ name: 'MP4 Video', extensions: ['mp4'] }]
        : [{ name: 'MP4 + WebM', extensions: ['mp4'] }]

  const { dir: outputDir, valid } = await resolveExplicitOutputDir(mainWindow, options.outputDir)
  if (valid) {
    return allocateUniqueFilePath(outputDir, stem, defaultExt)
  }

  const result = await dialog.showSaveDialog(mainWindow, {
    title: t('record.saveDialogTitle'),
    defaultPath: outputDir ? path.join(outputDir, `${stem}.${defaultExt}`) : `${stem}.${defaultExt}`,
    filters,
  })
  if (result.canceled || !result.filePath) return null
  return result.filePath
}

async function resolveImagesOutputBase(options: {
  defaultName: string
  outputDir?: string
}): Promise<{ dir: string; stem: string } | null> {
  if (!mainWindow) return null

  const baseStem = buildRecordingStem(options.defaultName)
  const { dir: outputDir, valid } = await resolveExplicitOutputDir(mainWindow, options.outputDir)
  if (valid) {
    const stem = await allocateUniqueStem(outputDir, baseStem)
    return { dir: outputDir, stem }
  }

  const result = await dialog.showSaveDialog(mainWindow, {
    title: t('record.saveDialogTitle'),
    defaultPath: outputDir ? path.join(outputDir, baseStem) : baseStem,
    filters: [{ name: 'Images export', extensions: ['*'] }],
  })
  if (result.canceled || !result.filePath) return null

  const chosen = result.filePath
  const dir = path.dirname(chosen)
  const rawStem = sanitizeRecordingStem(path.basename(chosen).replace(/\.[^.]+$/, '') || baseStem)
  const stem = await allocateUniqueStem(dir, rawStem || baseStem)
  return { dir, stem }
}

async function readModelFileAndRemember(filePath: string): Promise<OpenModelResult> {
  const model = await readModelFile(filePath)
  await addRecentPath(filePath)
  notifyRecentPathsChanged()
  return model
}

async function openRecentModel(filePath: string) {
  if (!mainWindow) return
  try {
    const file = await readModelFileAndRemember(filePath)
    mainWindow.webContents.send('desktop:model-opened', file)
  } catch (error) {
    await removeRecentPath(filePath)
    notifyRecentPathsChanged()
    const message = error instanceof Error ? error.message : String(error)
    dialog.showErrorBox(t('menu.recentOpenFailedTitle'), `${filePath}\n\n${message}`)
  }
}

/** Paths from OS "Open with" / shell; claimed by the renderer after it is ready. */
let pendingShellModelPaths: string[] = []
/** Once claimed, keep returning the same list (React StrictMode remounts safely). */
let claimedShellModelPaths: string[] | null = null

function collectModelPathsFromArgv(argv: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const execKey = path.resolve(process.execPath).toLowerCase()
  for (const raw of argv) {
    if (!raw || raw.startsWith('-')) continue
    let trimmed = raw.replace(/^"(.+)"$/, '$1')
    if (trimmed === '.' || /electron(\.exe)?$/i.test(trimmed)) continue
    if (/^file:/i.test(trimmed)) {
      try {
        trimmed = fileURLToPath(trimmed)
      } catch {
        continue
      }
    }
    if (!isModelFileName(trimmed)) continue
    const resolved = path.resolve(trimmed)
    const key = resolved.toLowerCase()
    if (key === execKey || seen.has(key)) continue
    seen.add(key)
    out.push(resolved)
  }
  return out
}

function focusMainWindow() {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function enqueueShellModelPaths(filePaths: string[]) {
  for (const filePath of filePaths) {
    const key = filePath.toLowerCase()
    if (pendingShellModelPaths.some(p => p.toLowerCase() === key)) continue
    if (claimedShellModelPaths?.some(p => p.toLowerCase() === key)) continue
    pendingShellModelPaths.push(filePath)
  }
}

function takePendingShellModelPaths(): string[] {
  if (claimedShellModelPaths) return [...claimedShellModelPaths]
  claimedShellModelPaths = pendingShellModelPaths
  pendingShellModelPaths = []
  return [...claimedShellModelPaths]
}

/** Open paths in an already-running window (second-instance / menu). */
async function openModelsInRunningWindow(filePaths: string[]) {
  if (filePaths.length === 0 || !mainWindow) return
  for (const filePath of filePaths) {
    await openRecentModel(filePath)
  }
}

function applyAppLocale(locale: Locale) {
  appLocale = locale
  void rebuildApplicationMenu()
}

const TITLEBAR_OVERLAY_HEIGHT = 44
/** macOS traffic lights at trafficLightPosition.x=14 + button cluster + gap. */
const TRAFFIC_LIGHT_CONTROLS_INSET = 80

function notifyRecentPathsChanged() {
  void loadRecentPaths().then(paths => {
    mainWindow?.webContents.send('desktop:recent-paths-changed', paths)
    void rebuildApplicationMenu(paths)
  })
}

function sendToRenderer(channel: string) {
  mainWindow?.webContents.send(channel)
}

async function openModelFromMenu() {
  const file = await openModelDialog()
  if (!file || !mainWindow) return
  mainWindow.webContents.send('desktop:model-opened', file)
}

/** macOS: system menu bar. Windows/Linux: null (in-window title bar menus). */
async function rebuildApplicationMenu(recentPaths?: string[]) {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }

  const paths = recentPaths ?? (await loadRecentPaths())
  const menu = buildDarwinApplicationMenu({
    t,
    recentPaths: paths,
    isPackaged: app.isPackaged,
    onOpen: () => {
      void openModelFromMenu()
    },
    onOpenRecent: filePath => {
      void openRecentModel(filePath)
    },
    onClearRecent: () => {
      void clearRecentPaths().then(() => notifyRecentPathsChanged())
    },
    onOpenPreferences: () => sendToRenderer('desktop:open-preferences'),
    onEncryptModel: () => sendToRenderer('desktop:encrypt-model-request'),
    onConvertFormat: () => sendToRenderer('desktop:convert-format-request'),
    onAddWatermark: () => sendToRenderer('desktop:add-watermark-request'),
    onToggleStatusBar: () => sendToRenderer('desktop:toggle-status-bar'),
    onReload: () => {
      void runWindowMenuAction('reload')
    },
    onToggleDevTools: () => {
      void runWindowMenuAction('toggleDevTools')
    },
    onResetZoom: () => {
      void runWindowMenuAction('resetZoom')
    },
    onZoomIn: () => {
      void runWindowMenuAction('zoomIn')
    },
    onZoomOut: () => {
      void runWindowMenuAction('zoomOut')
    },
    onToggleFullscreen: () => {
      void runWindowMenuAction('toggleFullscreen')
    },
    onOpenUserGuide: () => {
      void runWindowMenuAction('openUserGuide')
    },
    onCheckForUpdates: () => {
      void checkForAppUpdates({ silent: false })
    },
    onShowAbout: () => {
      void runWindowMenuAction('showAbout')
    },
  })
  Menu.setApplicationMenu(menu)
}

async function runWindowMenuAction(action: WindowMenuAction) {
  if (!mainWindow && action !== 'quit') return
  switch (action) {
    case 'quit':
      app.quit()
      break
    case 'reload':
      mainWindow?.reload()
      break
    case 'toggleDevTools':
      if (smshSessions.shouldBlockDevTools()) break
      mainWindow?.webContents.toggleDevTools()
      break
    case 'resetZoom':
      mainWindow?.webContents.setZoomLevel(0)
      break
    case 'zoomIn':
      if (mainWindow) {
        mainWindow.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() + 0.5)
      }
      break
    case 'zoomOut':
      if (mainWindow) {
        mainWindow.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() - 0.5)
      }
      break
    case 'toggleFullscreen':
      if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen())
      break
    case 'showAbout':
      await showAboutDialog()
      break
    case 'openUserGuide':
      await openUserGuide()
      break
  }
}

async function openDefaultAppsSettings(ext?: string) {
  if (process.platform !== 'win32') {
    const options: Electron.MessageBoxOptions = {
      type: 'info',
      title: t('menu.setDefaultAppUnsupportedTitle'),
      message: t('menu.setDefaultAppUnsupportedBody'),
    }
    if (mainWindow) await dialog.showMessageBox(mainWindow, options)
    else await dialog.showMessageBox(options)
    return
  }

  if (ext) {
    const options: Electron.MessageBoxOptions = {
      type: 'info',
      title: t('menu.setDefaultAppExtHintTitle', { ext }),
      message: t('menu.setDefaultAppExtHintBody', { ext }),
      buttons: [t('menu.setDefaultAppOpen'), t('common.close')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    }
    const result = mainWindow
      ? await dialog.showMessageBox(mainWindow, options)
      : await dialog.showMessageBox(options)
    if (result.response !== 0) return
  }

  const productName = 'SwiftMesh'
  const candidates = [
    `ms-settings:defaultapps?registeredAppMachine=${encodeURIComponent(productName)}`,
    `ms-settings:defaultapps?registeredAppUser=${encodeURIComponent(productName)}`,
    'ms-settings:defaultapps',
  ]
  for (const url of candidates) {
    try {
      await shell.openExternal(url)
      return
    } catch {
      /* try next */
    }
  }
}

function resolveAppIconPath() {
  return app.isPackaged
    ? path.join(__dirname, '../dist/favicon.ico')
    : path.join(__dirname, '../src/assets/logo.png')
}

const USER_GUIDE_URL = 'https://somertang.github.io/swiftmesh/help/'

async function openUserGuide() {
  try {
    await shell.openExternal(USER_GUIDE_URL)
  } catch (error) {
    await dialog.showMessageBox({
      type: 'warning',
      title: t('help.openFailedTitle'),
      message:
        error instanceof Error
          ? error.message
          : t('help.openFailedMessage'),
      buttons: [t('common.close')],
      defaultId: 0,
      noLink: true,
    })
  }
}

async function showAboutDialog() {
  let version = app.getVersion()
  let author = 'Somer Tang'
  try {
    const raw = await fs.readFile(path.join(__dirname, '../package.json'), 'utf8')
    const pkg = JSON.parse(raw) as { version?: string; author?: string }
    if (pkg.version) version = pkg.version
    if (typeof pkg.author === 'string' && pkg.author.trim()) author = pkg.author.trim()
  } catch {
    /* keep fallbacks */
  }

  const detail = t('menu.aboutBody', {
    version,
    author,
    description: t('menu.aboutDescription'),
  })

  const options: Electron.MessageBoxOptions = {
    type: 'info',
    title: t('menu.aboutTitle'),
    message: 'SwiftMesh',
    detail,
    icon: resolveAppIconPath(),
    buttons: ['OK'],
    defaultId: 0,
    noLink: true,
  }

  if (mainWindow) {
    await dialog.showMessageBox(mainWindow, options)
  } else {
    await dialog.showMessageBox(options)
  }
}

async function openModelDialog() {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, {
    title: t('menu.openDialogTitle'),
    properties: ['openFile'],
    filters: [
      { name: t('menu.filterModels'), extensions: ['glb', 'gltf', 'obj', 'fbx', 'smsh'] },
      { name: t('menu.filterGlb'), extensions: ['glb'] },
      { name: t('menu.filterGltf'), extensions: ['gltf'] },
      { name: t('menu.filterObj'), extensions: ['obj'] },
      { name: t('menu.filterFbx'), extensions: ['fbx'] },
      { name: t('menu.filterSmsh'), extensions: ['smsh'] },
    ],
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return readModelFileAndRemember(result.filePaths[0]!)
}

function resolveIndexHtml() {
  return path.join(__dirname, '../dist/index.html')
}

function getAppBaseUrl(): string {
  const isDev = !app.isPackaged
  const devUrl = isDev ? process.env.VITE_DEV_SERVER_URL : undefined
  if (devUrl) return devUrl
  return pathToFileURL(path.dirname(resolveIndexHtml())).href
}

function assertTrustedMainSender(event: Electron.IpcMainInvokeEvent): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    throw new Error('Rejected IPC: no active main window')
  }
  if (event.sender !== mainWindow.webContents) {
    throw new Error('Rejected IPC: untrusted sender')
  }
  if (event.senderFrame !== mainWindow.webContents.mainFrame) {
    throw new Error('Rejected IPC: non-main frame sender')
  }
  const frameUrl = event.senderFrame?.url ?? ''
  if (!isUrlWithinAppBase(frameUrl, getAppBaseUrl())) {
    throw new Error('Rejected IPC: untrusted origin')
  }
}

function syncProtectedWindowGuards(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (smshSessions.shouldBlockDevTools() && mainWindow.webContents.isDevToolsOpened()) {
    mainWindow.webContents.closeDevTools()
  }
  try {
    mainWindow.setContentProtection(smshSessions.shouldEnforceContentProtection())
  } catch (error) {
    console.warn('[content-protection]', error)
  }
}

function handleMainIpc<Args extends unknown[], Result>(
  channel: string,
  handler: (event: Electron.IpcMainInvokeEvent, ...args: Args) => Promise<Result> | Result
): void {
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedMainSender(event)
    return handler(event, ...(args as Args))
  })
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'SwiftMesh',
    icon: resolveAppIconPath(),
    show: false,
    backgroundColor: '#141A21',
    titleBarStyle: 'hidden',
    ...(process.platform === 'win32'
      ? {
          titleBarOverlay: {
            color: '#141A21',
            symbolColor: '#FFFFFF',
            height: TITLEBAR_OVERLAY_HEIGHT,
          },
        }
      : process.platform === 'darwin'
        ? { trafficLightPosition: { x: 14, y: 14 } }
        : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isUrlWithinAppBase(url, getAppBaseUrl())) {
      event.preventDefault()
      if (isHttpUrl(url)) {
        void shell.openExternal(url)
      }
    }
  })

  mainWindow.webContents.on('will-attach-webview', event => {
    event.preventDefault()
  })

  mainWindow.webContents.on('devtools-opened', () => {
    if (smshSessions.shouldBlockDevTools()) {
      mainWindow?.webContents.closeDevTools()
    }
  })

  mainWindow.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) {
      smshSessions.clearAll()
      syncProtectedWindowGuards()
    }
  })

  // Only use Vite dev server while unpackaged. Never trust env in installed builds
  // (a leftover VITE_DEV_SERVER_URL would open DevTools and load a dead localhost page).
  const isDev = !app.isPackaged
  const devUrl = isDev ? process.env.VITE_DEV_SERVER_URL : undefined

  mainWindow.webContents.on('did-fail-load', (_event, code, desc, url) => {
    const message = `Failed to load UI (${code}): ${desc}\nURL: ${url}\nindex: ${resolveIndexHtml()}`
    console.error(message)
    dialog.showErrorBox('SwiftMesh failed to load', message)
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  if (devUrl) {
    void mainWindow.loadURL(devUrl)
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    const indexHtml = resolveIndexHtml()
    void mainWindow.loadFile(indexHtml).catch(error => {
      const message = `loadFile failed:\n${indexHtml}\n${error instanceof Error ? error.message : String(error)}`
      console.error(message)
      dialog.showErrorBox('SwiftMesh failed to load', message)
    })
  }

  mainWindow.on('closed', () => {
    cleanupAllRecordingSessions()
    smshSessions.clearAll()
    destroyParserWindow()
    mainWindow = null
  })
}

async function saveRecordingFiles(
  webmData: ArrayBuffer,
  format: RecordingExportFormat,
  quality: RecordingQuality,
  chosenPath: string
): Promise<string[]> {
  const stemPath = stripVideoExtension(chosenPath)
  const webmPath = `${stemPath}.webm`
  const mp4Path = `${stemPath}.mp4`
  const written: string[] = []
  const tempDir = await fs.mkdtemp(path.join(await resolveTempRoot(), 'swiftmesh-rec-'))
  const tempWebm = path.join(tempDir, 'recording.webm')

  try {
    await fs.writeFile(tempWebm, Buffer.from(webmData))

    if (format === 'webm' || format === 'both') {
      await fs.copyFile(tempWebm, webmPath)
      await verifyEncodedVideo(webmPath, 16 * 1024)
      written.push(webmPath)
    }

    if (format === 'mp4' || format === 'both') {
      await convertWebmToMp4(tempWebm, mp4Path, quality)
      await verifyEncodedVideo(mp4Path, 24 * 1024)
      written.push(mp4Path)
    }
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
  }

  return written
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    focusMainWindow()
    const paths = collectModelPathsFromArgv(argv)
    if (paths.length === 0) return
    // Renderer is already listening when a second instance arrives.
    void openModelsInRunningWindow(paths)
  })

  app.whenReady().then(() => {
    void rebuildApplicationMenu()
    bindUpdaterContext({
      getMainWindow: () => mainWindow,
      getLocale: () => appLocale,
    })
    createWindow()
    const shellPaths = collectModelPathsFromArgv(process.argv)
    if (shellPaths.length > 0) {
      enqueueShellModelPaths(shellPaths)
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('window-all-closed', () => {
  clearModelWatchers()
  cleanupAllRecordingSessions()
  if (process.platform !== 'darwin') app.quit()
})

app.on('will-quit', () => {
  cleanupAllRecordingSessions()
  smshSessions.clearAll()
  destroyParserWindow()
})

handleMainIpc('desktop:open-model', async () => openModelDialog())
handleMainIpc('desktop:open-glb', async () => openModelDialog())
handleMainIpc('desktop:take-pending-open-paths', async () => takePendingShellModelPaths())

handleMainIpc(
  'desktop:unlock-model',
  async (_event, payload: { path?: string; password?: string }) => {
    const filePath = asAbsolutePath(payload?.path)
    const password = asBoundedText(payload?.password, 1024)
    if (!filePath) return { ok: false as const, reason: 'Invalid path' }
    if (!password) return { ok: false as const, reason: 'Missing password' }
    const result = await unlockModelFile(filePath, password, notifyRecentPathsChanged)
    if (result.ok) {
      syncProtectedWindowGuards()
    }
    return result
  }
)

handleMainIpc(
  'desktop:encrypt-model',
  async (
    _event,
    payload: { sourcePath?: string; password?: string; permissions?: ModelPermissions }
  ) => {
    const sourcePath = asAbsolutePath(payload?.sourcePath)
    const password = asBoundedText(payload?.password, 1024)
    if (!sourcePath || !isModelFileName(sourcePath)) {
      return { ok: false as const, reason: 'Invalid source path' }
    }
    if (!password) return { ok: false as const, reason: 'Missing password' }
    return encryptModelFile({
      sourcePath,
      password,
      permissions: normalizePermissions(payload?.permissions),
      win: mainWindow,
      t,
    })
  }
)

handleMainIpc('desktop:set-content-protection', async (_event, enabled: unknown) => {
  const on = smshSessions.shouldEnforceContentProtection() ? true : Boolean(enabled)
  try {
    mainWindow?.setContentProtection(on)
  } catch (error) {
    console.warn('[content-protection]', error)
  }
})

handleMainIpc('desktop:release-protected-session', async (_event, sessionId: string) => {
  if (typeof sessionId !== 'string' || !sessionId.trim()) return
  smshSessions.closeSession(sessionId.trim())
  syncProtectedWindowGuards()
})

handleMainIpc('desktop:write-clipboard-text', async (_event, text: string) => {
  const safeText = asBoundedText(text, MAX_CLIPBOARD_TEXT_LENGTH)
  if (safeText === null) return
  clipboard.writeText(safeText)
})

handleMainIpc(
  'desktop:start-recording-session',
  async (event, payload: StartRecordingSessionPayload) => {
    if (!mainWindow) return { ok: false as const, reason: 'No window' }
    if (!payload || typeof payload !== 'object') {
      return { ok: false as const, reason: 'Invalid recording payload.' }
    }
    if (recordingSessions.size >= MAX_RECORDING_SESSIONS) {
      return { ok: false as const, reason: 'Too many active recording sessions.' }
    }
    if (!isRecordingSessionFormat(payload.format)) {
      return { ok: false as const, reason: 'Invalid recording format.' }
    }
    if (!isRecordingQuality(payload.quality)) {
      return { ok: false as const, reason: 'Invalid recording quality.' }
    }
    if (!isValidFps(payload.fps)) {
      return { ok: false as const, reason: 'Invalid recording FPS.' }
    }
    const sourcePath = asOptionalAbsolutePath(payload.sourcePath)
    if (sourcePath === null) {
      return { ok: false as const, reason: 'Invalid source path.' }
    }
    const defaultName = asDefaultName(payload.defaultName, 'turntable')

    let validatedImages: RecordingImagesOptions | undefined
    if (payload.format === 'images') {
      const denied = authorizeProtectedAction(
        payload.protectedSessionId,
        p => p.allowRecordImages
      )
      if (denied) return { ok: false as const, reason: denied }

      const images = asRecordingImagesOptions(payload.images)
      if (!images) {
        return { ok: false as const, reason: 'Invalid images export options.' }
      }
      validatedImages = images
    } else {
      const denied = authorizeProtectedAction(
        payload.protectedSessionId,
        p => p.allowRecordVideo
      )
      if (denied) return { ok: false as const, reason: denied }
    }

    const sessionId = crypto.randomUUID()
    const tempDir = await fs.mkdtemp(path.join(await resolveTempRoot(), 'swiftmesh-frames-'))
    const framesDir = path.join(tempDir, 'frames')
    await fs.mkdir(framesDir, { recursive: true })

    const wantsMask =
      payload.format === 'images' &&
      validatedImages != null &&
      needsExportMask({
        imageFormat: validatedImages.imageFormat,
        exportBackground: validatedImages.exportBackground,
        jpegNoBgMode: validatedImages.jpegNoBgMode,
      })
    const masksDir = wantsMask ? path.join(tempDir, 'masks') : undefined
    if (masksDir) {
      await fs.mkdir(masksDir, { recursive: true })
    }

    recordingSessions.set(sessionId, {
      senderId: event.sender.id,
      tempDir,
      framesDir,
      masksDir,
      defaultName,
      format: payload.format,
      quality: payload.quality,
      fps: payload.fps,
      images: validatedImages,
      receivedFrames: 0,
    })

    return { ok: true as const, sessionId }
  }
)

handleMainIpc(
  'desktop:append-recording-frame',
  async (event, payload: AppendRecordingFramePayload) => {
    if (!payload || typeof payload !== 'object' || typeof payload.sessionId !== 'string') {
      throw new Error('Invalid frame payload')
    }
    const session = recordingSessions.get(payload.sessionId)
    if (!session || session.senderId !== event.sender.id) {
      throw new Error('Unknown recording session')
    }
    if (!isValidFrameIndex(payload.index)) {
      throw new Error(`Invalid frame index: ${String(payload.index)}`)
    }
    if (session.receivedFrames >= MAX_RECORDING_FRAMES) {
      throw new Error('Recording frame limit exceeded')
    }
    const frameBytes = asBinary(payload.data, MAX_FRAME_BYTES)
    if (!frameBytes) {
      throw new Error('Invalid frame data')
    }

    const indexStr = String(payload.index).padStart(6, '0')
    const framePath = path.join(session.framesDir, `frame_${indexStr}.png`)
    await fs.writeFile(framePath, frameBytes)
    if (payload.maskData !== undefined && session.masksDir) {
      const maskBytes = asBinary(payload.maskData, MAX_FRAME_BYTES)
      if (!maskBytes) {
        throw new Error('Invalid mask frame data')
      }
      const maskPath = path.join(session.masksDir, `frame_${indexStr}_mask.png`)
      await fs.writeFile(maskPath, maskBytes)
    }
    session.receivedFrames += 1
  }
)

handleMainIpc(
  'desktop:abort-recording-session',
  async (event, sessionId: string) => {
    if (typeof sessionId !== 'string' || !sessionId) return
    const session = recordingSessions.get(sessionId)
    if (!session || session.senderId !== event.sender.id) return
    await abortRecordingSessionById(sessionId)
  }
)

handleMainIpc(
  'desktop:finish-recording-session',
  async (event, payload: FinishRecordingSessionPayload) => {
    if (!mainWindow) return { ok: false as const, reason: 'No window' }
    if (!payload || typeof payload !== 'object' || typeof payload.sessionId !== 'string') {
      return { ok: false as const, reason: 'Invalid finish payload.' }
    }

    const session = recordingSessions.get(payload.sessionId)
    if (!session || session.senderId !== event.sender.id) {
      return { ok: false as const, reason: 'Unknown recording session' }
    }

    try {
      const { tempDir, framesDir, defaultName, format, quality, fps, images } = session
      const outputFps = typeof payload.fps === 'number' && payload.fps > 0 ? payload.fps : fps
      if (!isValidFps(outputFps)) {
        return { ok: false as const, reason: 'Invalid recording FPS.' }
      }
      if (!isValidFrameCount(payload.frameCount)) {
        return { ok: false as const, reason: 'No frames captured; recording failed.' }
      }
      const outputDir = asOptionalAbsolutePath(payload.outputDir)
      if (outputDir === null) {
        return { ok: false as const, reason: 'Invalid output directory.' }
      }

      const sendProgress = (stage: string, percent: number) => {
        mainWindow?.webContents.send('export-progress', { stage, percent })
      }

      if (format === 'images') {
        if (!images) {
          return { ok: false as const, reason: 'Missing images export options.' }
        }
        const base = await resolveImagesOutputBase({
          defaultName,
          outputDir: outputDir || undefined,
        })
        if (!base) {
          return { ok: false as const, reason: 'canceled' }
        }

        const result = await finishImagesExport({
          framesDir,
          masksDir: session.masksDir,
          frameCount: payload.frameCount,
          outputDir: base.dir,
          stem: base.stem,
          images,
          onProgress: sendProgress,
        })
        return { ok: true as const, path: result.primaryPath, paths: result.paths }
      }

      const mp4Temp = path.join(tempDir, 'out.mp4')
      const webmTemp = path.join(tempDir, 'out.webm')

      // Encode after all frames are written; then we prompt Save As (UX: "export first").
      const encodeBoth = format === 'both'
      if (format === 'mp4' || encodeBoth) {
        sendProgress('Encoding MP4…', 0)
        await encodePngFramesToMp4({
          framesDir,
          fps: outputFps,
          frameCount: payload.frameCount,
          quality,
          outputPath: mp4Temp,
          onProgress: pct => sendProgress('Encoding MP4…', encodeBoth ? Math.round(pct / 2) : pct),
        })
        await verifyEncodedVideo(mp4Temp, 24 * 1024)
      }
      if (format === 'webm' || encodeBoth) {
        sendProgress('Encoding WebM…', encodeBoth ? 50 : 0)
        await encodePngFramesToWebm({
          framesDir,
          fps: outputFps,
          frameCount: payload.frameCount,
          quality,
          outputPath: webmTemp,
          onProgress: pct => sendProgress('Encoding WebM…', encodeBoth ? 50 + Math.round(pct / 2) : pct),
        })
        await verifyEncodedVideo(webmTemp, 16 * 1024)
      }
      sendProgress('Done', 100)

      const chosenPath = await resolveRecordingSavePath({
        defaultName,
        format,
        outputDir: outputDir || undefined,
      })
      if (!chosenPath) {
        return { ok: false as const, reason: 'canceled' }
      }

      if (format === 'mp4') {
        await fs.copyFile(mp4Temp, chosenPath)
        return { ok: true as const, path: chosenPath, paths: [chosenPath] }
      }

      if (format === 'webm') {
        await fs.copyFile(webmTemp, chosenPath)
        return { ok: true as const, path: chosenPath, paths: [chosenPath] }
      }

      // both
      const outStem = stripVideoExtension(chosenPath)
      const outMp4 = `${outStem}.mp4`
      const outWebm = `${outStem}.webm`
      await fs.copyFile(mp4Temp, outMp4)
      await fs.copyFile(webmTemp, outWebm)
      return { ok: true as const, path: outMp4, paths: [outMp4, outWebm] }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      return { ok: false as const, reason }
    } finally {
      recordingSessions.delete(payload.sessionId)
      await fs.rm(session.tempDir, { recursive: true, force: true }).catch(() => undefined)
    }
  }
)

handleMainIpc(
  'desktop:save-recording',
  async (_event, payload: SaveRecordingPayload) => {
    if (!mainWindow) return { ok: false as const, reason: 'No window' }
    if (!payload || typeof payload !== 'object') {
      return { ok: false as const, reason: 'Invalid recording payload.' }
    }
    if (!isRecordingExportFormat(payload.format)) {
      return { ok: false as const, reason: 'Invalid recording format.' }
    }
    if (!isRecordingQuality(payload.quality)) {
      return { ok: false as const, reason: 'Invalid recording quality.' }
    }
    const sourcePath = asOptionalAbsolutePath(payload.sourcePath)
    if (sourcePath === null) {
      return { ok: false as const, reason: 'Invalid source path.' }
    }
    const outputDir = asOptionalAbsolutePath(payload.outputDir)
    if (outputDir === null) {
      return { ok: false as const, reason: 'Invalid output directory.' }
    }
    const rawBytes = asBinary(payload.data, MAX_RECORDING_BLOB_BYTES)
    if (!rawBytes) {
      return { ok: false as const, reason: 'Invalid recording data.' }
    }
    const denied = authorizeProtectedAction(
      payload.protectedSessionId,
      p => p.allowRecordVideo
    )
    if (denied) return { ok: false as const, reason: denied }

    const format = payload.format
    const chosenPath = await resolveRecordingSavePath({
      defaultName: asDefaultName(payload.defaultName, 'turntable'),
      format,
      outputDir: outputDir || undefined,
    })
    if (!chosenPath) {
      return { ok: false as const, reason: 'canceled' }
    }

    try {
      const arrayBuf = rawBytes.buffer.slice(
        rawBytes.byteOffset,
        rawBytes.byteOffset + rawBytes.byteLength
      ) as ArrayBuffer
      const paths = await saveRecordingFiles(arrayBuf, format, payload.quality, chosenPath)
      const primary = paths.find(p => p.endsWith('.mp4')) ?? paths[0]!
      return { ok: true as const, path: primary, paths }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      return { ok: false as const, reason }
    }
  }
)

handleMainIpc(
  'desktop:pick-images-output-base',
  async (_event, payload: { defaultName?: string; outputDir?: string }) => {
    const defaultName = asDefaultName(payload?.defaultName, 'export')
    const outputDir = asOptionalAbsolutePath(payload?.outputDir)
    if (outputDir === null) return null
    return resolveImagesOutputBase({ defaultName, outputDir })
  }
)

handleMainIpc('desktop:choose-recording-output-dir', async () => {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, {
    title: t('record.outputDir.chooseTitle'),
    properties: ['openDirectory', 'createDirectory'],
  })
  if (result.canceled || !result.filePaths[0]) return null
  return result.filePaths[0]
})

handleMainIpc(
  'desktop:write-recording-manifest',
  async (
    _event,
    payload: { outputDir: string; fileName: string; json: string }
  ): Promise<{ ok: true; path: string } | { ok: false; reason: string }> => {
    const outputDir = asAbsolutePath(payload?.outputDir)
    const fileName = typeof payload?.fileName === 'string' ? payload.fileName.trim() : ''
    const json = asBoundedText(payload?.json, 4 * 1024 * 1024)
    if (!outputDir || !(await isWritableDirectory(outputDir))) {
      return { ok: false as const, reason: 'Invalid output directory' }
    }
    if (!fileName || fileName.includes('..') || /[<>:"/\\|?*]/.test(fileName)) {
      return { ok: false as const, reason: 'Invalid manifest file name' }
    }
    if (!fileName.toLowerCase().endsWith('.json')) {
      return { ok: false as const, reason: 'Manifest must be a .json file' }
    }
    if (json === null) {
      return { ok: false as const, reason: 'Invalid JSON payload' }
    }
    try {
      JSON.parse(json)
    } catch {
      return { ok: false as const, reason: 'Invalid JSON payload' }
    }
    const outPath = path.join(outputDir, fileName)
    await fs.writeFile(outPath, json, 'utf8')
    return { ok: true as const, path: outPath }
  }
)

handleMainIpc(
  'desktop:save-model-file',
  async (
    _event,
    payload: {
      defaultName?: string
      data?: ArrayBuffer
      sourcePath?: string
      protectedSessionId?: string
      format?: 'glb' | 'gltf'
      dialogTitle?: string
    }
  ): Promise<{ ok: true; path: string } | { ok: false; reason: string }> => {
    if (!mainWindow) return { ok: false as const, reason: 'No window' }
    const sourcePath = asOptionalAbsolutePath(payload?.sourcePath)
    if (sourcePath === null) {
      return { ok: false as const, reason: 'Invalid source path' }
    }
    const denied = authorizeProtectedAction(
      payload?.protectedSessionId,
      p => p.allowExport
    )
    if (denied) return { ok: false as const, reason: denied }
    const defaultName = asDefaultName(payload?.defaultName, 'model')
    const format = payload?.format === 'gltf' ? 'gltf' : 'glb'
    const dialogTitle =
      typeof payload?.dialogTitle === 'string' && payload.dialogTitle.trim()
        ? payload.dialogTitle.trim().slice(0, 128)
        : t('decimate.saveDialogTitle')
    const filterName =
      format === 'gltf' ? t('menu.filterGltf') : t('decimate.filterGlb')
    const bytes = asBinary(payload?.data, MAX_MODEL_EXPORT_BYTES)
    if (!bytes) {
      return { ok: false as const, reason: 'Empty file' }
    }
    const stem = (defaultName.replace(/\.[^.]+$/, '') || 'model').replace(/[<>:"/\\|?*]/g, '_')
    const result = await dialog.showSaveDialog(mainWindow, {
      title: dialogTitle,
      defaultPath: `${stem}.${format}`,
      filters: [{ name: filterName, extensions: [format] }],
    })
    if (result.canceled || !result.filePath) {
      return { ok: false as const, reason: 'canceled' }
    }
    const ext = `.${format}`
    const outPath = result.filePath.toLowerCase().endsWith(ext)
      ? result.filePath
      : `${result.filePath}${ext}`
    try {
      await fs.writeFile(outPath, bytes)
      return { ok: true as const, path: outPath }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      return { ok: false as const, reason }
    }
  }
)

handleMainIpc('desktop:choose-cache-dir', async () => {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, {
    title: t('prefs.cacheDir.chooseTitle'),
    properties: ['openDirectory', 'createDirectory'],
  })
  if (result.canceled || !result.filePaths[0]) return null
  return result.filePaths[0]
})

handleMainIpc('desktop:set-cache-dir', async (_event, dir: string) => {
  const safeDir = asOptionalAbsolutePath(dir)
  if (safeDir === null) return
  appCacheDir = safeDir
})

handleMainIpc('desktop:set-watched-model-paths', async (_event, paths: string[]) => {
  const safePaths = asWatchedPaths(paths).filter(isModelFileName)
  syncModelWatchers(safePaths, () => mainWindow)
})

handleMainIpc('desktop:read-model-path', async (_event, filePath: string) => {
  const safePath = asAbsolutePath(filePath)
  if (!safePath || !isModelFileName(safePath)) {
    throw new Error('Invalid model path')
  }
  return readModelFileAndRemember(safePath)
})

handleMainIpc('desktop:read-glb-path', async (_event, filePath: string) => {
  const safePath = asAbsolutePath(filePath)
  if (!safePath || !isModelFileName(safePath)) {
    throw new Error('Invalid model path')
  }
  return readModelFileAndRemember(safePath)
})

handleMainIpc('desktop:remember-recent-path', async (_event, filePath: string) => {
  const safePath = asAbsolutePath(filePath)
  if (!safePath || !isModelFileName(safePath)) return
  await addRecentPath(safePath)
  notifyRecentPathsChanged()
})

handleMainIpc('desktop:get-recent-paths', async () => loadRecentPaths())

handleMainIpc('desktop:set-recent-max', async (_event, max: number) => {
  const paths = await setRecentMax(max)
  notifyRecentPathsChanged()
  return paths
})

handleMainIpc('desktop:clear-recent-paths', async () => {
  const paths = await clearRecentPaths()
  notifyRecentPathsChanged()
  return paths
})

handleMainIpc('desktop:window-menu-action', async (_event, action: WindowMenuAction) => {
  if (!isWindowMenuAction(action)) return
  await runWindowMenuAction(action)
})

handleMainIpc('desktop:check-for-updates', async () => {
  await checkForAppUpdates({ silent: false })
})

handleMainIpc('desktop:get-app-version', async () => getAppVersion())

handleMainIpc('desktop:get-update-status', async () => getUpdateStatus())

handleMainIpc('desktop:install-update', async () => quitAndInstallUpdate())

handleMainIpc('desktop:download-update', async () => {
  const result = await downloadPendingUpdate()
  return result.ok === true
})

handleMainIpc('desktop:dismiss-update', async () => {
  dismissPendingUpdate()
})

handleMainIpc('desktop:set-auto-update-enabled', async (_event, enabled: boolean) => {
  setAutoUpdateEnabled(enabled === true)
  if (enabled === true && app.isPackaged && process.platform !== 'darwin') {
    void checkForAppUpdates({ silent: true })
  }
})

handleMainIpc('desktop:open-external-url', async (_event, url: string) => {
  if (typeof url !== 'string' || !isHttpUrl(url)) return
  await shell.openExternal(new URL(url).toString())
})

handleMainIpc('desktop:get-window-chrome', async () => {
  const platform =
    process.platform === 'darwin' ? 'darwin' : process.platform === 'win32' ? 'win32' : 'linux'
  return {
    platform,
    controlsInsetLeft: platform === 'darwin' ? TRAFFIC_LIGHT_CONTROLS_INSET : 0,
    titleBarOverlay: platform === 'win32',
    overlayHeight: TITLEBAR_OVERLAY_HEIGHT,
    isPackaged: app.isPackaged,
  }
})

handleMainIpc('desktop:set-locale', async (_event, locale: string) => {
  if (!isLocale(locale)) return
  applyAppLocale(locale)
})

handleMainIpc('desktop:set-preview-theme', async (_event, theme: string) => {
  if (!isPreviewTheme(theme)) return
})

handleMainIpc('desktop:open-default-apps-settings', async (_event, ext?: string) => {
  await openDefaultAppsSettings(asAllowedDefaultAppExt(ext))
})

handleMainIpc('desktop:show-item-in-folder', async (_event, filePath: string) => {
  const safePath = asAbsolutePath(filePath)
  if (!safePath) return
  shell.showItemInFolder(safePath)
})

handleMainIpc('desktop:open-path', async (_event, filePath: string) => {
  const safePath = asAbsolutePath(filePath)
  if (!safePath) {
    return { ok: false as const, reason: 'Invalid path' }
  }
  let stat: Awaited<ReturnType<typeof fs.stat>>
  try {
    stat = await fs.stat(safePath)
  } catch {
    return { ok: false as const, reason: 'Path does not exist' }
  }
  if (!stat.isDirectory() && (isExecutableLikePath(safePath) || !isSafeOpenFileExtension(safePath))) {
    return { ok: false as const, reason: 'Unsupported or unsafe file type' }
  }
  const errorMessage = await shell.openPath(safePath)
  if (errorMessage) {
    return { ok: false as const, reason: errorMessage }
  }
  return { ok: true as const }
})
