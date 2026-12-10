import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Alert from '@mui/material/Alert'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type CSSProperties,
} from 'react'
import { ViewerScene, type CaptureHandle, type RecordDrive } from './components/ViewerScene'
import { BlockGridLoader } from './components/BlockGridLoader'
import { ExportProgressModal } from './components/ExportProgressModal'
import { ModelTabBar } from './components/ModelTabBar'
import { AppTitleBar } from './components/AppTitleBar'
import { PreferencesModal } from './components/PreferencesModal'
import { UnlockModelDialog } from './components/UnlockModelDialog'
import { EncryptModelDialog } from './components/EncryptModelDialog'
import { ConvertFormatDialog } from './components/ConvertFormatDialog'
import { WatermarkToolDialog } from './components/WatermarkToolDialog'
import {
  AppToastStack,
  createToastId,
  pushAppToast,
  type AppToastItem,
  type FileSavedTitleKey,
} from './components/AppToastStack'
import { LoadingButton } from './components/LoadingButton'
import {
  UpdateAvailableDialog,
  type UpdateDialogPhase,
} from './components/UpdateAvailableDialog'
import { SceneSettingsPanels, type ScenePanelId } from './components/SceneSettingsPanels'
import { DEFAULT_CAMERA, type CameraProjection } from './config/cameraDefaults'
import { useRecordingWorkflow } from './hooks/useRecordingWorkflow'
import { needsExportMask } from './lib/recordingPresets'
import {
  cloneRecordingPreferences,
  patchPreferences,
  readPreferences,
  type RecordingPreferences,
} from './lib/preferences'
import {
  captureSessionFromTabs,
  readSession,
  writeSession,
} from './lib/sessionRestore'
import type {
  OpenedModel,
  OpenModelResult,
  ModelPermissions,
  UpdatePromptEvent,
} from './desktopTypes'
import { isEncryptedModelFileName, MODEL_FILE_ACCEPT } from './lib/modelSource'
import { ModelResolveError, modelSourceFromFiles, modelSourceFromOpened } from './lib/resolveModelSource'
import { resolveDroppedModelFiles } from './lib/resolveDroppedModel'
import {
  addTabToFocusedGroup,
  createEmptyTab,
  createInitialTabState,
  DEFAULT_SECONDS_PER_REV,
  recordingForTab,
  focusGroup,
  getActiveTab,
  getGroup,
  getGroupTabs,
  canRevealModelPath,
  normalizeIdentityPath,
  openErrorInTabs,
  openModelInTabs,
  patchActiveTab,
  patchTab,
  reorderTabs,
  replaceTabModel,
  revokeAllTabModels,
  revokeTabModel,
  selectTabInGroup,
  splitEditor,
  moveTabToGroup,
  tabTitle,
  unsplitIfNeeded,
  type ModelTab,
  type TabState,
} from './lib/modelTab'
import { withCameraProjection } from './lib/cameraFocus'
import type { WatermarkConfig } from './lib/watermark'
import logoUrl from './assets/logo.png'
import { Icon } from './icons'
import { useT } from './i18n'
import './styles.css'

export default function App() {
  const t = useT()
  const [tabState, setTabState] = useState<TabState>(createInitialTabState)
  const [dragOver, setDragOver] = useState(false)
  const [statusBarVisible, setStatusBarVisible] = useState(
    () => readPreferences().general.statusBarVisible
  )
  const [preferencesOpen, setPreferencesOpen] = useState(false)
  const [updatePrompt, setUpdatePrompt] = useState<UpdatePromptEvent | null>(null)
  const [updatePromptOpen, setUpdatePromptOpen] = useState(false)
  const [updatePromptBusy, setUpdatePromptBusy] = useState(false)
  const [updateDialogPhase, setUpdateDialogPhase] = useState<UpdateDialogPhase>('available')
  const [updateProgressPercent, setUpdateProgressPercent] = useState(0)
  const [updateErrorMessage, setUpdateErrorMessage] = useState('')
  const updateDialogPhaseRef = useRef<UpdateDialogPhase>('available')
  updateDialogPhaseRef.current = updateDialogPhase
  const [recordingEnabled, setRecordingEnabled] = useState(
    () => readPreferences().recording.enabled
  )
  const [recordingPrefs, setRecordingPrefs] = useState<RecordingPreferences>(
    () => cloneRecordingPreferences(readPreferences().recording)
  )
  const recordingPrefsRef = useRef(recordingPrefs)
  recordingPrefsRef.current = recordingPrefs
  const [performancePrefs, setPerformancePrefs] = useState(
    () => readPreferences().performance
  )
  const [appToasts, setAppToasts] = useState<AppToastItem[]>([])
  const [openingModel, setOpeningModel] = useState(false)
  const [lockedPending, setLockedPending] = useState<{ name: string; path: string } | null>(null)
  const [unlockPassword, setUnlockPassword] = useState('')
  const [unlockBusy, setUnlockBusy] = useState(false)
  const [unlockError, setUnlockError] = useState<string | null>(null)
  const [encryptOpen, setEncryptOpen] = useState(false)
  const [encryptBusy, setEncryptBusy] = useState(false)
  const [encryptError, setEncryptError] = useState<string | null>(null)
  const [convertOpen, setConvertOpen] = useState(false)
  const [watermarkOpen, setWatermarkOpen] = useState(false)
  const [watermarkPreview, setWatermarkPreview] = useState<WatermarkConfig | null>(null)
  const [scenePanelByGroup, setScenePanelByGroup] = useState<Record<string, ScenePanelId>>({})
  const [closeInspectSignalByGroup, setCloseInspectSignalByGroup] = useState<Record<string, number>>(
    {}
  )
  const narrowByGroupRef = useRef<Record<string, boolean>>({})
  const leftInspectOpenByGroupRef = useRef<Record<string, boolean>>({})
  const watermarkOpenRef = useRef(watermarkOpen)
  watermarkOpenRef.current = watermarkOpen
  const confirmCloseTabsRef = useRef(readPreferences().general.confirmCloseTabs)
  const sessionPersistReadyRef = useRef(false)
  const autoReloadRef = useRef(readPreferences().performance.autoReloadOnChange)
  autoReloadRef.current = performancePrefs.autoReloadOnChange

  const activeTab = getActiveTab(tabState)
  const {
    model,
    recording,
    exporting,
    exportPhase,
  } = activeTab

  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({})
  const captureHandleRefs = useRef<Record<string, { current: CaptureHandle | null }>>({})
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const tabStateRef = useRef(tabState)
  tabStateRef.current = tabState

  const driveRefs = useRef<Record<string, { current: RecordDrive }>>({})
  const getDriveRef = (groupId: string) =>
    (driveRefs.current[groupId] ??= {
      current: {
        active: false,
        radiansPerSecond: (Math.PI * 2) / DEFAULT_SECONDS_PER_REV,
        onProgress: () => {},
        onComplete: () => {},
      },
    })

  const dismissAppToast = useCallback((id: string) => {
    setAppToasts(prev => prev.filter(toast => toast.id !== id))
  }, [])

  const pushTextToast = useCallback(
    (tip: { severity: 'info' | 'error' | 'success'; message: string; durationMs?: number }) => {
      setAppToasts(prev =>
        pushAppToast(prev, {
          id: createToastId(),
          kind: 'text',
          severity: tip.severity,
          message: tip.message,
          durationMs: tip.durationMs ?? 4000,
        })
      )
    },
    []
  )

  const pushFileSavedToast = useCallback(
    (path: string, titleKey: FileSavedTitleKey, durationMs = 4000, detail?: string) => {
      setAppToasts(prev =>
        pushAppToast(prev, {
          id: createToastId(),
          kind: 'fileSaved',
          path,
          titleKey,
          durationMs,
          detail,
        })
      )
    },
    []
  )

  useEffect(() => {
    const activeGroupIds = new Set(tabState.groups.map(group => group.id))
    for (const key of Object.keys(canvasRefs.current)) {
      if (!activeGroupIds.has(key)) delete canvasRefs.current[key]
    }
    for (const key of Object.keys(captureHandleRefs.current)) {
      if (!activeGroupIds.has(key)) delete captureHandleRefs.current[key]
    }
    for (const key of Object.keys(driveRefs.current)) {
      if (!activeGroupIds.has(key)) delete driveRefs.current[key]
    }
  }, [tabState.groups])

  useEffect(() => {
    return () => {
      revokeAllTabModels(tabStateRef.current.tabs)
    }
  }, [])

  useEffect(() => {
    if (!sessionPersistReadyRef.current) return
    writeSession(captureSessionFromTabs(tabState.tabs))
  }, [tabState.tabs])

  useEffect(() => {
    if (window.desktop) return
    sessionPersistReadyRef.current = true
  }, [])

  useEffect(() => {
    if (!window.desktop?.setRecentMax) return
    void window.desktop.setRecentMax(readPreferences().general.recentFilesMax)
  }, [])

  useEffect(() => {
    if (!window.desktop?.setCacheDir) return
    void window.desktop.setCacheDir(readPreferences().performance.cacheDir)
  }, [])

  useEffect(() => {
    if (!window.desktop?.setWatchedModelPaths) return
    if (!performancePrefs.autoReloadOnChange) {
      void window.desktop.setWatchedModelPaths([])
      return
    }
    const paths = tabState.tabs
      .map(tab => tab.model?.path)
      .filter((p): p is string => Boolean(p && canRevealModelPath(p)))
    void window.desktop.setWatchedModelPaths([...new Set(paths)])
  }, [tabState.tabs, performancePrefs.autoReloadOnChange])

  useEffect(() => {
    if (!window.desktop?.setContentProtection) return
    const hasSmsh = tabState.tabs.some(
      tab => Boolean(tab.model?.path && isEncryptedModelFileName(tab.model.path))
    )
    void window.desktop.setContentProtection(hasSmsh)
    return () => {
      void window.desktop?.setContentProtection?.(false)
    }
  }, [tabState.tabs])

  const confirmCloseTabsWithModels = useCallback(
    (tabs: ModelTab[]) => {
      if (!confirmCloseTabsRef.current) return true
      if (!tabs.some(tab => tab.model)) return true
      return window.confirm(t('prefs.confirmCloseTabs.message'))
    },
    [t]
  )

  const patchActive = useCallback((patch: Partial<(typeof activeTab)>) => {
    setTabState(prev => patchActiveTab(prev, patch))
  }, [])

  const applyOpenedModel = useCallback((file: OpenedModel) => {
    const source = modelSourceFromOpened(file)
    setTabState(prev => openModelInTabs(prev, source, file.permissions))
    canvasRefs.current[tabStateRef.current.focusedGroupId] = null
  }, [])

  const handleOpenResult = useCallback(
    (result: OpenModelResult) => {
      if (result.kind === 'locked') {
        setLockedPending({ name: result.name, path: result.path })
        setUnlockPassword('')
        setUnlockError(null)
        return
      }
      const { kind: _kind, ...opened } = result
      applyOpenedModel(opened)
    },
    [applyOpenedModel]
  )

  const handleUnlockSubmit = useCallback(
    async (password: string) => {
      if (!lockedPending || !window.desktop?.unlockModel) return
      setUnlockBusy(true)
      setUnlockError(null)
      try {
        const result = await window.desktop.unlockModel({
          path: lockedPending.path,
          password,
        })
        if (!result.ok) {
          if (result.reason === 'expired') {
            setUnlockError(t('unlock.expired'))
          } else if (result.reason === 'bad-password') {
            setUnlockError(t('unlock.badPassword'))
          } else {
            setUnlockError(result.reason)
          }
          return
        }
        setLockedPending(null)
        setUnlockPassword('')
        applyOpenedModel(result.model)
      } catch (err) {
        setUnlockError(err instanceof Error ? err.message : t('error.openFileFailed'))
      } finally {
        setUnlockBusy(false)
      }
    },
    [lockedPending, applyOpenedModel, t]
  )

  const handleEncryptSubmit = useCallback(
    async (payload: { password: string; permissions: ModelPermissions }) => {
      const sourcePath = activeTab.model?.path
      if (!sourcePath || !canRevealModelPath(sourcePath) || !window.desktop?.encryptModel) return
      if (isEncryptedModelFileName(sourcePath)) return
      setEncryptBusy(true)
      setEncryptError(null)
      try {
        const result = await window.desktop.encryptModel({
          sourcePath,
          password: payload.password,
          permissions: payload.permissions,
        })
        if (!result.ok) {
          setEncryptError(
            result.reason === 'canceled' ? t('encrypt.canceled') : result.reason
          )
          return
        }
        setEncryptOpen(false)
        pushFileSavedToast(result.path, 'encrypt.savedTitle', 8000)
      } catch (err) {
        setEncryptError(err instanceof Error ? err.message : t('encrypt.failed'))
      } finally {
        setEncryptBusy(false)
      }
    },
    [activeTab.model?.path, pushFileSavedToast, t]
  )

  const applyBrowserFiles = useCallback(async (files: File[] | FileList, nativePath: string | null = null) => {
    try {
      const source = await modelSourceFromFiles(files, nativePath)
      setTabState(prev => openModelInTabs(prev, source))
      canvasRefs.current[tabStateRef.current.focusedGroupId] = null
      if (nativePath && window.desktop?.rememberRecentPath) {
        void window.desktop.rememberRecentPath(nativePath)
      }
    } catch (err) {
      const message =
        err instanceof ModelResolveError
          ? err.message
          : err instanceof Error
            ? err.message
            : t('error.openFailed')
      setTabState(prev => openErrorInTabs(prev, message))
    }
  }, [t])

  const handleOpenModel = useCallback(async () => {
    if (recording || exporting || openingModel) return
    setOpeningModel(true)
    try {
      if (window.desktop) {
        try {
          const file = await window.desktop.openModel()
          if (file) handleOpenResult(file)
        } catch (err) {
          patchActive({ error: err instanceof Error ? err.message : t('error.openFileFailed') })
        }
        return
      }
      fileInputRef.current?.click()
    } finally {
      setOpeningModel(false)
    }
  }, [recording, exporting, openingModel, handleOpenResult, patchActive, t])

  const handleOpenRecentPath = useCallback(
    async (filePath: string) => {
      if (recording || exporting || !window.desktop) return
      try {
        const file = await window.desktop.readModelPath(filePath)
        handleOpenResult(file)
      } catch (err) {
        patchActive({ error: err instanceof Error ? err.message : t('error.openFileFailed') })
      }
    },
    [recording, exporting, handleOpenResult, patchActive, t]
  )

  const reloadModelPath = useCallback(
    async (filePath: string) => {
      if (!window.desktop?.readModelPath || !autoReloadRef.current) return
      const target = normalizeIdentityPath(filePath)
      const tab = tabStateRef.current.tabs.find(
        candidate => candidate.model?.path && normalizeIdentityPath(candidate.model.path) === target
      )
      if (!tab || tab.recording || tab.exporting) return
      try {
        const file = await window.desktop.readModelPath(filePath)
        if (file.kind === 'locked') return
        const source = modelSourceFromOpened(file)
        setTabState(prev => replaceTabModel(prev, tab.id, source, file.permissions))
      } catch (err) {
        const message = err instanceof Error ? err.message : t('error.openFileFailed')
        setTabState(prev => patchTab(prev, tab.id, { error: message, loading: false }))
      }
    },
    [t]
  )

  useEffect(() => {
    if (!window.desktop?.onModelFileChanged) return
    return window.desktop.onModelFileChanged(filePath => {
      void reloadModelPath(filePath)
    })
  }, [reloadModelPath])

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length === 0) return
    const first = files[0]!
    const nativePath = window.desktop?.getPathForFile(first) || null
    if (nativePath && window.desktop && files.length === 1) {
      void window.desktop
        .readModelPath(nativePath)
        .then(handleOpenResult)
        .catch(() => {
          void applyBrowserFiles(files, nativePath)
        })
      return
    }
    void applyBrowserFiles(files, nativePath)
  }

  useEffect(() => {
    if (!window.desktop) return

    const unsub = window.desktop.onModelOpened(file => {
      const tab = getActiveTab(tabStateRef.current)
      if (tab.recording || tab.exporting) return
      handleOpenResult(file)
    })

    let cancelled = false
    void (async () => {
      const openPaths = async (paths: string[]) => {
        for (const filePath of paths) {
          if (cancelled) return
          const tab = getActiveTab(tabStateRef.current)
          if (tab.recording || tab.exporting) return
          try {
            const file = await window.desktop!.readModelPath(filePath)
            if (cancelled) return
            handleOpenResult(file)
          } catch (err) {
            if (cancelled) return
            const message = err instanceof Error ? err.message : t('error.openFileFailed')
            setTabState(prev => openErrorInTabs(prev, message))
          }
        }
      }

      try {
        const pending =
          window.desktop?.takePendingOpenPaths != null
            ? await window.desktop.takePendingOpenPaths()
            : []
        if (cancelled) return
        if (pending.length > 0) {
          await openPaths(pending)
          return
        }

        const { startupBehavior } = readPreferences().general
        if (startupBehavior === 'blank') return

        if (startupBehavior === 'restoreSession') {
          const { modelPaths } = readSession()
          if (modelPaths.length > 0) await openPaths(modelPaths)
          return
        }

        if (startupBehavior === 'openRecent' && window.desktop?.getRecentPaths) {
          const recent = await window.desktop.getRecentPaths()
          if (cancelled || recent.length === 0) return
          await openPaths([recent[0]!])
        }
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) {
          sessionPersistReadyRef.current = true
          writeSession(captureSessionFromTabs(tabStateRef.current.tabs))
        }
      }
    })()

    return () => {
      cancelled = true
      unsub()
    }
  }, [handleOpenResult, t])

  useEffect(() => {
    if (!window.desktop?.onEncryptModelRequest) return
    return window.desktop.onEncryptModelRequest(() => {
      setEncryptError(null)
      setEncryptOpen(true)
    })
  }, [])

  useEffect(() => {
    if (!window.desktop?.onConvertFormatRequest) return
    return window.desktop.onConvertFormatRequest(() => {
      setConvertOpen(true)
    })
  }, [])

  const closeWatermark = useCallback(() => {
    setWatermarkOpen(false)
    setWatermarkPreview(null)
  }, [])

  const openWatermarkTool = useCallback(() => {
    const focusedGroupId = tabStateRef.current.focusedGroupId
    setWatermarkOpen(true)
    if (narrowByGroupRef.current[focusedGroupId]) {
      setScenePanelByGroup(prev => (prev[focusedGroupId] ? { ...prev, [focusedGroupId]: null } : prev))
    }
  }, [])

  const handleLeftPanelWillOpen = useCallback(
    (groupId: string) => {
      if (watermarkOpenRef.current && groupId === tabStateRef.current.focusedGroupId) {
        closeWatermark()
      }
      if (narrowByGroupRef.current[groupId]) {
        setScenePanelByGroup(prev => (prev[groupId] ? { ...prev, [groupId]: null } : prev))
      }
    },
    [closeWatermark]
  )

  const handleSurfaceToolWillOpen = useCallback(
    (groupId: string) => {
      if (watermarkOpenRef.current && groupId === tabStateRef.current.focusedGroupId) {
        closeWatermark()
      }
    },
    [closeWatermark]
  )

  const handlePaneNarrowChange = useCallback((groupId: string, narrow: boolean) => {
    narrowByGroupRef.current[groupId] = narrow
    if (!narrow) return
    const leftOccupied =
      Boolean(leftInspectOpenByGroupRef.current[groupId]) ||
      (watermarkOpenRef.current && groupId === tabStateRef.current.focusedGroupId)
    if (leftOccupied) {
      setScenePanelByGroup(prev => (prev[groupId] ? { ...prev, [groupId]: null } : prev))
    }
  }, [])

  const handleScenePanelChange = useCallback(
    (groupId: string, nextPanel: ScenePanelId) => {
      setScenePanelByGroup(prev => ({ ...prev, [groupId]: nextPanel }))
      if (nextPanel !== null && narrowByGroupRef.current[groupId]) {
        setCloseInspectSignalByGroup(prev => ({
          ...prev,
          [groupId]: (prev[groupId] ?? 0) + 1,
        }))
        if (watermarkOpenRef.current && groupId === tabStateRef.current.focusedGroupId) {
          closeWatermark()
        }
      }
    },
    [closeWatermark]
  )

  useEffect(() => {
    if (!window.desktop?.onAddWatermarkRequest) return
    return window.desktop.onAddWatermarkRequest(() => {
      if (!tabStateRef.current) return
      const focused = getActiveTab(tabStateRef.current)
      if (!focused?.model || focused.permissions?.allowExport === false) return
      if (tabStateRef.current.tabs.some(tab => tab.recording || tab.exporting)) return
      openWatermarkTool()
    })
  }, [openWatermarkTool])

  useEffect(() => {
    if (!window.desktop) return
    return window.desktop.onExportProgress(({ stage, percent }) => {
      setTabState(prev =>
        patchActiveTab(prev, { exportPhase: { kind: 'encoding', stage, percent } })
      )
    })
  }, [])

  const toggleStatusBar = useCallback(() => {
    setStatusBarVisible(prev => {
      const next = !prev
      patchPreferences({ general: { statusBarVisible: next } })
      return next
    })
  }, [])

  useEffect(() => {
    if (!window.desktop?.onToggleStatusBar) return
    return window.desktop.onToggleStatusBar(toggleStatusBar)
  }, [toggleStatusBar])

  useEffect(() => {
    if (!window.desktop?.setAutoUpdateEnabled) return
    void (async () => {
      const chrome = await window.desktop?.getWindowChrome?.()
      if (chrome?.platform === 'darwin') return
      void window.desktop!.setAutoUpdateEnabled!(readPreferences().general.autoUpdate)
    })()
  }, [])

  useEffect(() => {
    if (!window.desktop?.onUpdatePrompt) return
    return window.desktop.onUpdatePrompt(prompt => {
      void (async () => {
        let phase: UpdateDialogPhase = 'available'
        let percent = 0
        let errorMessage = ''
        try {
          const status = await window.desktop?.getUpdateStatus?.()
          if (status?.phase === 'downloading') {
            phase = 'downloading'
            percent = status.percent
          } else if (status?.phase === 'ready') {
            phase = 'ready'
          } else if (status?.phase === 'error') {
            phase = 'error'
            errorMessage = status.message
          }
        } catch {
          /* keep available */
        }
        setUpdatePrompt(prompt)
        setUpdateDialogPhase(phase)
        setUpdateProgressPercent(percent)
        setUpdateErrorMessage(errorMessage)
        setUpdatePromptBusy(false)
        setUpdatePromptOpen(true)
      })()
    })
  }, [])

  useEffect(() => {
    if (!window.desktop?.onUpdateStatus) return
    return window.desktop.onUpdateStatus(status => {
      if (
        (status.phase === 'upToDate' || status.phase === 'dev' || status.phase === 'error') &&
        status.userInitiated
      ) {
        if (status.phase === 'upToDate') {
          pushTextToast({
            severity: 'info',
            message: t('update.upToDateMessage', { version: status.version }),
            durationMs: 4000,
          })
        } else if (status.phase === 'dev') {
          pushTextToast({
            severity: 'info',
            message: t('update.devMessage'),
            durationMs: 4000,
          })
        } else {
          pushTextToast({
            severity: 'error',
            message: status.message || t('update.errorMessage'),
            durationMs: 4000,
          })
        }
      }
      if (!updatePromptOpen) return
      if (status.phase === 'downloading') {
        setUpdateDialogPhase('downloading')
        setUpdateProgressPercent(status.percent)
      } else if (status.phase === 'ready') {
        setUpdateDialogPhase('ready')
        setUpdatePromptBusy(false)
      } else if (status.phase === 'error') {
        setUpdateDialogPhase('error')
        setUpdateErrorMessage(status.message)
        setUpdatePromptBusy(false)
      }
    })
  }, [updatePromptOpen, pushTextToast, t])

  useEffect(() => {
    if (!window.desktop?.onUpdateProgress) return
    return window.desktop.onUpdateProgress(progress => {
      if (!updatePromptOpen) return
      setUpdateProgressPercent(progress.percent)
      setUpdateDialogPhase(prev => (prev === 'available' ? 'downloading' : prev))
    })
  }, [updatePromptOpen])

  useEffect(() => {
    if (!window.desktop?.onOpenPreferences) return
    return window.desktop.onOpenPreferences(() => {
      setPreferencesOpen(true)
    })
  }, [])

  const selectTab = useCallback(
    (groupId: string, id: string) => {
      if (recording || exporting) return
      setTabState(prev => selectTabInGroup(prev, groupId, id))
      canvasRefs.current[groupId] = null
    },
    [recording, exporting]
  )

  const addTab = useCallback((groupId: string) => {
    if (recording || exporting) return
    setTabState(prev => addTabToFocusedGroup(focusGroup(prev, groupId)))
    canvasRefs.current[groupId] = null
  }, [recording, exporting])

  const closeTab = useCallback((groupId: string, id: string) => {
    const closing = tabStateRef.current.tabs.find(tab => tab.id === id)
    if (!closing) return
    if (closing.recording || closing.exporting) return
    if (!confirmCloseTabsWithModels([closing])) return
    setTabState(prev => {
      const group = getGroup(prev, groupId)
      const idx = group.tabIds.indexOf(id)
      const current = prev.tabs.find(tab => tab.id === id)
      if (idx < 0 || !current) return prev
      if (current.recording || current.exporting) return prev
      revokeTabModel(current)
      const tabs = prev.tabs.filter(tab => tab.id !== id)
      const tabIds = group.tabIds.filter(tabId => tabId !== id)
      if (tabIds.length === 0 && prev.groups.length === 1) {
        const empty = createEmptyTab()
        return {
          ...prev,
          tabs: [...tabs, empty],
          groups: [{ ...group, tabIds: [empty.id], activeTabId: empty.id }],
        }
      }
      const nextGroup = {
        ...group,
        tabIds,
        activeTabId: id === group.activeTabId ? tabIds[Math.min(idx, tabIds.length - 1)]! : group.activeTabId,
      }
      return unsplitIfNeeded({
        ...prev,
        tabs,
        groups: prev.groups.map(candidate => (candidate.id === group.id ? nextGroup : candidate)),
      })
    })
    canvasRefs.current[groupId] = null
  }, [confirmCloseTabsWithModels])

  const closeTabsByPredicate = useCallback((groupId: string, shouldClose: (tab: ModelTab, index: number) => boolean) => {
    const group = getGroup(tabStateRef.current, groupId)
    const groupTabs = getGroupTabs(tabStateRef.current, group.id)
    const candidates = groupTabs.filter((tab, index) => {
      if (tab.recording || tab.exporting) return false
      return shouldClose(tab, index)
    })
    if (candidates.length === 0) return
    if (!confirmCloseTabsWithModels(candidates)) return
    setTabState(prev => {
      const currentGroup = getGroup(prev, groupId)
      const currentGroupTabs = getGroupTabs(prev, currentGroup.id)
      const kept: ModelTab[] = []
      for (let i = 0; i < currentGroupTabs.length; i++) {
        const tab = currentGroupTabs[i]!
        const busy = tab.recording || tab.exporting
        if (busy || !shouldClose(tab, i)) {
          kept.push(tab)
        } else {
          revokeTabModel(tab)
        }
      }
      if (kept.length === 0 && prev.groups.length === 1) {
        const empty = createEmptyTab()
        return {
          ...prev,
          tabs: prev.tabs.filter(tab => !currentGroup.tabIds.includes(tab.id)).concat(empty),
          groups: [{ ...currentGroup, tabIds: [empty.id], activeTabId: empty.id }],
        }
      }
      const keptIds = kept.map(tab => tab.id)
      const activeIndex = currentGroup.tabIds.indexOf(currentGroup.activeTabId)
      const nextGroup = {
        ...currentGroup,
        tabIds: keptIds,
        activeTabId: keptIds.includes(currentGroup.activeTabId)
          ? currentGroup.activeTabId
          : keptIds[Math.min(Math.max(activeIndex, 0), keptIds.length - 1)]!,
      }
      return unsplitIfNeeded({
        ...prev,
        tabs: prev.tabs.filter(tab => !currentGroup.tabIds.includes(tab.id) || keptIds.includes(tab.id)),
        groups: prev.groups.map(candidate => (candidate.id === currentGroup.id ? nextGroup : candidate)),
      })
    })
    canvasRefs.current[groupId] = null
  }, [confirmCloseTabsWithModels])

  const closeOtherTabs = useCallback(
    (groupId: string, id: string) => {
      closeTabsByPredicate(groupId, tab => tab.id !== id)
    },
    [closeTabsByPredicate]
  )

  const closeTabsToRight = useCallback(
    (groupId: string, id: string) => {
      const sourceIndex = getGroup(tabStateRef.current, groupId).tabIds.indexOf(id)
      if (sourceIndex < 0) return
      closeTabsByPredicate(groupId, (_tab, index) => index > sourceIndex)
    },
    [closeTabsByPredicate]
  )

  const closeAllTabs = useCallback((groupId: string) => {
    closeTabsByPredicate(groupId, () => true)
  }, [closeTabsByPredicate])

  const revealTabInExplorer = useCallback((id: string) => {
    const tab = tabStateRef.current.tabs.find(t => t.id === id)
    const filePath = tab?.model?.path
    if (!canRevealModelPath(filePath) || !window.desktop?.showItemInFolder) return
    void window.desktop.showItemInFolder(filePath)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey
      if (!mod || event.altKey) {
        /* continue to other shortcuts below */
      } else if (event.key.toLowerCase() === 'b' && !event.shiftKey) {
        event.preventDefault()
        toggleStatusBar()
        return
      } else if (event.key.toLowerCase() === 'o' && !event.shiftKey) {
        event.preventDefault()
        void handleOpenModel()
        return
      } else if (event.key === ',' && !event.shiftKey) {
        event.preventDefault()
        setPreferencesOpen(true)
        return
      }

      if (event.key === 'F4' && event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        event.preventDefault()
        const group = getGroup(tabStateRef.current, tabStateRef.current.focusedGroupId)
        closeTab(group.id, group.activeTabId)
        return
      }

      if (event.key === '\\' && event.ctrlKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault()
        setTabState(prev => splitEditor(prev, event.altKey ? 'down' : 'right'))
        return
      }

      if (
        event.key.toLowerCase() === 'r' &&
        event.altKey &&
        event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        event.preventDefault()
        revealTabInExplorer(getActiveTab(tabStateRef.current).id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleStatusBar, closeTab, revealTabInExplorer, handleOpenModel])

  const reorderTab = useCallback(
    (groupId: string, fromId: string, toIndex: number) => {
      if (recording || exporting) return
      setTabState(prev => reorderTabs(focusGroup(prev, groupId), fromId, toIndex))
    },
    [recording, exporting]
  )

  const transferTab = useCallback(
    (tabId: string, targetGroupId: string, toIndex: number) => {
      if (recording || exporting) return
      setTabState(prev => moveTabToGroup(prev, tabId, targetGroupId, toIndex))
    },
    [recording, exporting]
  )

  const { startRecording, stopRecording } = useRecordingWorkflow({
    tabStateRef,
    setTabState,
    canvasRefs,
    captureHandleRefs,
    recordingPrefsRef,
    recording,
    exporting,
    pushFileSavedToast,
  })

  const onDragOver = (event: DragEvent) => {
    event.preventDefault()
    if (recording || exporting) return
    setDragOver(true)
  }

  const onDragLeave = (event: DragEvent) => {
    event.preventDefault()
    setDragOver(false)
  }

  const onDrop = async (event: DragEvent) => {
    event.preventDefault()
    setDragOver(false)
    if (recording || exporting) return

    try {
      const resolved = await resolveDroppedModelFiles(event.dataTransfer.files)
      if (!resolved) return
      if (resolved.mode === 'desktop') {
        handleOpenResult(resolved.result)
        return
      }
      await applyBrowserFiles(resolved.files, resolved.nativePath)
    } catch (err) {
      patchActive({ error: err instanceof Error ? err.message : t('error.openFailed') })
    }
  }

  const sessionLocked = tabState.tabs.some(tab => tab.recording || tab.exporting)
  const pickerDisabled = sessionLocked
  const encryptSourcePath = activeTab.model?.path ?? null
  const encryptDisabled =
    !encryptSourcePath ||
    !canRevealModelPath(encryptSourcePath) ||
    isEncryptedModelFileName(encryptSourcePath)
  const watermarkDisabled =
    !activeTab.model || sessionLocked || activeTab.permissions?.allowExport === false

  const getRecordBlocked = (tab: ModelTab) => {
    const perms = tab.permissions
    return tab.recordingMode === 'video'
      ? perms?.allowRecordVideo === false
      : perms?.allowRecordImages === false
  }

  const fileInput = (
    <input
      ref={fileInputRef}
      id="model-file"
      type="file"
      accept={MODEL_FILE_ACCEPT}
      multiple
      className="visually-hidden"
      tabIndex={-1}
      aria-hidden
      onChange={handleFileChange}
      disabled={pickerDisabled}
    />
  )

  const openButton = (
    <LoadingButton
      variant="contained"
      color="primary"
      className="model-pick-btn"
      disabled={pickerDisabled}
      loading={openingModel}
      loadingText={t('app.openingFile')}
      onClick={() => void handleOpenModel()}
    >
      {t('app.openFile')}
    </LoadingButton>
  )
  const getCaptureRef = (groupId: string) =>
    (captureHandleRefs.current[groupId] ??= { current: null })

  return (
    <div className={`app${window.desktop ? ' has-custom-titlebar' : ''}`}>
      {window.desktop ? (
        <AppTitleBar
          title={model?.label ?? 'SwiftMesh'}
          onOpenFile={() => void handleOpenModel()}
          onOpenPreferences={() => setPreferencesOpen(true)}
          onToggleStatusBar={toggleStatusBar}
          onOpenRecentPath={filePath => void handleOpenRecentPath(filePath)}
          onEncryptModel={() => {
            setEncryptError(null)
            setEncryptOpen(true)
          }}
          onConvertFormat={() => setConvertOpen(true)}
          onAddWatermark={openWatermarkTool}
          encryptDisabled={encryptDisabled || sessionLocked}
          watermarkDisabled={watermarkDisabled}
        />
      ) : null}
      <main
        className={`viewport${dragOver ? ' is-dragover' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={event => {
          void onDrop(event)
        }}
      >
        {fileInput}
        <div
          className={`editor-groups${tabState.groups.length === 2 ? ` is-split-${tabState.splitDirection}` : ''}`}
          style={
            tabState.groups.length === 2
              ? ({ '--split-ratio': tabState.splitRatio } as CSSProperties)
              : undefined
          }
        >
          {tabState.groups.map((group, index) => {
            const groupTab = getActiveTab(tabState, group.id)
            const rec = recordingForTab(groupTab, recordingPrefs)
            const groupLocked = sessionLocked
            const recordBlocked = getRecordBlocked(groupTab)
            return (
              <div
                key={group.id}
                className={`editor-pane${group.id === tabState.focusedGroupId ? ' is-focused' : ''}`}
                onPointerDown={() => {
                  if (!sessionLocked) setTabState(prev => focusGroup(prev, group.id))
                }}
              >
                <ModelTabBar
                  groupId={group.id}
                  tabs={getGroupTabs(tabState, group.id).map(tab => ({
                    id: tab.id,
                    title: tabTitle(tab, t('app.tab.new')),
                    format: tab.model?.format ?? null,
                    path: tab.model?.path ?? null,
                  }))}
                  activeTabId={group.activeTabId}
                  locked={groupLocked}
                  canSplit={tabState.groups.length < 2}
                  onSelect={id => selectTab(group.id, id)}
                  onClose={id => closeTab(group.id, id)}
                  onCloseOthers={id => closeOtherTabs(group.id, id)}
                  onCloseToRight={id => closeTabsToRight(group.id, id)}
                  onCloseAll={() => closeAllTabs(group.id)}
                  onRevealInExplorer={revealTabInExplorer}
                  onAdd={() => addTab(group.id)}
                  onReorder={(fromId, toIndex) => reorderTab(group.id, fromId, toIndex)}
                  onTransfer={transferTab}
                  onSplitRight={id =>
                    setTabState(prev => splitEditor(selectTabInGroup(prev, group.id, id), 'right'))
                  }
                  onSplitDown={id =>
                    setTabState(prev => splitEditor(selectTabInGroup(prev, group.id, id), 'down'))
                  }
                />
                <div className="viewport-body">
                  {groupTab.error ? (
                    <Alert
                      severity="error"
                      className="viewport-error-banner"
                      onClose={() =>
                        setTabState(prev => patchTab(prev, groupTab.id, { error: null }))
                      }
                    >
                      <span className="viewport-error-banner-text">{groupTab.error}</span>
                    </Alert>
                  ) : null}
                  {groupTab.model ? (
                    <>
                      <ViewerScene
                        key={`${group.id}-${groupTab.id}`}
                        model={groupTab.model}
                        cameraSettings={groupTab.camera}
                        lightingSettings={groupTab.lighting}
                        shadingMode={groupTab.shadingMode}
                          recordingMode={groupTab.recordingMode}
                        recording={groupTab.recording || groupTab.exporting}
                          exportBackground={rec.exportBackground}
                          imageFormat={rec.imageFormat}
                          exportMask={
                            groupTab.recordingMode === 'images' &&
                            needsExportMask({
                              imageFormat: rec.imageFormat,
                              exportBackground: rec.exportBackground,
                              jpegNoBgMode: rec.jpegNoBgMode,
                            })
                          }
                          exportFlattenColor={
                            groupTab.recordingMode === 'video'
                              ? rec.videoFlattenColor
                              : rec.imageFlattenColor
                          }
                        secondsPerRevolution={rec.secondsPerRevolution}
                        msaa={performancePrefs.msaa}
                        maxTextureSize={performancePrefs.maxTextureSize}
                        autoNormalizeUnits={performancePrefs.autoNormalizeUnits !== false}
                        importAssumeZUp={performancePrefs.importAssumeZUp === true}
                        driveRef={getDriveRef(group.id)}
                        onLoading={nextLoading =>
                          setTabState(prev => patchTab(prev, groupTab.id, { loading: nextLoading }))
                        }
                        onError={message =>
                          setTabState(prev => patchTab(prev, groupTab.id, { error: message }))
                        }
                        onCanvasReady={canvas => {
                          canvasRefs.current[group.id] = canvas
                        }}
                        onCameraSettingsChange={next =>
                          setTabState(prev => patchTab(prev, groupTab.id, { camera: next }))
                        }
                        onToast={pushTextToast}
                        onFileSavedToast={(path, skippedTextures) =>
                          pushFileSavedToast(
                            path,
                            'decimate.exportSavedTitle',
                            4000,
                            skippedTextures && skippedTextures > 0
                              ? t('export.texturesSkipped', { count: skippedTextures })
                              : undefined
                          )
                        }
                        captureRef={getCaptureRef(group.id)}
                        showInfoHud={statusBarVisible}
                        allowExport={
                          groupTab.permissions?.allowExport !== false
                        }
                        allowInspectAssets={
                          groupTab.permissions?.allowInspectAssets !== false
                        }
                        watermarkText={groupTab.permissions?.watermark ?? null}
                        watermarkPreview={
                          watermarkOpen && group.id === tabState.focusedGroupId
                            ? watermarkPreview
                            : null
                        }
                        watermarkOpen={watermarkOpen && group.id === tabState.focusedGroupId}
                        closeInspectSignal={closeInspectSignalByGroup[group.id] ?? 0}
                        onLeftPanelWillOpen={() => handleLeftPanelWillOpen(group.id)}
                        onSurfaceToolWillOpen={() => handleSurfaceToolWillOpen(group.id)}
                        onInspectOpenChange={open => {
                          leftInspectOpenByGroupRef.current[group.id] = open
                        }}
                        onNarrowChange={narrow => handlePaneNarrowChange(group.id, narrow)}
                      />
                      <SceneSettingsPanels
                        lighting={groupTab.lighting}
                        camera={groupTab.camera}
                        shadingMode={groupTab.shadingMode}
                        disabled={groupLocked || groupTab.loading}
                        openPanel={scenePanelByGroup[group.id] ?? null}
                        onOpenPanelChange={next => handleScenePanelChange(group.id, next)}
                        onShadingModeChange={mode =>
                          setTabState(prev => patchTab(prev, groupTab.id, { shadingMode: mode }))
                        }
                        onLightingChange={patch =>
                          setTabState(prev =>
                            patchTab(prev, groupTab.id, {
                              lighting: { ...groupTab.lighting, ...patch },
                            })
                          )
                        }
                        onLightingReset={() =>
                          setTabState(prev =>
                            patchTab(prev, groupTab.id, { lighting: { ...readPreferences().lighting } })
                          )
                        }
                        onCameraChange={(key, value) =>
                          setTabState(prev => {
                            const tab = prev.tabs.find(item => item.id === groupTab.id)
                            if (!tab) return prev
                            const camera =
                              key === 'projection'
                                ? withCameraProjection(tab.camera, value as CameraProjection)
                                : { ...tab.camera, [key]: value }
                            return patchTab(prev, groupTab.id, { camera })
                          })
                        }
                        onCameraReset={() =>
                          setTabState(prev => patchTab(prev, groupTab.id, { camera: { ...DEFAULT_CAMERA } }))
                        }
                      />
                      {groupTab.loading ? (
                        <div className="overlay overlay--loading">
                          <BlockGridLoader aria-hidden />
                          <span>{t('app.loadingModel')}</span>
                        </div>
                      ) : null}
                      {groupTab.recording ? (
                        <Chip label="REC" color="error" size="small" className="rec-badge" />
                      ) : null}
                      {recordingEnabled ? (
                        <div className="record-fab-wrap">
                          <IconButton
                            className={`record-fab record-fab--${groupTab.recordingMode}`}
                            disabled={groupLocked || groupTab.loading || recordBlocked}
                            aria-label={
                              recordBlocked
                                ? t('encrypt.permissions.recordBlocked')
                                : groupTab.recordingMode === 'video'
                                  ? t('record.start.video')
                                  : t('record.start.images')
                            }
                            title={
                              recordBlocked
                                ? t('encrypt.permissions.recordBlocked')
                                : groupTab.recordingMode === 'video'
                                  ? t('record.start.video')
                                  : t('record.start.images')
                            }
                            onClick={() => {
                              setTabState(prev => focusGroup(prev, group.id))
                              void startRecording(group.id)
                            }}
                          >
                            <span className="record-fab-inner" aria-hidden>
                              <Icon
                                icon={
                                  groupTab.recordingMode === 'video'
                                    ? 'material-symbols:videocam'
                                    : 'material-symbols:photo-camera'
                                }
                                aria-hidden
                              />
                            </span>
                          </IconButton>
                          <IconButton
                            className={`record-fab-mode record-fab-mode--${groupTab.recordingMode}`}
                            disabled={groupLocked || groupTab.loading || recordBlocked}
                            aria-label={
                              groupTab.recordingMode === 'video'
                                ? t('record.switchTo.images')
                                : t('record.switchTo.video')
                            }
                            title={
                              groupTab.recordingMode === 'video'
                                ? t('record.switchTo.images')
                                : t('record.switchTo.video')
                            }
                            onClick={() => {
                              setTabState(prev => {
                                const focused = focusGroup(prev, group.id)
                                const tab = getActiveTab(focused, group.id)
                                const nextMode =
                                  tab.recordingMode === 'video' ? 'images' : 'video'
                                return patchTab(focused, tab.id, { recordingMode: nextMode })
                              })
                            }}
                          >
                            <Icon
                              icon={
                                groupTab.recordingMode === 'video'
                                  ? 'material-symbols:photo-camera'
                                  : 'material-symbols:videocam'
                              }
                              aria-hidden
                            />
                          </IconButton>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <div className="empty">
                      <div className="empty-card">
                        <div className="empty-brand flex flex-col items-center">
                          <img src={logoUrl} alt="" className="empty-brand-logo" />
                          <h1 className="empty-title text-2xl font-semibold">SwiftMesh</h1>
                        </div>
                        {openButton}
                        <div className="empty-hint max-w-md text-center text-sm">{t('app.emptyHint')}</div>
                      </div>
                    </div>
                  )}
                  {watermarkOpen && group.id === tabState.focusedGroupId ? (
                    <WatermarkToolDialog
                      open={watermarkOpen}
                      onClose={closeWatermark}
                      currentModel={groupTab.model}
                      allowExport={groupTab.permissions?.allowExport !== false}
                      onPreviewConfigChange={setWatermarkPreview}
                      onFileSavedToast={(path, skippedTextures) =>
                        pushFileSavedToast(
                          path,
                          'watermark.savedTitle',
                          8000,
                          skippedTextures && skippedTextures > 0
                            ? t('export.texturesSkipped', { count: skippedTextures })
                            : undefined
                        )
                      }
                    />
                  ) : null}
                </div>
                {index === 0 && tabState.groups.length === 2 ? (
                  <div
                    className="editor-splitter"
                    tabIndex={0}
                    role="separator"
                    aria-orientation={tabState.splitDirection === 'down' ? 'horizontal' : 'vertical'}
                    aria-valuemin={20}
                    aria-valuemax={80}
                    aria-valuenow={Math.round(tabState.splitRatio * 100)}
                    aria-label={t('common.resizePanel')}
                    onPointerDown={event => {
                      event.preventDefault()
                      const container = event.currentTarget.parentElement?.parentElement
                      if (!container) return
                      const rect = container.getBoundingClientRect()
                      const onMove = (moveEvent: PointerEvent) => {
                        const raw =
                          tabState.splitDirection === 'down'
                            ? (moveEvent.clientY - rect.top) / rect.height
                            : (moveEvent.clientX - rect.left) / rect.width
                        setTabState(prev => ({ ...prev, splitRatio: Math.max(0.2, Math.min(0.8, raw)) }))
                      }
                      const onUp = () => {
                        window.removeEventListener('pointermove', onMove)
                        window.removeEventListener('pointerup', onUp)
                      }
                      window.addEventListener('pointermove', onMove)
                      window.addEventListener('pointerup', onUp)
                    }}
                    onKeyDown={event => {
                      const step = event.shiftKey ? 0.1 : 0.05
                      const down = tabState.splitDirection === 'down'
                      const decKey = down ? 'ArrowUp' : 'ArrowLeft'
                      const incKey = down ? 'ArrowDown' : 'ArrowRight'
                      if (event.key === decKey) {
                        event.preventDefault()
                        setTabState(prev => ({ ...prev, splitRatio: Math.max(0.2, prev.splitRatio - step) }))
                      } else if (event.key === incKey) {
                        event.preventDefault()
                        setTabState(prev => ({ ...prev, splitRatio: Math.min(0.8, prev.splitRatio + step) }))
                      } else if (event.key === 'Home') {
                        event.preventDefault()
                        setTabState(prev => ({ ...prev, splitRatio: 0.2 }))
                      } else if (event.key === 'End') {
                        event.preventDefault()
                        setTabState(prev => ({ ...prev, splitRatio: 0.8 }))
                      } else if (event.key === 'Enter') {
                        event.preventDefault()
                        setTabState(prev => ({ ...prev, splitRatio: 0.5 }))
                      }
                    }}
                  />
                ) : null}
              </div>
            )
          })}
        </div>
        <ExportProgressModal
          phase={exportPhase}
          canStop={recording && !exporting}
          stopLabel={t('record.stopRecording')}
          onStop={stopRecording}
        />
        <AppToastStack
          toasts={appToasts}
          onDismiss={dismissAppToast}
          onOpenFileFailed={reason =>
            pushTextToast({
              severity: 'error',
              message: t('record.openFailed', { reason }),
              durationMs: 6000,
            })
          }
        />
        <UpdateAvailableDialog
          open={updatePromptOpen}
          prompt={updatePrompt}
          phase={updateDialogPhase}
          progressPercent={updateProgressPercent}
          errorMessage={updateErrorMessage}
          busy={updatePromptBusy}
          onLater={() => {
            const phase = updateDialogPhaseRef.current
            setUpdatePromptOpen(false)
            setUpdatePromptBusy(false)
            if (phase === 'available') {
              void window.desktop?.dismissUpdate?.()
            }
          }}
          onUpdateNow={() => {
            if (updatePrompt?.releaseUrl) {
              void window.desktop?.openExternalUrl?.(updatePrompt.releaseUrl)
              return
            }
            setUpdatePromptBusy(true)
            setUpdateDialogPhase('downloading')
            setUpdateProgressPercent(0)
            setUpdateErrorMessage('')
            void (async () => {
              const ok = await window.desktop?.downloadUpdate?.()
              setUpdatePromptBusy(false)
              if (ok === false) {
                setUpdateDialogPhase('error')
                setUpdateErrorMessage('')
              }
            })()
          }}
          onRestart={() => {
            setUpdatePromptBusy(true)
            void window.desktop?.installUpdate?.()
          }}
        />
      </main>

      <PreferencesModal
        open={preferencesOpen}
        onClose={() => setPreferencesOpen(false)}
        onPreferencesChange={prefs => {
          setRecordingEnabled(prefs.recording.enabled)
          setRecordingPrefs(cloneRecordingPreferences(prefs.recording))
          setStatusBarVisible(prefs.general.statusBarVisible)
          confirmCloseTabsRef.current = prefs.general.confirmCloseTabs
          setPerformancePrefs(prefs.performance)
        }}
      />

      <UnlockModelDialog
        open={lockedPending != null}
        fileName={lockedPending?.name ?? ''}
        busy={unlockBusy}
        error={unlockError}
        password={unlockPassword}
        onPasswordChange={setUnlockPassword}
        onSubmit={password => void handleUnlockSubmit(password)}
        onCancel={() => {
          if (unlockBusy) return
          setLockedPending(null)
          setUnlockPassword('')
          setUnlockError(null)
        }}
      />

      <EncryptModelDialog
        open={encryptOpen}
        modelLabel={model?.label ?? t('app.tab.new')}
        busy={encryptBusy}
        error={encryptError}
        onSubmit={payload => void handleEncryptSubmit(payload)}
        onCancel={() => {
          if (encryptBusy) return
          setEncryptOpen(false)
          setEncryptError(null)
          setEncryptBusy(false)
        }}
      />

      <ConvertFormatDialog
        open={convertOpen}
        onClose={() => setConvertOpen(false)}
        onOpenResultPath={filePath => void handleOpenRecentPath(filePath)}
        onFileSavedToast={(path, skippedTextures) =>
          pushFileSavedToast(
            path,
            'convert.savedTitle',
            8000,
            skippedTextures && skippedTextures > 0
              ? t('export.texturesSkipped', { count: skippedTextures })
              : undefined
          )
        }
      />
    </div>
  )
}
