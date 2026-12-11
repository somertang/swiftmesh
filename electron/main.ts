import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, shell } from 'electron'
import { constants as fsConstants } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { OpenModelResult, WindowMenuAction } from '../src/desktopTypes'
import { isModelFileName } from '../src/lib/modelSource'
import { normalizePermissions, type ModelPermissions } from '../src/lib/smsh/permissions'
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
import { isLocale, translate, type Locale, type MessageKey } from '../src/i18n/messages'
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
import { IPC_EVENT, IPC_INVOKE, type IpcEventChannel } from './ipcChannels'
import {
  asAllowedDefaultAppExt,
  asAbsolutePath,
  asBinary,
  asBoundedText,
  asDefaultName,
  asOptionalAbsolutePath,
  asWatchedPaths,
  isExecutableLikePath,
  isHttpUrl,
  isSafeOpenFileExtension,
  isUrlWithinAppBase,
  isWindowMenuAction,
  MAX_CLIPBOARD_TEXT_LENGTH,
  MAX_MODEL_EXPORT_BYTES,
} from './ipcValidation'
import {
  cleanupAllRecordingSessions,
  registerRecordingIpcHandlers,
} from './recordingIpc'
import {
  collectModelPathsFromArgv,
  enqueueShellModelPaths,
  takePendingShellModelPaths,
} from './shellOpenPaths'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const TITLEBAR_OVERLAY_HEIGHT = 44
/** macOS traffic lights at trafficLightPosition.x=14 + button cluster + gap. */
const TRAFFIC_LIGHT_CONTROLS_INSET = 80
const USER_GUIDE_URL = 'https://somertang.github.io/swiftmesh/help/'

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
    mainWindow.webContents.send(IPC_EVENT.modelOpened, file)
  } catch (error) {
    await removeRecentPath(filePath)
    notifyRecentPathsChanged()
    const message = error instanceof Error ? error.message : String(error)
    dialog.showErrorBox(t('menu.recentOpenFailedTitle'), `${filePath}\n\n${message}`)
  }
}

function focusMainWindow() {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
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

function notifyRecentPathsChanged() {
  void loadRecentPaths().then(paths => {
    mainWindow?.webContents.send(IPC_EVENT.recentPathsChanged, paths)
    void rebuildApplicationMenu(paths)
  })
}

function sendToRenderer(channel: IpcEventChannel) {
  mainWindow?.webContents.send(channel)
}

async function openModelFromMenu() {
  const file = await openModelDialog()
  if (!file || !mainWindow) return
  mainWindow.webContents.send(IPC_EVENT.modelOpened, file)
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
    onOpenPreferences: () => sendToRenderer(IPC_EVENT.openPreferences),
    onEncryptModel: () => sendToRenderer(IPC_EVENT.encryptModelRequest),
    onConvertFormat: () => sendToRenderer(IPC_EVENT.convertFormatRequest),
    onAddWatermark: () => sendToRenderer(IPC_EVENT.addWatermarkRequest),
    onToggleStatusBar: () => sendToRenderer(IPC_EVENT.toggleStatusBar),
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

async function openUserGuide() {
  try {
    await shell.openExternal(USER_GUIDE_URL)
  } catch (error) {
    await dialog.showMessageBox({
      type: 'warning',
      title: t('help.openFailedTitle'),
      message: error instanceof Error ? error.message : t('help.openFailedMessage'),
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

const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    focusMainWindow()
    const paths = collectModelPathsFromArgv(argv)
    if (paths.length === 0) return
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

registerRecordingIpcHandlers({
  getMainWindow: () => mainWindow,
  resolveTempRoot,
  t,
  handleMainIpc,
})

handleMainIpc(IPC_INVOKE.openModel, async () => openModelDialog())
handleMainIpc(IPC_INVOKE.takePendingOpenPaths, async () => takePendingShellModelPaths())

handleMainIpc(
  IPC_INVOKE.unlockModel,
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
  IPC_INVOKE.encryptModel,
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

handleMainIpc(IPC_INVOKE.setContentProtection, async (_event, enabled: unknown) => {
  const on = smshSessions.shouldEnforceContentProtection() ? true : Boolean(enabled)
  try {
    mainWindow?.setContentProtection(on)
  } catch (error) {
    console.warn('[content-protection]', error)
  }
})

handleMainIpc(IPC_INVOKE.releaseProtectedSession, async (_event, sessionId: string) => {
  if (typeof sessionId !== 'string' || !sessionId.trim()) return
  smshSessions.closeSession(sessionId.trim())
  syncProtectedWindowGuards()
})

handleMainIpc(IPC_INVOKE.writeClipboardText, async (_event, text: string) => {
  const safeText = asBoundedText(text, MAX_CLIPBOARD_TEXT_LENGTH)
  if (safeText === null) return
  clipboard.writeText(safeText)
})

handleMainIpc(
  IPC_INVOKE.saveModelFile,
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
    const denied = authorizeProtectedAction(payload?.protectedSessionId, p => p.allowExport)
    if (denied) return { ok: false as const, reason: denied }
    const defaultName = asDefaultName(payload?.defaultName, 'model')
    const format = payload?.format === 'gltf' ? 'gltf' : 'glb'
    const dialogTitle =
      typeof payload?.dialogTitle === 'string' && payload.dialogTitle.trim()
        ? payload.dialogTitle.trim().slice(0, 128)
        : t('decimate.saveDialogTitle')
    const filterName = format === 'gltf' ? t('menu.filterGltf') : t('decimate.filterGlb')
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

handleMainIpc(IPC_INVOKE.chooseCacheDir, async () => {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, {
    title: t('prefs.cacheDir.chooseTitle'),
    properties: ['openDirectory', 'createDirectory'],
  })
  if (result.canceled || !result.filePaths[0]) return null
  return result.filePaths[0]
})

handleMainIpc(IPC_INVOKE.setCacheDir, async (_event, dir: string) => {
  const safeDir = asOptionalAbsolutePath(dir)
  if (safeDir === null) return
  appCacheDir = safeDir
})

handleMainIpc(IPC_INVOKE.setWatchedModelPaths, async (_event, paths: string[]) => {
  const safePaths = asWatchedPaths(paths).filter(isModelFileName)
  syncModelWatchers(safePaths, () => mainWindow)
})

handleMainIpc(IPC_INVOKE.readModelPath, async (_event, filePath: string) => {
  const safePath = asAbsolutePath(filePath)
  if (!safePath || !isModelFileName(safePath)) {
    throw new Error('Invalid model path')
  }
  return readModelFileAndRemember(safePath)
})

handleMainIpc(IPC_INVOKE.rememberRecentPath, async (_event, filePath: string) => {
  const safePath = asAbsolutePath(filePath)
  if (!safePath || !isModelFileName(safePath)) return
  await addRecentPath(safePath)
  notifyRecentPathsChanged()
})

handleMainIpc(IPC_INVOKE.getRecentPaths, async () => loadRecentPaths())

handleMainIpc(IPC_INVOKE.setRecentMax, async (_event, max: number) => {
  const paths = await setRecentMax(max)
  notifyRecentPathsChanged()
  return paths
})

handleMainIpc(IPC_INVOKE.clearRecentPaths, async () => {
  const paths = await clearRecentPaths()
  notifyRecentPathsChanged()
  return paths
})

handleMainIpc(IPC_INVOKE.windowMenuAction, async (_event, action: WindowMenuAction) => {
  if (!isWindowMenuAction(action)) return
  await runWindowMenuAction(action)
})

handleMainIpc(IPC_INVOKE.checkForUpdates, async () => {
  await checkForAppUpdates({ silent: false })
})

handleMainIpc(IPC_INVOKE.getAppVersion, async () => getAppVersion())

handleMainIpc(IPC_INVOKE.getUpdateStatus, async () => getUpdateStatus())

handleMainIpc(IPC_INVOKE.installUpdate, async () => quitAndInstallUpdate())

handleMainIpc(IPC_INVOKE.downloadUpdate, async () => {
  const result = await downloadPendingUpdate()
  return result.ok === true
})

handleMainIpc(IPC_INVOKE.dismissUpdate, async () => {
  dismissPendingUpdate()
})

handleMainIpc(IPC_INVOKE.setAutoUpdateEnabled, async (_event, enabled: boolean) => {
  setAutoUpdateEnabled(enabled === true)
  if (enabled === true && app.isPackaged && process.platform !== 'darwin') {
    void checkForAppUpdates({ silent: true })
  }
})

handleMainIpc(IPC_INVOKE.openExternalUrl, async (_event, url: string) => {
  if (typeof url !== 'string' || !isHttpUrl(url)) return
  await shell.openExternal(new URL(url).toString())
})

handleMainIpc(IPC_INVOKE.getWindowChrome, async () => {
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

handleMainIpc(IPC_INVOKE.setLocale, async (_event, locale: string) => {
  if (!isLocale(locale)) return
  applyAppLocale(locale)
})

handleMainIpc(IPC_INVOKE.openDefaultAppsSettings, async (_event, ext?: string) => {
  await openDefaultAppsSettings(asAllowedDefaultAppExt(ext))
})

handleMainIpc(IPC_INVOKE.showItemInFolder, async (_event, filePath: string) => {
  const safePath = asAbsolutePath(filePath)
  if (!safePath) return
  shell.showItemInFolder(safePath)
})

handleMainIpc(IPC_INVOKE.openPath, async (_event, filePath: string) => {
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
