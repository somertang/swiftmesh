import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import type { FC } from 'react'
import { useT } from '../../i18n'
import {
  MAX_TEXTURE_SIZE_OPTIONS,
  type MaxTextureSizeOption,
  type PerformancePreferences,
} from '../../lib/preferences'
import { OutputDirField, PrefGroup, PrefRow, PrefToggle, type ShowSettingFn } from './prefsShared'

interface PerformanceSectionProps {
  show: ShowSettingFn
  performance: PerformancePreferences
  updatePerformance: (patch: Partial<PerformancePreferences>) => void
  desktopAvailable: boolean
  chooseCacheDir: () => Promise<string | null>
  onCacheLocationChange: (mode: 'system' | 'folder') => Promise<void>
}

export const PerformanceSection: FC<PerformanceSectionProps> = ({
  show,
  performance,
  updatePerformance,
  desktopAvailable,
  chooseCacheDir,
  onCacheLocationChange,
}) => {
  const t = useT()

  return (
    <>
      {show('msaa') ? (
        <PrefGroup title={t('prefs.group.rendering')}>
          <PrefRow
            id="prefs-msaa"
            title={t('prefs.msaa')}
            description={t('prefs.desc.msaa')}
          >
            <PrefToggle
              id="prefs-msaa"
              checked={performance.msaa}
              onChange={checked => updatePerformance({ msaa: checked })}
            />
          </PrefRow>
        </PrefGroup>
      ) : null}
      {show('maxTextureSize') || show('autoNormalizeUnits') || show('importAssumeZUp') ? (
        <PrefGroup title={t('prefs.group.memory')}>
          {show('maxTextureSize') ? (
            <PrefRow
              id="prefs-max-texture"
              title={t('prefs.maxTextureSize')}
              description={t('prefs.desc.maxTextureSize')}
            >
              <TextField
                id="prefs-max-texture"
                select
                size="small"
                value={performance.maxTextureSize}
                onChange={e =>
                  updatePerformance({
                    maxTextureSize: Number(e.target.value) as MaxTextureSizeOption,
                  })
                }
              >
                {MAX_TEXTURE_SIZE_OPTIONS.map(size => (
                  <MenuItem key={size} value={size}>
                    {size === 0
                      ? t('prefs.maxTextureSize.auto')
                      : t('prefs.maxTextureSize.px', { n: String(size) })}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('autoNormalizeUnits') ? (
            <PrefRow
              id="prefs-auto-normalize-units"
              title={t('prefs.autoNormalizeUnits')}
              description={t('prefs.desc.autoNormalizeUnits')}
            >
              <PrefToggle
                id="prefs-auto-normalize-units"
                checked={performance.autoNormalizeUnits}
                onChange={checked => updatePerformance({ autoNormalizeUnits: checked })}
              />
            </PrefRow>
          ) : null}
          {show('importAssumeZUp') ? (
            <PrefRow
              id="prefs-import-assume-z-up"
              title={t('prefs.importAssumeZUp')}
              description={t('prefs.desc.importAssumeZUp')}
            >
              <PrefToggle
                id="prefs-import-assume-z-up"
                checked={performance.importAssumeZUp}
                onChange={checked => updatePerformance({ importAssumeZUp: checked })}
              />
            </PrefRow>
          ) : null}
        </PrefGroup>
      ) : null}
      {show('autoReloadOnChange') || show('cacheLocation') || show('cachePath') ? (
        <PrefGroup title={t('prefs.group.files')}>
          {show('autoReloadOnChange') ? (
            <PrefRow
              id="prefs-auto-reload"
              title={t('prefs.autoReloadOnChange')}
              description={t('prefs.desc.autoReloadOnChange')}
            >
              <PrefToggle
                id="prefs-auto-reload"
                checked={performance.autoReloadOnChange}
                disabled={!desktopAvailable}
                onChange={checked =>
                  updatePerformance({ autoReloadOnChange: checked })
                }
              />
            </PrefRow>
          ) : null}
          {show('cacheLocation') ? (
            <PrefRow
              id="prefs-cache-location"
              title={t('prefs.cacheLocation')}
              description={t('prefs.desc.cacheLocation')}
            >
              <TextField
                id="prefs-cache-location"
                select
                size="small"
                disabled={!desktopAvailable}
                value={performance.cacheDir ? 'folder' : 'system'}
                onChange={e =>
                  void onCacheLocationChange(e.target.value as 'system' | 'folder')
                }
              >
                <MenuItem value="system">{t('prefs.cacheLocation.system')}</MenuItem>
                <MenuItem value="folder">{t('prefs.cacheLocation.folder')}</MenuItem>
              </TextField>
            </PrefRow>
          ) : null}
          {show('cachePath') && performance.cacheDir ? (
            <OutputDirField
              id="prefs-cache-path"
              title={t('prefs.cachePath')}
              description={t('prefs.desc.cachePath')}
              value={performance.cacheDir}
              chooseLabel={t('prefs.cacheDir.choose')}
              desktopAvailable={desktopAvailable}
              fullWidth
              onChoose={() => {
                void chooseCacheDir().then(dir => {
                  if (dir) updatePerformance({ cacheDir: dir })
                })
              }}
            />
          ) : null}
        </PrefGroup>
      ) : null}
      {show('telemetry') ? (
        <PrefGroup title={t('prefs.group.privacy')}>
          <PrefRow
            id="prefs-telemetry"
            title={t('prefs.telemetry')}
            description={t('prefs.desc.telemetry')}
          >
            <PrefToggle
              id="prefs-telemetry"
              checked={performance.telemetryEnabled}
              onChange={checked => updatePerformance({ telemetryEnabled: checked })}
            />
          </PrefRow>
        </PrefGroup>
      ) : null}
    </>
  )
}
