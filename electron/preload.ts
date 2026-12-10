import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  DesktopApi,
  ExportProgressEvent,
  ModelPermissions,
  OpenedModel,
  OpenModelResult,
  AppendRecordingFramePayload,
  FinishRecordingSessionPayload,
  SaveRecordingPayload,
  SaveRecordingResult,
  StartRecordingSessionPayload,
  StartRecordingSessionResult,
  UpdateProgressEvent,
  UpdatePromptEvent,
  UpdateStatus,
  WindowChromeInfo,
  WindowMenuAction,
} from '../src/desktopTypes'
import { IPC_EVENT, IPC_INVOKE, type IpcEventChannel } from './ipcChannels'

function subscribeEvent<T>(channel: IpcEventChannel, handler: (data: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, data: T) => handler(data)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

function subscribeSignal(channel: IpcEventChannel, handler: () => void): () => void {
  const listener = () => handler()
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const desktop: DesktopApi = {
  openModel: (): Promise<OpenModelResult | null> => ipcRenderer.invoke(IPC_INVOKE.openModel),

  readModelPath: (filePath: string): Promise<OpenModelResult> =>
    ipcRenderer.invoke(IPC_INVOKE.readModelPath, filePath),

  unlockModel: (payload: {
    path: string
    password: string
  }): Promise<
    | { ok: true; model: OpenedModel }
    | { ok: false; reason: 'bad-password' | 'expired' | string }
  > => ipcRenderer.invoke(IPC_INVOKE.unlockModel, payload),

  encryptModel: (payload: {
    sourcePath: string
    password: string
    permissions: ModelPermissions
  }): Promise<{ ok: true; path: string } | { ok: false; reason: string }> =>
    ipcRenderer.invoke(IPC_INVOKE.encryptModel, payload),

  setContentProtection: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.setContentProtection, enabled),

  releaseProtectedSession: (sessionId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.releaseProtectedSession, sessionId),

  writeClipboardText: (text: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.writeClipboardText, text),

  saveRecording: (payload: SaveRecordingPayload): Promise<SaveRecordingResult> =>
    ipcRenderer.invoke(IPC_INVOKE.saveRecording, payload),

  startRecordingSession: (
    payload: StartRecordingSessionPayload
  ): Promise<StartRecordingSessionResult> =>
    ipcRenderer.invoke(IPC_INVOKE.startRecordingSession, payload),

  appendRecordingFrame: (payload: AppendRecordingFramePayload): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.appendRecordingFrame, payload),

  finishRecordingSession: (payload: FinishRecordingSessionPayload): Promise<SaveRecordingResult> =>
    ipcRenderer.invoke(IPC_INVOKE.finishRecordingSession, payload),

  abortRecordingSession: (sessionId: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.abortRecordingSession, sessionId),

  chooseRecordingOutputDir: (): Promise<string | null> =>
    ipcRenderer.invoke(IPC_INVOKE.chooseRecordingOutputDir),

  pickImagesOutputBase: (payload: {
    defaultName: string
    outputDir?: string
  }): Promise<{ dir: string; stem: string } | null> =>
    ipcRenderer.invoke(IPC_INVOKE.pickImagesOutputBase, payload),

  writeRecordingManifest: (payload: {
    outputDir: string
    fileName: string
    json: string
  }): Promise<{ ok: true; path: string } | { ok: false; reason: string }> =>
    ipcRenderer.invoke(IPC_INVOKE.writeRecordingManifest, payload),

  saveModelFile: (payload: {
    defaultName: string
    data: ArrayBuffer
    sourcePath?: string
    protectedSessionId?: string
    format?: 'glb' | 'gltf'
    dialogTitle?: string
  }): Promise<{ ok: true; path: string } | { ok: false; reason: string }> =>
    ipcRenderer.invoke(IPC_INVOKE.saveModelFile, payload),

  chooseCacheDir: (): Promise<string | null> => ipcRenderer.invoke(IPC_INVOKE.chooseCacheDir),

  setCacheDir: (dir: string): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.setCacheDir, dir),

  showItemInFolder: (filePath: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.showItemInFolder, filePath),

  openPath: (filePath: string): Promise<{ ok: true } | { ok: false; reason: string }> =>
    ipcRenderer.invoke(IPC_INVOKE.openPath, filePath),

  rememberRecentPath: (filePath: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.rememberRecentPath, filePath),

  setLocale: (locale: string): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.setLocale, locale),

  onLocaleChanged: handler => subscribeEvent<string>(IPC_EVENT.localeChanged, handler),
  onToggleStatusBar: handler => subscribeSignal(IPC_EVENT.toggleStatusBar, handler),
  onOpenPreferences: handler => subscribeSignal(IPC_EVENT.openPreferences, handler),
  onConvertFormatRequest: handler => subscribeSignal(IPC_EVENT.convertFormatRequest, handler),
  onAddWatermarkRequest: handler => subscribeSignal(IPC_EVENT.addWatermarkRequest, handler),
  onEncryptModelRequest: handler => subscribeSignal(IPC_EVENT.encryptModelRequest, handler),

  getRecentPaths: (): Promise<string[]> => ipcRenderer.invoke(IPC_INVOKE.getRecentPaths),

  setRecentMax: (max: number): Promise<string[]> =>
    ipcRenderer.invoke(IPC_INVOKE.setRecentMax, max),

  clearRecentPaths: (): Promise<string[]> => ipcRenderer.invoke(IPC_INVOKE.clearRecentPaths),

  onRecentPathsChanged: handler => subscribeEvent<string[]>(IPC_EVENT.recentPathsChanged, handler),

  setWatchedModelPaths: (paths: string[]): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.setWatchedModelPaths, paths),

  onModelFileChanged: handler => subscribeEvent<string>(IPC_EVENT.modelFileChanged, handler),

  getAppVersion: (): Promise<string> => ipcRenderer.invoke(IPC_INVOKE.getAppVersion),

  getUpdateStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke(IPC_INVOKE.getUpdateStatus),

  onUpdateStatus: handler => subscribeEvent<UpdateStatus>(IPC_EVENT.updateStatus, handler),

  checkForUpdates: (): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.checkForUpdates),

  downloadUpdate: (): Promise<boolean> => ipcRenderer.invoke(IPC_INVOKE.downloadUpdate),

  dismissUpdate: (): Promise<void> => ipcRenderer.invoke(IPC_INVOKE.dismissUpdate),

  onUpdatePrompt: handler => subscribeEvent<UpdatePromptEvent>(IPC_EVENT.updatePrompt, handler),

  installUpdate: (): Promise<boolean> => ipcRenderer.invoke(IPC_INVOKE.installUpdate),

  setAutoUpdateEnabled: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.setAutoUpdateEnabled, enabled),

  openExternalUrl: (url: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.openExternalUrl, url),

  onUpdateProgress: handler =>
    subscribeEvent<UpdateProgressEvent>(IPC_EVENT.updateProgress, handler),

  windowMenuAction: (action: WindowMenuAction): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.windowMenuAction, action),

  getWindowChrome: (): Promise<WindowChromeInfo> => ipcRenderer.invoke(IPC_INVOKE.getWindowChrome),

  openDefaultAppsSettings: (ext?: string): Promise<void> =>
    ipcRenderer.invoke(IPC_INVOKE.openDefaultAppsSettings, ext),

  takePendingOpenPaths: (): Promise<string[]> =>
    ipcRenderer.invoke(IPC_INVOKE.takePendingOpenPaths),

  onModelOpened: handler => subscribeEvent<OpenModelResult>(IPC_EVENT.modelOpened, handler),

  onExportProgress: handler =>
    subscribeEvent<ExportProgressEvent>(IPC_EVENT.exportProgress, handler),

  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },
}

contextBridge.exposeInMainWorld('desktop', desktop)
