import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import type { FC } from 'react'
import {
  LIGHTING_MODE_OPTIONS,
  type LightingMode,
  type LightingSettings,
} from '../../config/lightingDefaults'
import { useT, type MessageKey } from '../../i18n'
import { PrefGroup, PrefRow, type ShowSettingFn } from './prefsShared'

interface LightingSectionProps {
  show: ShowSettingFn
  lighting: LightingSettings
  updateLighting: (patch: Partial<LightingSettings>) => void
}

export const LightingSection: FC<LightingSectionProps> = ({
  show,
  lighting,
  updateLighting,
}) => {
  const t = useT()

  if (!show('lightingMode') && !show('exposure') && !show('envIntensity')) {
    return null
  }

  return (
    <PrefGroup title={t('prefs.group.defaults')}>
      {show('lightingMode') ? (
        <PrefRow
          id="prefs-light-mode"
          title={t('lighting.mode')}
          description={t('prefs.desc.lightingMode')}
        >
          <TextField
            id="prefs-light-mode"
            select
            size="small"
            value={lighting.mode}
            onChange={e => updateLighting({ mode: e.target.value as LightingMode })}
          >
            {LIGHTING_MODE_OPTIONS.map(opt => (
              <MenuItem key={opt.value} value={opt.value}>
                {t(`lighting.mode.${opt.value}` as MessageKey)}
              </MenuItem>
            ))}
          </TextField>
        </PrefRow>
      ) : null}
      {show('exposure') ? (
        <PrefRow
          id="prefs-exposure"
          title={t('lighting.exposure')}
          description={t('prefs.desc.exposure')}
        >
          <TextField
            id="prefs-exposure"
            type="number"
            size="small"
            slotProps={{
              htmlInput: { step: 0.05, min: 0.1, max: 3 },
            }}
            value={lighting.exposure}
            onChange={e => {
              const raw = e.target.value
              if (raw === '') return
              const n = Number(raw)
              if (Number.isFinite(n)) updateLighting({ exposure: n })
            }}
          />
        </PrefRow>
      ) : null}
      {show('envIntensity') ? (
        <PrefRow
          id="prefs-env"
          title={t('lighting.envIntensity')}
          description={t('prefs.desc.envIntensity')}
        >
          <TextField
            id="prefs-env"
            type="number"
            size="small"
            disabled={lighting.mode !== 'studio'}
            slotProps={{
              htmlInput: { step: 0.05, min: 0, max: 3 },
            }}
            value={lighting.envIntensity}
            onChange={e => {
              const raw = e.target.value
              if (raw === '') return
              const n = Number(raw)
              if (Number.isFinite(n)) updateLighting({ envIntensity: n })
            }}
          />
        </PrefRow>
      ) : null}
    </PrefGroup>
  )
}
