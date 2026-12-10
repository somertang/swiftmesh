import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import type { FC } from 'react'
import { useT } from '../../i18n'
import type { Locale } from '../../i18n/messages'
import {
  RECENT_FILES_MAX_MAX,
  RECENT_FILES_MAX_MIN,
  type GeneralPreferences,
  type StartupBehavior,
} from '../../lib/preferences'
import { PrefGroup, PrefRow, PrefToggle, type ShowSettingFn } from './prefsShared'

interface GeneralSectionProps {
  show: ShowSettingFn
  locale: Locale
  setLocale: (locale: Locale) => void
  general: GeneralPreferences
  updateGeneral: (patch: Partial<GeneralPreferences>) => void
  desktopAvailable: boolean
  onResetPreferences: () => void
}

export const GeneralSection: FC<GeneralSectionProps> = ({
  show,
  locale,
  setLocale,
  general,
  updateGeneral,
  desktopAvailable,
  onResetPreferences,
}) => {
  const t = useT()

  return (
    <>
      {show('language') ? (
        <PrefGroup title={t('prefs.group.language')}>
          <PrefRow
            id="prefs-locale"
            title={t('menu.language')}
            description={t('prefs.desc.language')}
          >
            <TextField
              id="prefs-locale"
              select
              value={locale}
              onChange={e => setLocale(e.target.value as Locale)}
              size="small"
            >
              <MenuItem value="en">{t('menu.lang.en')}</MenuItem>
              <MenuItem value="zh">{t('menu.lang.zh')}</MenuItem>
            </TextField>
          </PrefRow>
        </PrefGroup>
      ) : null}
      {show('startupBehavior') ? (
        <PrefGroup title={t('prefs.group.startup')}>
          <PrefRow
            id="prefs-startup"
            title={t('prefs.startupBehavior')}
            description={t('prefs.desc.startupBehavior')}
          >
            <TextField
              id="prefs-startup"
              select
              size="small"
              value={general.startupBehavior}
              onChange={e =>
                updateGeneral({ startupBehavior: e.target.value as StartupBehavior })
              }
            >
              <MenuItem value="blank">{t('prefs.startupBehavior.blank')}</MenuItem>
              <MenuItem value="restoreSession">
                {t('prefs.startupBehavior.restoreSession')}
              </MenuItem>
              <MenuItem value="openRecent">
                {t('prefs.startupBehavior.openRecent')}
              </MenuItem>
            </TextField>
          </PrefRow>
        </PrefGroup>
      ) : null}
      {show('recentFilesMax') ? (
        <PrefGroup title={t('prefs.group.files')}>
          <PrefRow
            id="prefs-recent-max"
            title={t('prefs.recentFilesMax')}
            description={t('prefs.desc.recentFilesMax')}
          >
            <TextField
              id="prefs-recent-max"
              type="number"
              size="small"
              value={general.recentFilesMax}
              disabled={!desktopAvailable}
              slotProps={{
                htmlInput: {
                  min: RECENT_FILES_MAX_MIN,
                  max: RECENT_FILES_MAX_MAX,
                  step: 1,
                },
              }}
              onChange={e => {
                const n = Number(e.target.value)
                if (!Number.isFinite(n)) return
                updateGeneral({ recentFilesMax: n })
              }}
              sx={{ width: '5.5rem' }}
            />
          </PrefRow>
        </PrefGroup>
      ) : null}
      {show('statusBarVisible') || show('confirmCloseTabs') ? (
        <PrefGroup title={t('prefs.group.interface')}>
          {show('statusBarVisible') ? (
            <PrefRow
              id="prefs-status-bar"
              title={t('prefs.statusBarVisible')}
              description={t('prefs.desc.statusBarVisible')}
            >
              <PrefToggle
                id="prefs-status-bar"
                checked={general.statusBarVisible}
                onChange={checked => updateGeneral({ statusBarVisible: checked })}
              />
            </PrefRow>
          ) : null}
          {show('confirmCloseTabs') ? (
            <PrefRow
              id="prefs-confirm-close"
              title={t('prefs.confirmCloseTabs')}
              description={t('prefs.desc.confirmCloseTabs')}
            >
              <PrefToggle
                id="prefs-confirm-close"
                checked={general.confirmCloseTabs}
                onChange={checked => updateGeneral({ confirmCloseTabs: checked })}
              />
            </PrefRow>
          ) : null}
        </PrefGroup>
      ) : null}
      {show('resetPrefs') ? (
        <PrefGroup title={t('prefs.group.defaults')}>
          <PrefRow
            title={t('prefs.reset')}
            description={t('prefs.desc.reset')}
            controlClassName="is-actions"
          >
            <Button variant="outlined" color="error" onClick={onResetPreferences}>
              {t('prefs.reset.action')}
            </Button>
          </PrefRow>
        </PrefGroup>
      ) : null}
    </>
  )
}
