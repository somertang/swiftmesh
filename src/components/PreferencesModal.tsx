import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import { useEffect, useMemo, useState, type FC } from 'react'
import type { LightingSettings } from '../config/lightingDefaults'
import type { UpdateStatus } from '../desktopTypes'
import { Icon } from '../icons'
import { useLocale, useT } from '../i18n'
import type { Locale } from '../i18n/messages'
import {
  readPreferences,
  resetPreferences,
  writePreferences,
  type AppPreferences,
  type GeneralPreferences,
  type PerformancePreferences,
  type RecordingPreferences,
} from '../lib/preferences'
import type { PreviewTheme } from '../lib/previewTheme'
import type { UiTheme } from '../lib/uiTheme'
import { usePreviewTheme } from '../previewTheme'
import { useUiTheme } from '../uiTheme'
import { AboutSection } from './preferences/AboutSection'
import { AppearanceSection } from './preferences/AppearanceSection'
import { GeneralSection } from './preferences/GeneralSection'
import { LightingSection } from './preferences/LightingSection'
import { PerformanceSection } from './preferences/PerformanceSection'
import { RecordingSection } from './preferences/RecordingSection'
import {
  NAV,
  SETTING_META,
  clonePrefs,
  matchesQuery,
  prefsEqual,
  type PreferencesSection,
  type SettingId,
} from './preferences/prefsShared'

export type { PreferencesSection } from './preferences/prefsShared'

type Props = {
  open: boolean
  onClose: () => void
  initialSection?: PreferencesSection
  onPreferencesChange?: (prefs: AppPreferences) => void
}

export const PreferencesModal: FC<Props> = ({
  open,
  onClose,
  initialSection = 'general',
  onPreferencesChange,
}) => {
  const t = useT()
  const { locale, setLocale } = useLocale()
  const { previewTheme, setPreviewTheme } = usePreviewTheme()
  const { uiTheme, setUiTheme } = useUiTheme()
  const [section, setSection] = useState<PreferencesSection>(initialSection)
  const [prefs, setPrefs] = useState<AppPreferences>(() => readPreferences())
  const [committed, setCommitted] = useState<AppPreferences>(() => readPreferences())
  const [committedLocale, setCommittedLocale] = useState<Locale>(locale)
  const [committedPreview, setCommittedPreview] = useState<PreviewTheme>(previewTheme)
  const [confirmMode, setConfirmMode] = useState<null | 'close' | 'reset'>(null)
  const [search, setSearch] = useState('')
  const [appVersion, setAppVersion] = useState('')
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({ phase: 'idle' })
  const [macManualUpdate, setMacManualUpdate] = useState(false)
  const [installingUpdate, setInstallingUpdate] = useState(false)

  useEffect(() => {
    if (!open) {
      setConfirmMode(null)
      return
    }
    setSection(initialSection)
  }, [open, initialSection])

  useEffect(() => {
    if (!open) return
    const next = readPreferences()
    setPrefs(clonePrefs(next))
    setCommitted(clonePrefs(next))
    setCommittedLocale(locale)
    setCommittedPreview(previewTheme)
    setConfirmMode(null)
    setSearch('')
    setInstallingUpdate(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- snapshot locale/theme on open only
  }, [open])

  useEffect(() => {
    if (!open || !window.desktop?.getWindowChrome) return
    let cancelled = false
    void window.desktop.getWindowChrome().then(chrome => {
      if (!cancelled) setMacManualUpdate(chrome.platform === 'darwin')
    })
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!open || !window.desktop?.getAppVersion) return
    let cancelled = false
    void (async () => {
      try {
        const [version, status] = await Promise.all([
          window.desktop!.getAppVersion!(),
          window.desktop!.getUpdateStatus?.() ?? Promise.resolve({ phase: 'idle' as const }),
        ])
        if (cancelled) return
        setAppVersion(version)
        setUpdateStatus(status)
      } catch {
        /* ignore */
      }
    })()
    const unsub = window.desktop.onUpdateStatus?.(status => {
      setUpdateStatus(status)
    })
    return () => {
      cancelled = true
      unsub?.()
    }
  }, [open, t])

  const desktopAvailable = Boolean(window.desktop)
  const dirty =
    !prefsEqual(prefs, committed) ||
    locale !== committedLocale ||
    previewTheme !== committedPreview

  const applyDesktopSideEffects = (next: AppPreferences) => {
    if (window.desktop?.setRecentMax) {
      void window.desktop.setRecentMax(next.general.recentFilesMax)
    }
    if (window.desktop?.setCacheDir) {
      void window.desktop.setCacheDir(next.performance.cacheDir)
    }
    if (window.desktop?.setAutoUpdateEnabled && !macManualUpdate) {
      void window.desktop.setAutoUpdateEnabled(next.general.autoUpdate)
    }
  }

  const commitPrefs = (next: AppPreferences) => {
    const written = writePreferences(next)
    setPrefs(clonePrefs(written))
    setCommitted(clonePrefs(written))
    setCommittedLocale(locale)
    setCommittedPreview(previewTheme)
    onPreferencesChange?.(written)
    applyDesktopSideEffects(written)
    return written
  }

  const revertDraft = () => {
    setLocale(committedLocale)
    setUiTheme(committed.uiTheme)
    setPreviewTheme(committedPreview)
    setPrefs(clonePrefs(committed))
  }

  const updateRecording = (patch: Partial<RecordingPreferences>) => {
    setPrefs(prev => ({
      ...prev,
      recording: { ...prev.recording, ...patch },
    }))
  }

  const updateLighting = (patch: Partial<LightingSettings>) => {
    setPrefs(prev => ({
      ...prev,
      lighting: { ...prev.lighting, ...patch },
    }))
  }

  const updateGeneral = (patch: Partial<GeneralPreferences>) => {
    setPrefs(prev => ({
      ...prev,
      general: { ...prev.general, ...patch },
    }))
  }

  const updatePerformance = (patch: Partial<PerformancePreferences>) => {
    setPrefs(prev => ({
      ...prev,
      performance: { ...prev.performance, ...patch },
    }))
  }

  const requestClose = () => {
    if (dirty) {
      setConfirmMode('close')
      return
    }
    onClose()
  }

  const handleSave = () => {
    commitPrefs(prefs)
  }

  const handleDiscard = () => {
    revertDraft()
  }

  const handleResetPreferences = () => {
    setConfirmMode('reset')
  }

  const confirmResetPreferences = () => {
    const next = resetPreferences()
    setUiTheme(next.uiTheme)
    setPrefs(clonePrefs(next))
    setCommitted(clonePrefs(next))
    setCommittedLocale(locale)
    setCommittedPreview(previewTheme)
    onPreferencesChange?.(next)
    applyDesktopSideEffects(next)
    setConfirmMode(null)
  }

  const chooseOutputDir = async (): Promise<string | null> => {
    if (!window.desktop?.chooseRecordingOutputDir) return null
    const dir = await window.desktop.chooseRecordingOutputDir()
    return dir || null
  }

  const chooseCacheDir = async (): Promise<string | null> => {
    if (!window.desktop?.chooseCacheDir) return null
    const dir = await window.desktop.chooseCacheDir()
    return dir || null
  }

  const onCacheLocationChange = async (mode: 'system' | 'folder') => {
    if (mode === 'system') {
      updatePerformance({ cacheDir: '' })
      return
    }
    if (prefs.performance.cacheDir) return
    const dir = await chooseCacheDir()
    if (dir) updatePerformance({ cacheDir: dir })
  }

  const onOutputLocationChange = async (
    which: 'video' | 'images',
    mode: 'ask' | 'folder'
  ) => {
    const key = which === 'video' ? 'videoOutputDir' : 'imageOutputDir'
    if (mode === 'ask') {
      updateRecording({ [key]: '' })
      return
    }
    if (prefs.recording[key]) return
    const dir = await chooseOutputDir()
    if (dir) updateRecording({ [key]: dir })
  }

  const visibleById = useMemo(() => {
    const map = {} as Record<SettingId, boolean>
    for (const id of Object.keys(SETTING_META) as SettingId[]) {
      const meta = SETTING_META[id]
      map[id] = matchesQuery(search, t(meta.titleKey), t(meta.descKey))
    }
    return map
  }, [search, t])

  const sectionHasVisible = useMemo(() => {
    const map = {} as Record<PreferencesSection, boolean>
    for (const item of NAV) {
      map[item.id] = (Object.keys(SETTING_META) as SettingId[]).some(
        id => SETTING_META[id].section === item.id && visibleById[id]
      )
    }
    return map
  }, [visibleById])

  const visibleNav = useMemo(
    () => NAV.filter(item => !search.trim() || sectionHasVisible[item.id]),
    [search, sectionHasVisible]
  )

  useEffect(() => {
    if (!open) return
    if (!search.trim()) return
    if (sectionHasVisible[section]) return
    const first = visibleNav[0]
    if (first) setSection(first.id)
  }, [open, search, section, sectionHasVisible, visibleNav])

  const sectionTitle = useMemo(() => {
    const item = NAV.find(n => n.id === section)
    return item ? t(item.labelKey) : ''
  }, [section, t])

  const show = (id: SettingId) => visibleById[id]
  const hasAnyVisible = visibleNav.length > 0

  return (
    <>
      <Dialog
        open={open}
        onClose={requestClose}
        maxWidth={false}
        className="z-10000"
        slotProps={{
          paper: { className: 'prefs-modal' },
        }}
        aria-label={t('prefs.title')}
      >
        <header className="prefs-header">
          <h2>{t('prefs.title')}</h2>
          <IconButton onClick={requestClose} aria-label={t('common.close')} size="small">
            <Icon icon="material-symbols:close" aria-hidden />
          </IconButton>
        </header>
        <div className="prefs-body">
          <aside className="prefs-sidebar">
            <div className="prefs-search-wrap">
              <Icon
                icon="material-symbols:search"
                className="prefs-search-icon"
                aria-hidden
              />
              <input
                type="search"
                className="prefs-search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={t('prefs.search.placeholder')}
                aria-label={t('prefs.search')}
              />
            </div>
            <ul className="prefs-nav" aria-label={t('prefs.nav')}>
              {visibleNav.map(item => {
                const isActive = section === item.id
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      className={`prefs-nav-item${isActive ? ' is-active' : ''}`}
                      onClick={() => setSection(item.id)}
                    >
                      <Icon icon={item.icon} width="1rem" height="1rem" aria-hidden />
                      <span>{t(item.labelKey)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </aside>
          <div className="prefs-content">
            <h3 className="prefs-content-title">{sectionTitle}</h3>

            {!hasAnyVisible ? (
              <p className="prefs-empty">{t('prefs.search.empty')}</p>
            ) : null}

            {hasAnyVisible && section === 'general' ? (
              <GeneralSection
                show={show}
                locale={locale}
                setLocale={setLocale}
                general={prefs.general}
                updateGeneral={updateGeneral}
                desktopAvailable={desktopAvailable}
                onResetPreferences={handleResetPreferences}
              />
            ) : null}

            {hasAnyVisible && section === 'appearance' ? (
              <AppearanceSection
                show={show}
                uiTheme={uiTheme}
                onUiThemeChange={(next: UiTheme) => {
                  setUiTheme(next)
                  setPrefs(prev => ({ ...prev, uiTheme: next }))
                }}
                previewTheme={previewTheme}
                setPreviewTheme={setPreviewTheme}
              />
            ) : null}

            {hasAnyVisible && section === 'performance' ? (
              <PerformanceSection
                show={show}
                performance={prefs.performance}
                updatePerformance={updatePerformance}
                desktopAvailable={desktopAvailable}
                chooseCacheDir={chooseCacheDir}
                onCacheLocationChange={onCacheLocationChange}
              />
            ) : null}

            {hasAnyVisible && section === 'recording' ? (
              <RecordingSection
                show={show}
                recording={prefs.recording}
                updateRecording={updateRecording}
                desktopAvailable={desktopAvailable}
                chooseOutputDir={chooseOutputDir}
                onOutputLocationChange={onOutputLocationChange}
              />
            ) : null}

            {hasAnyVisible && section === 'lighting' ? (
              <LightingSection
                show={show}
                lighting={prefs.lighting}
                updateLighting={updateLighting}
              />
            ) : null}

            {hasAnyVisible && section === 'about' ? (
              <AboutSection
                show={show}
                appVersion={appVersion}
                updateStatus={updateStatus}
                macManualUpdate={macManualUpdate}
                installingUpdate={installingUpdate}
                setInstallingUpdate={setInstallingUpdate}
                desktopAvailable={desktopAvailable}
                general={prefs.general}
                updateGeneral={updateGeneral}
              />
            ) : null}
          </div>
        </div>
        {dirty ? (
          <footer className="prefs-footer">
            <p className="prefs-footer-msg">{t('prefs.unsaved.bar')}</p>
            <div className="prefs-footer-actions">
              <Button onClick={handleDiscard}>{t('prefs.discard')}</Button>
              <Button variant="contained" onClick={handleSave}>
                {t('prefs.save')}
              </Button>
            </div>
          </footer>
        ) : null}
      </Dialog>
      <Dialog
        open={confirmMode === 'close'}
        onClose={() => setConfirmMode(null)}
        className="z-[11000]"
        aria-labelledby="prefs-unsaved-title"
      >
        <DialogTitle id="prefs-unsaved-title">{t('prefs.unsaved.title')}</DialogTitle>
        <DialogContent>
          <DialogContentText>{t('prefs.unsaved.body')}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmMode(null)}>{t('common.cancel')}</Button>
          <Button
            onClick={() => {
              revertDraft()
              setConfirmMode(null)
              onClose()
            }}
          >
            {t('prefs.dontSave')}
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              commitPrefs(prefs)
              setConfirmMode(null)
              onClose()
            }}
          >
            {t('prefs.save')}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={confirmMode === 'reset'}
        onClose={() => setConfirmMode(null)}
        className="z-[11000]"
        aria-labelledby="prefs-reset-title"
      >
        <DialogTitle id="prefs-reset-title">{t('prefs.reset')}</DialogTitle>
        <DialogContent>
          <DialogContentText>{t('prefs.reset.confirm')}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmMode(null)}>{t('common.cancel')}</Button>
          <Button color="error" variant="contained" onClick={confirmResetPreferences}>
            {t('prefs.reset.action')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
