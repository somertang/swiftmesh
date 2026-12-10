import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import type { ReactNode } from 'react'
import { Icon } from '../../icons'
import { useT, type MessageKey } from '../../i18n'
import type { AppPreferences } from '../../lib/preferences'

export type PreferencesSection =
  | 'general'
  | 'appearance'
  | 'performance'
  | 'recording'
  | 'lighting'
  | 'about'

export const NAV: { id: PreferencesSection; labelKey: MessageKey; icon: string }[] = [
  { id: 'general', labelKey: 'prefs.nav.general', icon: 'material-symbols:settings-outline' },
  { id: 'appearance', labelKey: 'prefs.nav.appearance', icon: 'material-symbols:palette-outline' },
  { id: 'performance', labelKey: 'prefs.nav.performance', icon: 'material-symbols:speed-outline' },
  { id: 'recording', labelKey: 'prefs.nav.recording', icon: 'material-symbols:videocam-outline' },
  { id: 'lighting', labelKey: 'prefs.nav.lighting', icon: 'material-symbols:wb-sunny-outline' },
  { id: 'about', labelKey: 'prefs.nav.about', icon: 'material-symbols:info-outline' },
]

export type SettingId =
  | 'language'
  | 'startupBehavior'
  | 'recentFilesMax'
  | 'statusBarVisible'
  | 'confirmCloseTabs'
  | 'appUpdate'
  | 'autoUpdate'
  | 'resetPrefs'
  | 'uiTheme'
  | 'modelTheme'
  | 'msaa'
  | 'maxTextureSize'
  | 'autoNormalizeUnits'
  | 'importAssumeZUp'
  | 'autoReloadOnChange'
  | 'cacheLocation'
  | 'cachePath'
  | 'telemetry'
  | 'recordingEnabled'
  | 'recordingMode'
  | 'recordProjection'
  | 'secPerRev'
  | 'export'
  | 'frameCount'
  | 'fps'
  | 'exportSequence'
  | 'exportAtlas'
  | 'exportBackground'
  | 'jpegNoBgMode'
  | 'imageFlattenColor'
  | 'videoFlattenColor'
  | 'atlasPackMode'
  | 'atlasMaxEdge'
  | 'multiAxis'
  | 'pitchAngles'
  | 'imageFormat'
  | 'imageQuality'
  | 'sequencePackage'
  | 'videoSize'
  | 'imageSize'
  | 'videoQuality'
  | 'imageCaptureQuality'
  | 'videoOutputLocation'
  | 'videoOutputPath'
  | 'imageOutputLocation'
  | 'imageOutputPath'
  | 'lightingMode'
  | 'exposure'
  | 'envIntensity'
  | 'aboutLicense'

export const SETTING_META: Record<
  SettingId,
  { section: PreferencesSection; titleKey: MessageKey; descKey: MessageKey }
> = {
  language: {
    section: 'general',
    titleKey: 'menu.language',
    descKey: 'prefs.desc.language',
  },
  startupBehavior: {
    section: 'general',
    titleKey: 'prefs.startupBehavior',
    descKey: 'prefs.desc.startupBehavior',
  },
  recentFilesMax: {
    section: 'general',
    titleKey: 'prefs.recentFilesMax',
    descKey: 'prefs.desc.recentFilesMax',
  },
  statusBarVisible: {
    section: 'general',
    titleKey: 'prefs.statusBarVisible',
    descKey: 'prefs.desc.statusBarVisible',
  },
  confirmCloseTabs: {
    section: 'general',
    titleKey: 'prefs.confirmCloseTabs',
    descKey: 'prefs.desc.confirmCloseTabs',
  },
  appUpdate: {
    section: 'about',
    titleKey: 'prefs.appUpdate',
    descKey: 'prefs.desc.appUpdate',
  },
  autoUpdate: {
    section: 'about',
    titleKey: 'prefs.autoUpdate',
    descKey: 'prefs.desc.autoUpdate',
  },
  resetPrefs: {
    section: 'general',
    titleKey: 'prefs.reset',
    descKey: 'prefs.desc.reset',
  },
  uiTheme: {
    section: 'appearance',
    titleKey: 'prefs.uiTheme',
    descKey: 'prefs.desc.uiTheme',
  },
  modelTheme: {
    section: 'appearance',
    titleKey: 'menu.modelTheme',
    descKey: 'prefs.desc.modelTheme',
  },
  msaa: {
    section: 'performance',
    titleKey: 'prefs.msaa',
    descKey: 'prefs.desc.msaa',
  },
  maxTextureSize: {
    section: 'performance',
    titleKey: 'prefs.maxTextureSize',
    descKey: 'prefs.desc.maxTextureSize',
  },
  autoNormalizeUnits: {
    section: 'performance',
    titleKey: 'prefs.autoNormalizeUnits',
    descKey: 'prefs.desc.autoNormalizeUnits',
  },
  importAssumeZUp: {
    section: 'performance',
    titleKey: 'prefs.importAssumeZUp',
    descKey: 'prefs.desc.importAssumeZUp',
  },
  autoReloadOnChange: {
    section: 'performance',
    titleKey: 'prefs.autoReloadOnChange',
    descKey: 'prefs.desc.autoReloadOnChange',
  },
  cacheLocation: {
    section: 'performance',
    titleKey: 'prefs.cacheLocation',
    descKey: 'prefs.desc.cacheLocation',
  },
  cachePath: {
    section: 'performance',
    titleKey: 'prefs.cachePath',
    descKey: 'prefs.desc.cachePath',
  },
  telemetry: {
    section: 'performance',
    titleKey: 'prefs.telemetry',
    descKey: 'prefs.desc.telemetry',
  },
  recordingEnabled: {
    section: 'recording',
    titleKey: 'prefs.recording.enabled',
    descKey: 'prefs.desc.recordingEnabled',
  },
  recordingMode: {
    section: 'recording',
    titleKey: 'record.mode' as MessageKey,
    descKey: 'prefs.desc.recordingMode' as MessageKey,
  },
  recordProjection: {
    section: 'recording',
    titleKey: 'record.projection' as MessageKey,
    descKey: 'prefs.desc.recordProjection' as MessageKey,
  },
  secPerRev: {
    section: 'recording',
    titleKey: 'record.secPerRev',
    descKey: 'prefs.desc.secPerRev',
  },
  export: {
    section: 'recording',
    titleKey: 'record.export',
    descKey: 'prefs.desc.export',
  },
  frameCount: {
    section: 'recording',
    titleKey: 'record.frameCount' as MessageKey,
    descKey: 'prefs.desc.frameCount' as MessageKey,
  },
  fps: {
    section: 'recording',
    titleKey: 'record.fps' as MessageKey,
    descKey: 'prefs.desc.fps' as MessageKey,
  },
  exportSequence: {
    section: 'recording',
    titleKey: 'record.exportSequence' as MessageKey,
    descKey: 'prefs.desc.exportSequence' as MessageKey,
  },
  exportAtlas: {
    section: 'recording',
    titleKey: 'record.exportAtlas' as MessageKey,
    descKey: 'prefs.desc.exportAtlas' as MessageKey,
  },
  exportBackground: {
    section: 'recording',
    titleKey: 'record.exportBackground' as MessageKey,
    descKey: 'prefs.desc.exportBackground' as MessageKey,
  },
  jpegNoBgMode: {
    section: 'recording',
    titleKey: 'record.jpegNoBgMode' as MessageKey,
    descKey: 'prefs.desc.jpegNoBgMode' as MessageKey,
  },
  imageFlattenColor: {
    section: 'recording',
    titleKey: 'record.flattenColor' as MessageKey,
    descKey: 'prefs.desc.imageFlattenColor' as MessageKey,
  },
  videoFlattenColor: {
    section: 'recording',
    titleKey: 'record.flattenColor' as MessageKey,
    descKey: 'prefs.desc.videoFlattenColor' as MessageKey,
  },
  atlasPackMode: {
    section: 'recording',
    titleKey: 'record.atlasPackMode' as MessageKey,
    descKey: 'prefs.desc.atlasPackMode' as MessageKey,
  },
  atlasMaxEdge: {
    section: 'recording',
    titleKey: 'record.atlasMaxEdge' as MessageKey,
    descKey: 'prefs.desc.atlasMaxEdge' as MessageKey,
  },
  multiAxis: {
    section: 'recording',
    titleKey: 'record.multiAxis' as MessageKey,
    descKey: 'prefs.desc.multiAxis' as MessageKey,
  },
  pitchAngles: {
    section: 'recording',
    titleKey: 'record.pitchAngles' as MessageKey,
    descKey: 'prefs.desc.pitchAngles' as MessageKey,
  },
  imageFormat: {
    section: 'recording',
    titleKey: 'record.imageFormat' as MessageKey,
    descKey: 'prefs.desc.imageFormat' as MessageKey,
  },
  imageQuality: {
    section: 'recording',
    titleKey: 'record.imageQuality' as MessageKey,
    descKey: 'prefs.desc.imageQuality' as MessageKey,
  },
  sequencePackage: {
    section: 'recording',
    titleKey: 'record.sequencePackage' as MessageKey,
    descKey: 'prefs.desc.sequencePackage' as MessageKey,
  },
  videoSize: {
    section: 'recording',
    titleKey: 'record.size',
    descKey: 'prefs.desc.videoSize' as MessageKey,
  },
  imageSize: {
    section: 'recording',
    titleKey: 'record.size',
    descKey: 'prefs.desc.imageSize' as MessageKey,
  },
  videoQuality: {
    section: 'recording',
    titleKey: 'record.quality',
    descKey: 'prefs.desc.videoQuality' as MessageKey,
  },
  imageCaptureQuality: {
    section: 'recording',
    titleKey: 'record.quality',
    descKey: 'prefs.desc.imageCaptureQuality' as MessageKey,
  },
  videoOutputLocation: {
    section: 'recording',
    titleKey: 'record.outputLocation',
    descKey: 'prefs.desc.videoOutputLocation' as MessageKey,
  },
  videoOutputPath: {
    section: 'recording',
    titleKey: 'record.outputPath',
    descKey: 'prefs.desc.videoOutputPath' as MessageKey,
  },
  imageOutputLocation: {
    section: 'recording',
    titleKey: 'record.outputLocation',
    descKey: 'prefs.desc.imageOutputLocation' as MessageKey,
  },
  imageOutputPath: {
    section: 'recording',
    titleKey: 'record.outputPath',
    descKey: 'prefs.desc.imageOutputPath' as MessageKey,
  },
  lightingMode: {
    section: 'lighting',
    titleKey: 'lighting.mode',
    descKey: 'prefs.desc.lightingMode',
  },
  exposure: {
    section: 'lighting',
    titleKey: 'lighting.exposure',
    descKey: 'prefs.desc.exposure',
  },
  envIntensity: {
    section: 'lighting',
    titleKey: 'lighting.envIntensity',
    descKey: 'prefs.desc.envIntensity',
  },
  aboutLicense: {
    section: 'about',
    titleKey: 'prefs.about.license',
    descKey: 'prefs.desc.about.license',
  },
}

export type ShowSettingFn = (id: SettingId) => boolean

export function matchesQuery(query: string, ...texts: string[]) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return texts.some(text => text.toLowerCase().includes(q))
}

export function clonePrefs(prefs: AppPreferences): AppPreferences {
  return structuredClone(prefs)
}

export function prefsEqual(a: AppPreferences, b: AppPreferences): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function PrefGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="prefs-group">
      <h4 className="prefs-group-title">{title}</h4>
      {children}
    </section>
  )
}

export function PrefRow({
  id,
  title,
  description,
  controlClassName,
  layout = 'row',
  children,
}: {
  id?: string
  title: string
  description: string
  controlClassName?: string
  layout?: 'row' | 'stack'
  children: ReactNode
}) {
  return (
    <div className={`prefs-row${layout === 'stack' ? ' is-stack' : ''}`}>
      <div className="prefs-row-text">
        {id ? (
          <label className="prefs-row-title" htmlFor={id}>
            {title}
          </label>
        ) : (
          <span className="prefs-row-title">{title}</span>
        )}
        <p className="prefs-row-desc">{description}</p>
      </div>
      <div className={`prefs-row-control${controlClassName ? ` ${controlClassName}` : ''}`}>
        {children}
      </div>
    </div>
  )
}

export function PrefToggle({
  id,
  checked,
  onChange,
  disabled,
}: {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  return (
    <Switch
      id={id}
      checked={checked}
      disabled={disabled}
      onChange={(_, next) => onChange(next)}
    />
  )
}

export function OutputDirField({
  id,
  title,
  description,
  value,
  chooseLabel,
  desktopAvailable,
  fullWidth,
  controlClassName,
  onChoose,
}: {
  id: string
  title: string
  description: string
  value: string
  chooseLabel: string
  desktopAvailable: boolean
  fullWidth?: boolean
  controlClassName?: string
  onChoose: () => void
}) {
  return (
    <PrefRow
      id={id}
      title={title}
      description={description}
      controlClassName={controlClassName}
    >
      <TextField
        id={id}
        type="text"
        size="small"
        fullWidth={fullWidth}
        className="prefs-output-path"
        value={value}
        slotProps={{
          input: {
            readOnly: true,
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  edge="end"
                  size="small"
                  disabled={!desktopAvailable}
                  aria-label={chooseLabel}
                  title={chooseLabel}
                  onClick={onChoose}
                >
                  <Icon icon="material-symbols:folder-open" aria-hidden />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
        aria-label={title}
      />
    </PrefRow>
  )
}

function clampCustomDimension(raw: string, fallback: number): number {
  return Math.max(2, Math.min(8192, Number(raw) || fallback))
}

export function DimensionPairRow({
  id,
  width,
  height,
  defaultWidth,
  defaultHeight,
  onWidthChange,
  onHeightChange,
}: {
  id: string
  width: number
  height: number
  defaultWidth: number
  defaultHeight: number
  onWidthChange: (width: number) => void
  onHeightChange: (height: number) => void
}) {
  const t = useT()
  return (
    <PrefRow
      id={id}
      title={t('record.size.custom')}
      description={t('prefs.desc.customSize' as MessageKey)}
    >
      <div style={{ display: 'flex', gap: 8 }}>
        <TextField
          type="number"
          size="small"
          label={t('record.customWidth')}
          slotProps={{ htmlInput: { min: 2, max: 8192, step: 2 } }}
          value={width}
          onChange={e => onWidthChange(clampCustomDimension(e.target.value, defaultWidth))}
        />
        <TextField
          type="number"
          size="small"
          label={t('record.customHeight')}
          slotProps={{ htmlInput: { min: 2, max: 8192, step: 2 } }}
          value={height}
          onChange={e => onHeightChange(clampCustomDimension(e.target.value, defaultHeight))}
        />
      </div>
    </PrefRow>
  )
}
