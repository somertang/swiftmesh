import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import type { FC } from 'react'
import { RECORD_PROJECTION_OPTIONS, type RecordProjection } from '../../config/cameraDefaults'
import type {
  AtlasPackMode,
  JpegNoBgMode,
  RecordingExportFormat,
  RecordingImageFormat,
  RecordingMode,
  RecordingSequencePackage,
} from '../../desktopTypes'
import { useT, type MessageKey } from '../../i18n'
import { ATLAS_MAX_EDGE_PRESETS, clampAtlasMaxEdge } from '../../lib/atlasLayout'
import { DEFAULT_SECONDS_PER_REV } from '../../lib/modelTab'
import { parsePitchAnglesText, pitchAnglesToText } from '../../lib/multiAxisManifest'
import type { RecordingPreferences } from '../../lib/preferences'
import {
  ATLAS_PACK_MODE_OPTIONS,
  JPEG_NO_BG_MODE_OPTIONS,
  RECORDING_EXPORT_FORMAT_OPTIONS,
  RECORDING_FPS_OPTIONS,
  RECORDING_IMAGE_FORMAT_OPTIONS,
  RECORDING_MODE_OPTIONS,
  RECORDING_QUALITY_OPTIONS,
  RECORDING_SEQUENCE_PACKAGE_OPTIONS,
  RECORDING_SIZE_PRESETS,
  normalizeRecordingQuality,
} from '../../lib/recordingPresets'
import { AtlasPreviewSummary } from '../AtlasPreviewSummary'
import { FlattenColorField } from '../FlattenColorField'
import { FrameCountControl } from '../FrameCountControl'
import {
  DimensionPairRow,
  OutputDirField,
  PrefGroup,
  PrefRow,
  PrefToggle,
  type ShowSettingFn,
} from './prefsShared'

interface RecordingSectionProps {
  show: ShowSettingFn
  recording: RecordingPreferences
  updateRecording: (patch: Partial<RecordingPreferences>) => void
  desktopAvailable: boolean
  chooseOutputDir: () => Promise<string | null>
  onOutputLocationChange: (which: 'video' | 'images', mode: 'ask' | 'folder') => Promise<void>
}

export const RecordingSection: FC<RecordingSectionProps> = ({
  show,
  recording,
  updateRecording,
  desktopAvailable,
  chooseOutputDir,
  onOutputLocationChange,
}) => {
  const t = useT()

  const showVideoGroup =
    show('export') ||
    show('secPerRev') ||
    show('fps') ||
    show('videoSize') ||
    show('videoQuality') ||
    show('videoFlattenColor') ||
    show('videoOutputLocation') ||
    show('videoOutputPath')

  const showImageGroup =
    show('frameCount') ||
    show('exportSequence') ||
    show('exportAtlas') ||
    show('exportBackground') ||
    show('jpegNoBgMode') ||
    show('imageFlattenColor') ||
    show('atlasPackMode') ||
    show('atlasMaxEdge') ||
    show('multiAxis') ||
    show('pitchAngles') ||
    show('imageFormat') ||
    show('imageQuality') ||
    show('sequencePackage') ||
    show('imageSize') ||
    show('imageCaptureQuality') ||
    show('imageOutputLocation') ||
    show('imageOutputPath')

  return (
    <>
      {show('recordingEnabled') ? (
        <PrefGroup title={t('prefs.group.feature')}>
          <PrefRow
            id="prefs-recording-enabled"
            title={t('prefs.recording.enabled')}
            description={t('prefs.desc.recordingEnabled')}
          >
            <PrefToggle
              id="prefs-recording-enabled"
              checked={recording.enabled}
              onChange={checked => updateRecording({ enabled: checked })}
            />
          </PrefRow>
        </PrefGroup>
      ) : null}
      {show('recordingMode') || show('recordProjection') ? (
        <PrefGroup title={t('prefs.group.defaults')}>
          {show('recordingMode') ? (
            <PrefRow
              id="prefs-recording-mode"
              title={t('record.mode' as MessageKey)}
              description={t('prefs.desc.recordingMode' as MessageKey)}
            >
              <TextField
                id="prefs-recording-mode"
                select
                size="small"
                value={recording.recordingMode}
                onChange={e =>
                  updateRecording({
                    recordingMode: e.target.value as RecordingMode,
                  })
                }
              >
                {RECORDING_MODE_OPTIONS.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {t(`record.mode.${opt.value}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('recordProjection') ? (
            <PrefRow
              id="prefs-record-projection"
              title={t('record.projection' as MessageKey)}
              description={t('prefs.desc.recordProjection' as MessageKey)}
            >
              <TextField
                id="prefs-record-projection"
                select
                size="small"
                value={recording.recordProjection}
                onChange={e =>
                  updateRecording({
                    recordProjection: e.target.value as RecordProjection,
                  })
                }
              >
                {RECORD_PROJECTION_OPTIONS.map(value => (
                  <MenuItem key={value} value={value}>
                    {t(`record.projection.${value}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
        </PrefGroup>
      ) : null}
      {showVideoGroup ? (
        <PrefGroup title={t('prefs.group.videoDefaults' as MessageKey)}>
          {show('export') ? (
            <PrefRow
              id="prefs-format"
              title={t('record.export')}
              description={t('prefs.desc.export')}
            >
              <TextField
                id="prefs-format"
                select
                size="small"
                value={recording.videoExportFormat}
                onChange={e =>
                  updateRecording({
                    videoExportFormat: e.target.value as RecordingExportFormat,
                  })
                }
              >
                {RECORDING_EXPORT_FORMAT_OPTIONS.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {t(`record.format.${opt.value}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('secPerRev') ? (
            <PrefRow
              id="prefs-sec"
              title={t('record.secPerRev')}
              description={t('prefs.desc.secPerRev')}
            >
              <TextField
                id="prefs-sec"
                type="number"
                size="small"
                slotProps={{
                  htmlInput: { min: 3, max: 60, step: 1 },
                }}
                value={recording.secondsPerRevolution}
                onChange={e =>
                  updateRecording({
                    secondsPerRevolution: Number(e.target.value) || DEFAULT_SECONDS_PER_REV,
                  })
                }
              />
            </PrefRow>
          ) : null}
          {show('fps') ? (
            <PrefRow
              id="prefs-fps"
              title={t('record.fps' as MessageKey)}
              description={t('prefs.desc.fps' as MessageKey)}
            >
              <TextField
                id="prefs-fps"
                select
                size="small"
                value={recording.recordingFps}
                onChange={e =>
                  updateRecording({
                    recordingFps: Number(e.target.value) || 30,
                  })
                }
              >
                {RECORDING_FPS_OPTIONS.map(n => (
                  <MenuItem key={n} value={n}>
                    {n}
                  </MenuItem>
                ))}
                {!(RECORDING_FPS_OPTIONS as readonly number[]).includes(recording.recordingFps) ? (
                  <MenuItem value={recording.recordingFps}>{recording.recordingFps}</MenuItem>
                ) : null}
              </TextField>
            </PrefRow>
          ) : null}
          {show('videoSize') ? (
            <PrefRow
              id="prefs-video-size"
              title={t('record.size')}
              description={t('prefs.desc.videoSize' as MessageKey)}
            >
              <TextField
                id="prefs-video-size"
                select
                size="small"
                value={recording.videoSizeId}
                onChange={e => updateRecording({ videoSizeId: e.target.value })}
              >
                {RECORDING_SIZE_PRESETS.map(preset => (
                  <MenuItem key={preset.id} value={preset.id}>
                    {t(`record.size.${preset.id}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('videoSize') && recording.videoSizeId === 'custom' ? (
            <DimensionPairRow
              id="prefs-video-custom-size"
              width={recording.videoCustomWidth}
              height={recording.videoCustomHeight}
              defaultWidth={1920}
              defaultHeight={1080}
              onWidthChange={videoCustomWidth => updateRecording({ videoCustomWidth })}
              onHeightChange={videoCustomHeight => updateRecording({ videoCustomHeight })}
            />
          ) : null}
          {show('videoFlattenColor') && !recording.exportBackground ? (
            <PrefRow
              id="prefs-video-flatten-color"
              title={t('record.flattenColor' as MessageKey)}
              description={t('prefs.desc.videoFlattenColor' as MessageKey)}
            >
              <FlattenColorField
                id="prefs-video-flatten-color"
                value={recording.videoFlattenColor}
                ariaLabel={t('record.flattenColor' as MessageKey)}
                onChange={videoFlattenColor => updateRecording({ videoFlattenColor })}
              />
            </PrefRow>
          ) : null}
          {show('videoQuality') ? (
            <PrefRow
              id="prefs-video-quality"
              title={t('record.quality')}
              description={t('prefs.desc.videoQuality' as MessageKey)}
            >
              <TextField
                id="prefs-video-quality"
                select
                size="small"
                value={normalizeRecordingQuality(recording.videoQuality)}
                onChange={e =>
                  updateRecording({
                    videoQuality: normalizeRecordingQuality(e.target.value),
                  })
                }
              >
                {RECORDING_QUALITY_OPTIONS.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {t(`record.quality.${opt.value}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('videoOutputLocation') ? (
            <PrefRow
              id="prefs-video-output-location"
              title={t('record.outputLocation')}
              description={t('prefs.desc.videoOutputLocation' as MessageKey)}
            >
              <TextField
                id="prefs-video-output-location"
                select
                size="small"
                value={recording.videoOutputDir ? 'folder' : 'ask'}
                onChange={e => {
                  void onOutputLocationChange('video', e.target.value as 'ask' | 'folder')
                }}
              >
                <MenuItem value="ask">{t('record.outputLocation.ask')}</MenuItem>
                <MenuItem value="folder" disabled={!desktopAvailable}>
                  {t('record.outputLocation.folder')}
                </MenuItem>
              </TextField>
            </PrefRow>
          ) : null}
          {show('videoOutputPath') && recording.videoOutputDir ? (
            <OutputDirField
              id="prefs-video-output-path"
              title={t('record.outputPath')}
              description={t('prefs.desc.videoOutputPath' as MessageKey)}
              value={recording.videoOutputDir}
              chooseLabel={t('record.outputDir.choose')}
              desktopAvailable={desktopAvailable}
              controlClassName="is-wide"
              onChoose={() => {
                void chooseOutputDir().then(dir => {
                  if (dir) updateRecording({ videoOutputDir: dir })
                })
              }}
            />
          ) : null}
        </PrefGroup>
      ) : null}
      {showImageGroup ? (
        <PrefGroup title={t('prefs.group.imageDefaults' as MessageKey)}>
          {show('frameCount') ? (
            <PrefRow
              id="prefs-frame-count"
              title={t('record.frameCount' as MessageKey)}
              description={t('prefs.desc.frameCount' as MessageKey)}
            >
              <FrameCountControl
                id="prefs-frame-count"
                value={recording.frameCount}
                ariaLabel={t('record.frameCount' as MessageKey)}
                onChange={frameCount => updateRecording({ frameCount })}
              />
            </PrefRow>
          ) : null}
          {show('exportSequence') ? (
            <PrefRow
              id="prefs-export-sequence"
              title={t('record.exportSequence' as MessageKey)}
              description={t('prefs.desc.exportSequence' as MessageKey)}
            >
              <PrefToggle
                id="prefs-export-sequence"
                checked={recording.exportSequence}
                onChange={exportSequence => updateRecording({ exportSequence })}
              />
            </PrefRow>
          ) : null}
          {show('exportAtlas') ? (
            <PrefRow
              id="prefs-export-atlas"
              title={t('record.exportAtlas' as MessageKey)}
              description={t('prefs.desc.exportAtlas' as MessageKey)}
            >
              <PrefToggle
                id="prefs-export-atlas"
                checked={recording.exportAtlas}
                onChange={exportAtlas => updateRecording({ exportAtlas })}
              />
            </PrefRow>
          ) : null}
          {show('exportBackground') ? (
            <PrefRow
              id="prefs-export-background"
              title={t('record.exportBackground' as MessageKey)}
              description={t('prefs.desc.exportBackground' as MessageKey)}
            >
              <PrefToggle
                id="prefs-export-background"
                checked={recording.exportBackground}
                onChange={exportBackground => updateRecording({ exportBackground })}
              />
            </PrefRow>
          ) : null}
          {show('jpegNoBgMode') &&
          !recording.exportBackground &&
          recording.imageFormat === 'jpeg' ? (
            <PrefRow
              id="prefs-jpeg-nobg-mode"
              title={t('record.jpegNoBgMode' as MessageKey)}
              description={t('prefs.desc.jpegNoBgMode' as MessageKey)}
            >
              <TextField
                id="prefs-jpeg-nobg-mode"
                select
                size="small"
                value={recording.jpegNoBgMode}
                onChange={e => updateRecording({ jpegNoBgMode: e.target.value as JpegNoBgMode })}
              >
                {JPEG_NO_BG_MODE_OPTIONS.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {t(`record.jpegNoBgMode.${opt.value}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('imageFlattenColor') &&
          !recording.exportBackground &&
          recording.imageFormat === 'jpeg' ? (
            <PrefRow
              id="prefs-image-flatten-color"
              title={t('record.flattenColor' as MessageKey)}
              description={t('prefs.desc.imageFlattenColor' as MessageKey)}
            >
              <FlattenColorField
                id="prefs-image-flatten-color"
                value={recording.imageFlattenColor}
                ariaLabel={t('record.flattenColor' as MessageKey)}
                onChange={imageFlattenColor => updateRecording({ imageFlattenColor })}
              />
            </PrefRow>
          ) : null}
          {show('atlasPackMode') && recording.exportAtlas ? (
            <PrefRow
              id="prefs-atlas-pack-mode"
              title={t('record.atlasPackMode' as MessageKey)}
              description={t('prefs.desc.atlasPackMode' as MessageKey)}
            >
              <TextField
                id="prefs-atlas-pack-mode"
                select
                size="small"
                value={recording.atlasPackMode}
                onChange={e =>
                  updateRecording({
                    atlasPackMode: e.target.value as AtlasPackMode,
                  })
                }
              >
                {ATLAS_PACK_MODE_OPTIONS.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {t(`record.atlasPackMode.${opt.value}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('atlasMaxEdge') && recording.exportAtlas ? (
            <PrefRow
              id="prefs-atlas-max-edge"
              title={t('record.atlasMaxEdge' as MessageKey)}
              description={t('prefs.desc.atlasMaxEdge' as MessageKey)}
            >
              <TextField
                id="prefs-atlas-max-edge"
                select
                size="small"
                value={
                  (ATLAS_MAX_EDGE_PRESETS as readonly number[]).includes(recording.atlasMaxEdge)
                    ? String(recording.atlasMaxEdge)
                    : 'custom'
                }
                onChange={e => {
                  const v = e.target.value
                  if (v === 'custom') {
                    updateRecording({
                      atlasMaxEdge: clampAtlasMaxEdge(
                        (ATLAS_MAX_EDGE_PRESETS as readonly number[]).includes(
                          recording.atlasMaxEdge
                        )
                          ? 3072
                          : recording.atlasMaxEdge
                      ),
                    })
                    return
                  }
                  updateRecording({ atlasMaxEdge: clampAtlasMaxEdge(Number(v)) })
                }}
              >
                {ATLAS_MAX_EDGE_PRESETS.map(edge => (
                  <MenuItem key={edge} value={String(edge)}>
                    {edge}
                  </MenuItem>
                ))}
                <MenuItem value="custom">{t('record.atlasMaxEdge.custom')}</MenuItem>
              </TextField>
            </PrefRow>
          ) : null}
          {show('atlasMaxEdge') &&
          recording.exportAtlas &&
          !(ATLAS_MAX_EDGE_PRESETS as readonly number[]).includes(recording.atlasMaxEdge) ? (
            <PrefRow
              id="prefs-atlas-max-edge-custom"
              title={t('record.atlasMaxEdge' as MessageKey)}
              description={t('prefs.desc.atlasMaxEdge' as MessageKey)}
            >
              <TextField
                id="prefs-atlas-max-edge-custom"
                type="number"
                size="small"
                slotProps={{ htmlInput: { min: 256, max: 16384, step: 1 } }}
                value={recording.atlasMaxEdge}
                onChange={e =>
                  updateRecording({
                    atlasMaxEdge: clampAtlasMaxEdge(Number(e.target.value)),
                  })
                }
              />
            </PrefRow>
          ) : null}
          {show('multiAxis') ? (
            <PrefRow
              id="prefs-multi-axis"
              title={t('record.multiAxis' as MessageKey)}
              description={t('prefs.desc.multiAxis' as MessageKey)}
            >
              <PrefToggle
                id="prefs-multi-axis"
                checked={recording.multiAxisEnabled}
                onChange={multiAxisEnabled => updateRecording({ multiAxisEnabled })}
              />
            </PrefRow>
          ) : null}
          {show('pitchAngles') && recording.multiAxisEnabled ? (
            <PrefRow
              id="prefs-pitch-angles"
              title={t('record.pitchAngles' as MessageKey)}
              description={t('prefs.desc.pitchAngles' as MessageKey)}
              controlClassName="is-wide"
            >
              <TextField
                id="prefs-pitch-angles"
                size="small"
                value={pitchAnglesToText(recording.pitchAngles)}
                onChange={e => {
                  const parsed = parsePitchAnglesText(e.target.value)
                  if (parsed) updateRecording({ pitchAngles: parsed })
                }}
                placeholder="-15, 0, 25, 50, 75"
              />
            </PrefRow>
          ) : null}
          {show('imageFormat') ? (
            <PrefRow
              id="prefs-image-format"
              title={t('record.imageFormat' as MessageKey)}
              description={t('prefs.desc.imageFormat' as MessageKey)}
            >
              <TextField
                id="prefs-image-format"
                select
                size="small"
                value={recording.imageFormat}
                onChange={e =>
                  updateRecording({
                    imageFormat: e.target.value as RecordingImageFormat,
                  })
                }
              >
                {RECORDING_IMAGE_FORMAT_OPTIONS.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {t(`record.imageFormat.${opt.value}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('imageQuality') && recording.imageFormat !== 'png' ? (
            <PrefRow
              id="prefs-image-quality"
              title={t('record.imageQuality' as MessageKey)}
              description={t('prefs.desc.imageQuality' as MessageKey)}
            >
              <TextField
                id="prefs-image-quality"
                type="number"
                size="small"
                slotProps={{ htmlInput: { min: 1, max: 100, step: 1 } }}
                value={recording.imageQuality}
                onChange={e =>
                  updateRecording({
                    imageQuality: Math.max(1, Math.min(100, Number(e.target.value) || 92)),
                  })
                }
              />
            </PrefRow>
          ) : null}
          {show('sequencePackage') && recording.exportSequence ? (
            <PrefRow
              id="prefs-sequence-package"
              title={t('record.sequencePackage' as MessageKey)}
              description={t('prefs.desc.sequencePackage' as MessageKey)}
            >
              <TextField
                id="prefs-sequence-package"
                select
                size="small"
                value={recording.sequencePackage}
                onChange={e =>
                  updateRecording({
                    sequencePackage: e.target.value as RecordingSequencePackage,
                  })
                }
              >
                {RECORDING_SEQUENCE_PACKAGE_OPTIONS.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {t(`record.sequencePackage.${opt.value}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('imageSize') ? (
            <PrefRow
              id="prefs-image-size"
              title={t('record.size')}
              description={t('prefs.desc.imageSize' as MessageKey)}
            >
              <TextField
                id="prefs-image-size"
                select
                size="small"
                value={recording.imageSizeId}
                onChange={e => updateRecording({ imageSizeId: e.target.value })}
              >
                {RECORDING_SIZE_PRESETS.map(preset => (
                  <MenuItem key={preset.id} value={preset.id}>
                    {t(`record.size.${preset.id}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('imageSize') && recording.imageSizeId === 'custom' ? (
            <DimensionPairRow
              id="prefs-image-custom-size"
              width={recording.imageCustomWidth}
              height={recording.imageCustomHeight}
              defaultWidth={1280}
              defaultHeight={720}
              onWidthChange={imageCustomWidth => updateRecording({ imageCustomWidth })}
              onHeightChange={imageCustomHeight => updateRecording({ imageCustomHeight })}
            />
          ) : null}
          {show('imageSize') && recording.exportAtlas ? (
            <PrefRow
              id="prefs-atlas-preview"
              title={t('record.atlasPreview.label')}
              description={t('prefs.desc.atlasPackMode' as MessageKey)}
              controlClassName="is-wide"
            >
              <AtlasPreviewSummary
                tileW={
                  recording.imageSizeId === 'custom'
                    ? recording.imageCustomWidth
                    : RECORDING_SIZE_PRESETS.find(p => p.id === recording.imageSizeId)?.width ??
                      1280
                }
                tileH={
                  recording.imageSizeId === 'custom'
                    ? recording.imageCustomHeight
                    : RECORDING_SIZE_PRESETS.find(p => p.id === recording.imageSizeId)?.height ??
                      720
                }
                frameCount={recording.frameCount}
                packMode={recording.atlasPackMode}
                maxEdge={recording.atlasMaxEdge}
                pitchCount={recording.multiAxisEnabled ? recording.pitchAngles.length : 1}
              />
            </PrefRow>
          ) : null}
          {show('imageCaptureQuality') ? (
            <PrefRow
              id="prefs-image-capture-quality"
              title={t('record.quality')}
              description={t('prefs.desc.imageCaptureQuality' as MessageKey)}
            >
              <TextField
                id="prefs-image-capture-quality"
                select
                size="small"
                value={normalizeRecordingQuality(recording.imageCaptureQuality)}
                onChange={e =>
                  updateRecording({
                    imageCaptureQuality: normalizeRecordingQuality(e.target.value),
                  })
                }
              >
                {RECORDING_QUALITY_OPTIONS.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {t(`record.quality.${opt.value}` as MessageKey)}
                  </MenuItem>
                ))}
              </TextField>
            </PrefRow>
          ) : null}
          {show('imageOutputLocation') ? (
            <PrefRow
              id="prefs-image-output-location"
              title={t('record.outputLocation')}
              description={t('prefs.desc.imageOutputLocation' as MessageKey)}
            >
              <TextField
                id="prefs-image-output-location"
                select
                size="small"
                value={recording.imageOutputDir ? 'folder' : 'ask'}
                onChange={e => {
                  void onOutputLocationChange('images', e.target.value as 'ask' | 'folder')
                }}
              >
                <MenuItem value="ask">{t('record.outputLocation.ask')}</MenuItem>
                <MenuItem value="folder" disabled={!desktopAvailable}>
                  {t('record.outputLocation.folder')}
                </MenuItem>
              </TextField>
            </PrefRow>
          ) : null}
          {show('imageOutputPath') && recording.imageOutputDir ? (
            <OutputDirField
              id="prefs-image-output-path"
              title={t('record.outputPath')}
              description={t('prefs.desc.imageOutputPath' as MessageKey)}
              value={recording.imageOutputDir}
              chooseLabel={t('record.outputDir.choose')}
              desktopAvailable={desktopAvailable}
              controlClassName="is-wide"
              onChoose={() => {
                void chooseOutputDir().then(dir => {
                  if (dir) updateRecording({ imageOutputDir: dir })
                })
              }}
            />
          ) : null}
        </PrefGroup>
      ) : null}
    </>
  )
}
