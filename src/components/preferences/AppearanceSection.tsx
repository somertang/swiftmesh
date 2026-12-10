import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import type { FC } from 'react'
import { useT, type MessageKey } from '../../i18n'
import type { PreviewTheme } from '../../lib/previewTheme'
import { UI_THEMES, type UiTheme } from '../../lib/uiTheme'
import { PrefGroup, PrefRow, type ShowSettingFn } from './prefsShared'

interface AppearanceSectionProps {
  show: ShowSettingFn
  uiTheme: UiTheme
  onUiThemeChange: (next: UiTheme) => void
  previewTheme: PreviewTheme
  setPreviewTheme: (next: PreviewTheme) => void
}

export const AppearanceSection: FC<AppearanceSectionProps> = ({
  show,
  uiTheme,
  onUiThemeChange,
  previewTheme,
  setPreviewTheme,
}) => {
  const t = useT()

  return (
    <>
      {show('uiTheme') ? (
        <PrefGroup title={t('prefs.group.interface')}>
          <PrefRow
            id="prefs-ui-theme"
            title={t('prefs.uiTheme')}
            description={t('prefs.desc.uiTheme')}
          >
            <TextField
              id="prefs-ui-theme"
              select
              value={uiTheme}
              onChange={e => onUiThemeChange(e.target.value as UiTheme)}
              size="small"
            >
              {UI_THEMES.map(theme => (
                <MenuItem key={theme} value={theme}>
                  {t(`prefs.uiTheme.${theme}` as MessageKey)}
                </MenuItem>
              ))}
            </TextField>
          </PrefRow>
        </PrefGroup>
      ) : null}
      {show('modelTheme') ? (
        <PrefGroup title={t('prefs.group.model')}>
          <PrefRow
            id="prefs-theme"
            title={t('menu.modelTheme')}
            description={t('prefs.desc.modelTheme')}
          >
            <TextField
              id="prefs-theme"
              select
              value={previewTheme}
              onChange={e => setPreviewTheme(e.target.value as PreviewTheme)}
              size="small"
            >
              <MenuItem value="simple">{t('menu.modelTheme.simple')}</MenuItem>
              <MenuItem value="professional">
                {t('menu.modelTheme.professional')}
              </MenuItem>
            </TextField>
          </PrefRow>
        </PrefGroup>
      ) : null}
    </>
  )
}
