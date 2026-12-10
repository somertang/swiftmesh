/**
 * Single source of truth for Electron main <-> preload IPC channel names.
 * Imported by main process handlers and preload bridge to eliminate drift.
 */
export const IPC_INVOKE = {
  openModel: 'desktop:open-model',
  takePendingOpenPaths: 'desktop:take-pending-open-paths',
  unlockModel: 'desktop:unlock-model',
  encryptModel: 'desktop:encrypt-model',
  setContentProtection: 'desktop:set-content-protection',
  releaseProtectedSession: 'desktop:release-protected-session',
  writeClipboardText: 'desktop:write-clipboard-text',
  startRecordingSession: 'desktop:start-recording-session',
  appendRecordingFrame: 'desktop:append-recording-frame',
  abortRecordingSession: 'desktop:abort-recording-session',
  finishRecordingSession: 'desktop:finish-recording-session',
  saveRecording: 'desktop:save-recording',
  pickImagesOutputBase: 'desktop:pick-images-output-base',
  chooseRecordingOutputDir: 'desktop:choose-recording-output-dir',
  writeRecordingManifest: 'desktop:write-recording-manifest',
  saveModelFile: 'desktop:save-model-file',
  chooseCacheDir: 'desktop:choose-cache-dir',
  setCacheDir: 'desktop:set-cache-dir',
  setWatchedModelPaths: 'desktop:set-watched-model-paths',
  readModelPath: 'desktop:read-model-path',
  rememberRecentPath: 'desktop:remember-recent-path',
  getRecentPaths: 'desktop:get-recent-paths',
  setRecentMax: 'desktop:set-recent-max',
  clearRecentPaths: 'desktop:clear-recent-paths',
  windowMenuAction: 'desktop:window-menu-action',
  checkForUpdates: 'desktop:check-for-updates',
  getAppVersion: 'desktop:get-app-version',
  getUpdateStatus: 'desktop:get-update-status',
  installUpdate: 'desktop:install-update',
  downloadUpdate: 'desktop:download-update',
  dismissUpdate: 'desktop:dismiss-update',
  setAutoUpdateEnabled: 'desktop:set-auto-update-enabled',
  openExternalUrl: 'desktop:open-external-url',
  getWindowChrome: 'desktop:get-window-chrome',
  setLocale: 'desktop:set-locale',
  openDefaultAppsSettings: 'desktop:open-default-apps-settings',
  showItemInFolder: 'desktop:show-item-in-folder',
  openPath: 'desktop:open-path',
} as const

export const IPC_EVENT = {
  modelOpened: 'desktop:model-opened',
  modelFileChanged: 'desktop:model-file-changed',
  recentPathsChanged: 'desktop:recent-paths-changed',
  localeChanged: 'desktop:locale-changed',
  toggleStatusBar: 'desktop:toggle-status-bar',
  openPreferences: 'desktop:open-preferences',
  convertFormatRequest: 'desktop:convert-format-request',
  addWatermarkRequest: 'desktop:add-watermark-request',
  encryptModelRequest: 'desktop:encrypt-model-request',
  updateStatus: 'desktop:update-status',
  updatePrompt: 'desktop:update-prompt',
  updateProgress: 'desktop:update-progress',
  exportProgress: 'export-progress',
} as const

export type IpcInvokeChannel = (typeof IPC_INVOKE)[keyof typeof IPC_INVOKE]
export type IpcEventChannel = (typeof IPC_EVENT)[keyof typeof IPC_EVENT]
