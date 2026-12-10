import type { FC } from 'react'
import type { UpdateStatus } from '../../desktopTypes'
import { useT, type MessageKey } from '../../i18n'
import { APP_LICENSE_SPDX } from '../../lib/openSource'
import type { GeneralPreferences } from '../../lib/preferences'
import { LoadingButton } from '../LoadingButton'
import { PrefGroup, PrefRow, PrefToggle, type ShowSettingFn } from './prefsShared'

function formatUpdateStatus(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  status: UpdateStatus,
  currentVersion: string,
  macManualUpdate: boolean
): string {
  switch (status.phase) {
    case 'idle':
      return t(macManualUpdate ? 'prefs.desc.appUpdateMac' : 'prefs.desc.appUpdate')
    case 'dev':
      return t('update.devMessage')
    case 'checking':
      return t('prefs.updateStatus.checking')
    case 'upToDate':
      return t('update.upToDateMessage', { version: status.version || currentVersion })
    case 'available':
      return t(
        macManualUpdate ? 'prefs.updateStatus.availableMac' : 'prefs.updateStatus.available',
        { version: status.version }
      )
    case 'downloading':
      return t('prefs.updateStatus.downloading', { percent: Math.round(status.percent) })
    case 'ready':
      return t('prefs.updateStatus.ready', { version: status.version })
    case 'error':
      return status.message || t('update.errorMessage')
  }
}

interface AboutSectionProps {
  show: ShowSettingFn
  appVersion: string
  updateStatus: UpdateStatus
  macManualUpdate: boolean
  installingUpdate: boolean
  setInstallingUpdate: (installing: boolean) => void
  desktopAvailable: boolean
  general: GeneralPreferences
  updateGeneral: (patch: Partial<GeneralPreferences>) => void
}

export const AboutSection: FC<AboutSectionProps> = ({
  show,
  appVersion,
  updateStatus,
  macManualUpdate,
  installingUpdate,
  setInstallingUpdate,
  desktopAvailable,
  general,
  updateGeneral,
}) => {
  const t = useT()

  return (
    <>
      {show('appUpdate') || (show('autoUpdate') && !macManualUpdate) ? (
        <PrefGroup title={t('prefs.group.updates')}>
          {show('appUpdate') ? (
            <PrefRow
              title={
                appVersion
                  ? t('prefs.appUpdate', { version: appVersion })
                  : t('prefs.appUpdatePending')
              }
              description={formatUpdateStatus(t, updateStatus, appVersion, macManualUpdate)}
              controlClassName="is-actions"
            >
              <LoadingButton
                variant="outlined"
                loading={
                  updateStatus.phase === 'checking' ||
                  (!macManualUpdate && updateStatus.phase === 'downloading') ||
                  (!macManualUpdate && installingUpdate)
                }
                loadingText={
                  installingUpdate
                    ? t('prefs.relaunchingApp')
                    : updateStatus.phase === 'downloading'
                      ? t('prefs.updateStatus.downloading', {
                          percent: Math.round(
                            updateStatus.phase === 'downloading' ? updateStatus.percent : 0
                          ),
                        })
                      : t('prefs.updateStatus.checking')
                }
                disabled={!desktopAvailable}
                onClick={() => {
                  if (!window.desktop) return
                  if (!macManualUpdate && updateStatus.phase === 'ready') {
                    setInstallingUpdate(true)
                    void window.desktop.installUpdate?.()
                    return
                  }
                  void window.desktop.checkForUpdates?.()
                }}
              >
                {!macManualUpdate && updateStatus.phase === 'ready'
                  ? t('prefs.relaunchApp')
                  : t('prefs.checkForUpdates')}
              </LoadingButton>
            </PrefRow>
          ) : null}
          {show('autoUpdate') && !macManualUpdate ? (
            <PrefRow
              id="prefs-auto-update"
              title={t('prefs.autoUpdate')}
              description={t('prefs.desc.autoUpdate')}
            >
              <PrefToggle
                id="prefs-auto-update"
                checked={general.autoUpdate}
                disabled={!desktopAvailable}
                onChange={checked => updateGeneral({ autoUpdate: checked })}
              />
            </PrefRow>
          ) : null}
        </PrefGroup>
      ) : null}
      {show('aboutLicense') ? (
        <PrefGroup title={t('prefs.group.license')}>
          <PrefRow
            title={t('prefs.about.license')}
            description={t('prefs.desc.about.license')}
          >
            <span className="prefs-about-value">{APP_LICENSE_SPDX}</span>
          </PrefRow>
        </PrefGroup>
      ) : null}
    </>
  )
}
