import { useCallback, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import type { FileSavedTitleKey } from '../components/AppToastStack'
import type { CaptureHandle } from '../components/ViewerScene'
import type { RecordingMode } from '../desktopTypes'
import { useT } from '../i18n'
import { ATLAS_MAX_EDGE_DEFAULT, clampAtlasMaxEdge, previewAtlasPack } from '../lib/atlasLayout'
import { cameraForRecording } from '../lib/cameraFocus'
import { focusGroup, getActiveTab, patchTab, type ModelTab, type TabState } from '../lib/modelTab'
import {
  buildMultiAxisManifest,
  buildPitchLevelFromPreview,
  formatPitchForFilename,
  stemFromAtlasPath,
  type PitchLevelSheet,
} from '../lib/multiAxisManifest'
import { cloneRecordingPreferences, type RecordingPreferences } from '../lib/preferences'
import { captureFrameSequence } from '../lib/recordCanvas'
import {
  getRecordingSizePreset,
  needsExportMask,
  normalizeRecordingQuality,
  renderScaleForQuality,
  resolveRecordingCapturePlan,
  resolveRecordingOutputSize,
  toEvenDimension,
} from '../lib/recordingPresets'

export interface UseRecordingWorkflowOptions {
  tabStateRef: MutableRefObject<TabState>
  setTabState: Dispatch<SetStateAction<TabState>>
  canvasRefs: MutableRefObject<Record<string, HTMLCanvasElement | null>>
  captureHandleRefs: MutableRefObject<Record<string, { current: CaptureHandle | null }>>
  recordingPrefsRef: MutableRefObject<RecordingPreferences>
  recording: boolean
  exporting: boolean
  pushFileSavedToast: (
    path: string,
    titleKey: FileSavedTitleKey,
    durationMs?: number,
    detail?: string
  ) => void
}

function waitForCameraApply(): Promise<void> {
  return new Promise(resolve => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.setTimeout(resolve, 50)
      })
    })
  })
}

async function runCapturePreflight(
  captureHandle: CaptureHandle,
  initialPlan: ReturnType<CaptureHandle['planCapture']>,
  exportMask: boolean,
  autoAdjustedMessage: string
): Promise<ReturnType<CaptureHandle['planCapture']>> {
  let plannedCapture = initialPlan
  const runPreflightPass = async () => {
    const rotations = [0, Math.PI / 6]
    for (const rotationY of rotations) {
      await captureHandle.captureFrame(
        rotationY,
        plannedCapture.outputSize,
        plannedCapture.renderScale
      )
      if (exportMask && captureHandle.captureMaskFrame) {
        await captureHandle.captureMaskFrame(
          rotationY,
          plannedCapture.outputSize,
          plannedCapture.renderScale
        )
      }
    }
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await runPreflightPass()
      return plannedCapture
    } catch (error) {
      if (attempt === 2) {
        throw error
      }
      const degradedSize = {
        width: toEvenDimension(Math.max(2, Math.floor(plannedCapture.outputSize.width * 0.85))),
        height: toEvenDimension(Math.max(2, Math.floor(plannedCapture.outputSize.height * 0.85))),
      }
      const degradedScale = Math.max(1, plannedCapture.renderScale - 0.5)
      const nextPlan = captureHandle.planCapture(degradedSize, degradedScale)
      const unchanged =
        nextPlan.renderScale === plannedCapture.renderScale &&
        nextPlan.outputSize.width === plannedCapture.outputSize.width &&
        nextPlan.outputSize.height === plannedCapture.outputSize.height
      if (unchanged) {
        throw error
      }
      plannedCapture = {
        ...nextPlan,
        adjusted: true,
        reason: nextPlan.reason ?? autoAdjustedMessage,
      }
    }
  }
  return plannedCapture
}

export function useRecordingWorkflow({
  tabStateRef,
  setTabState,
  canvasRefs,
  captureHandleRefs,
  recordingPrefsRef,
  recording,
  exporting,
  pushFileSavedToast,
}: UseRecordingWorkflowOptions) {
  const t = useT()
  const abortRef = useRef({ aborted: false })

  const startRecording = useCallback(
    async (groupId: string, mode?: RecordingMode) => {
      setTabState(prev => focusGroup(prev, groupId))
      const state = focusGroup(tabStateRef.current, groupId)
      const tab = getActiveTab(state, groupId)
      const recordingMode = mode ?? tab.recordingMode
      const patchRecordingTab = (patch: Partial<ModelTab>) => {
        setTabState(prev => patchTab(prev, tab.id, patch))
      }

      if (mode && mode !== tab.recordingMode) {
        patchRecordingTab({ recordingMode: mode })
      }

      patchRecordingTab({ error: null })
      const canvas = canvasRefs.current[groupId]
      if (!canvas || !tab.model) {
        patchRecordingTab({ error: t('error.loadBeforeRecord') })
        return
      }
      const captureHandle = captureHandleRefs.current[groupId]?.current
      if (!captureHandle) {
        patchRecordingTab({ error: t('error.sceneNotReady') })
        return
      }

      if (!window.desktop) {
        patchRecordingTab({ error: t('error.desktopUnavailable') })
        return
      }

      const rec = cloneRecordingPreferences(recordingPrefsRef.current)

      if (recordingMode === 'images' && !rec.exportSequence && !rec.exportAtlas) {
        patchRecordingTab({ error: t('record.imagesNeedOutput') })
        return
      }

      const stem = tab.model.label || 'model'
      const isImages = recordingMode === 'images'
      const exportMask =
        isImages &&
        needsExportMask({
          imageFormat: rec.imageFormat,
          exportBackground: rec.exportBackground,
          jpegNoBgMode: rec.jpegNoBgMode,
        })
      const multiAxis = isImages && rec.multiAxisEnabled
      const pitchAngles = multiAxis
        ? rec.pitchAngles.length > 0
          ? rec.pitchAngles
          : [-15, 0, 25, 50, 75]
        : [0]
      if (multiAxis && pitchAngles.length === 0) {
        patchRecordingTab({ error: t('record.pitchAngles.invalid') })
        return
      }

      const quality = normalizeRecordingQuality(
        isImages ? rec.imageCaptureQuality : rec.videoQuality
      )
      const sizeId = isImages ? rec.imageSizeId : rec.videoSizeId
      const { totalFrames, encodeFps } = resolveRecordingCapturePlan({
        mode: recordingMode,
        frameCount: rec.frameCount,
        secondsPerRevolution: rec.secondsPerRevolution,
        recordingFps: rec.recordingFps,
      })
      const fps = encodeFps
      const sizePreset = getRecordingSizePreset(sizeId)
      const customSize = isImages
        ? { width: rec.imageCustomWidth, height: rec.imageCustomHeight }
        : { width: rec.videoCustomWidth, height: rec.videoCustomHeight }
      const outputSize = resolveRecordingOutputSize(canvas, sizePreset, customSize)
      const atlasMaxEdge = clampAtlasMaxEdge(rec.atlasMaxEdge, ATLAS_MAX_EDGE_DEFAULT)
      const requestedScale =
        sizePreset.width != null && sizePreset.width >= 3840 && quality !== 'standard'
          ? 1
          : sizeId === 'custom' && outputSize.width >= 3840 && quality !== 'standard'
            ? 1
            : renderScaleForQuality(quality)
      let plannedCapture = captureHandle.planCapture(outputSize, requestedScale)

      try {
        plannedCapture = await runCapturePreflight(
          captureHandle,
          plannedCapture,
          exportMask,
          t('error.recordingAutoAdjusted')
        )
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        patchRecordingTab({ error: `${t('error.recordingPreflightFailed')}: ${reason}` })
        return
      }

      if (plannedCapture.adjusted) {
        patchRecordingTab({
          error: plannedCapture.reason ?? t('error.recordingAutoAdjusted'),
        })
      }

      const baseName = `${stem}-turntable_${sizeId}_${quality}`
      let outputDir = isImages ? rec.imageOutputDir : rec.videoOutputDir
      let batchStem = baseName
      const savedCamera = { ...tab.camera }
      const captureCamera = cameraForRecording(savedCamera, rec.recordProjection)
      const overrideProjection = captureCamera.projection !== savedCamera.projection
      const pitchLevels: PitchLevelSheet[] = []
      let lastSavedPath = ''
      let allocatedBaseStem = baseName

      const abort = { aborted: false }
      abortRef.current = abort

      const pitchesToRun = multiAxis ? pitchAngles : [null as number | null]
      const totalCaptureFrames = totalFrames * pitchesToRun.length

      if (overrideProjection) {
        // Swap while recording is still false so CameraRig applies the pose.
        patchRecordingTab({ camera: captureCamera })
        await waitForCameraApply()
      }

      patchRecordingTab({
        recording: true,
        recordingJob: rec,
        progressRad: 0,
        exportPhase: { kind: 'capturing', done: 0, total: totalCaptureFrames },
      })

      // CaptureBridge's useLayoutEffect replaces captureRef.current with a brand-new
      // object whenever capture-affecting props (e.g. captureNeedsAlpha) change. The
      // `captureHandle` snapshot taken above (before recording:true) can go stale —
      // always re-read the live handle before using it so the alpha-aware
      // captureFrame closure is used.
      let liveCaptureHandle = captureHandle
      let activeSessionId: string | null = null

      try {
        if (multiAxis && isImages && !outputDir.trim()) {
          const picked = await window.desktop.pickImagesOutputBase({ defaultName: baseName })
          if (!picked) return
          outputDir = picked.dir
          batchStem = picked.stem
          allocatedBaseStem = picked.stem
        }

        // Wait for ViewerScene to apply noExportBackground + refresh CaptureBridge (useLayoutEffect).
        await waitForCameraApply()
        liveCaptureHandle = captureHandleRefs.current[groupId]?.current ?? liveCaptureHandle

        let globalDone = 0

        for (let pitchIndex = 0; pitchIndex < pitchesToRun.length; pitchIndex++) {
          if (abort.aborted) throw new Error(t('error.noFrames'))

          const pitch = pitchesToRun[pitchIndex]
          if (multiAxis && pitch != null) {
            // Bypass panel sync freeze during recording — write elevation to live camera.
            liveCaptureHandle.setOrbitElevationDegrees(pitch, captureCamera)
            await waitForCameraApply()
            liveCaptureHandle = captureHandleRefs.current[groupId]?.current ?? liveCaptureHandle
          }

          const defaultName =
            multiAxis && pitch != null
              ? `${batchStem}_pitch${formatPitchForFilename(pitch)}`
              : baseName

          const sessionRes = await window.desktop.startRecordingSession({
            defaultName,
            format: isImages ? 'images' : rec.videoExportFormat,
            quality,
            fps,
            sourcePath: tab.model?.path ?? undefined,
            protectedSessionId: tab.model?.protectedSessionId,
            images: isImages
              ? {
                  exportSequence: rec.exportSequence,
                  exportAtlas: rec.exportAtlas,
                  exportBackground: rec.exportBackground,
                  jpegNoBgMode: rec.jpegNoBgMode,
                  imageFlattenColor: rec.imageFlattenColor,
                  imageFormat: rec.imageFormat,
                  imageQuality: rec.imageQuality,
                  sequencePackage: rec.sequencePackage,
                  atlasPackMode: rec.atlasPackMode,
                  atlasMaxEdge,
                }
              : undefined,
          })
          if (!sessionRes.ok) {
            patchRecordingTab({ error: sessionRes.reason })
            return
          }
          activeSessionId = sessionRes.sessionId

          const frameCount = await captureFrameSequence({
            captureHandle: liveCaptureHandle,
            totalFrames,
            outputSize: plannedCapture.outputSize,
            renderScale: plannedCapture.renderScale,
            signal: abort,
            exportMask,
            fps,
            onFrame: (index, pngData, maskData) =>
              window.desktop!.appendRecordingFrame({
                sessionId: sessionRes.sessionId,
                index,
                data: pngData,
                maskData,
              }),
            onProgress: done => {
              const overall = globalDone + done
              setTabState(prev =>
                patchTab(prev, tab.id, {
                  progressRad: (overall / totalCaptureFrames) * Math.PI * 2,
                  exportPhase: { kind: 'capturing', done: overall, total: totalCaptureFrames },
                })
              )
            },
          })

          if (abort.aborted || frameCount <= 0) {
            throw new Error(t('error.noFrames'))
          }

          globalDone += frameCount

          patchRecordingTab({
            recording: false,
            exporting: true,
            exportPhase: { kind: 'encoding', stage: t('error.encodingStarting'), percent: 0 },
          })

          const result = await window.desktop.finishRecordingSession({
            sessionId: sessionRes.sessionId,
            frameCount,
            fps,
            outputDir,
          })
          activeSessionId = null

          if (!result.ok) {
            if (result.reason !== 'canceled') {
              patchRecordingTab({ error: result.reason || t('error.saveRecording') })
            }
            return
          }

          lastSavedPath = result.path
          if (multiAxis && pitch != null && rec.exportAtlas) {
            const atlasPath =
              result.paths.find(p => /_atlas_\d+\.(png|jpe?g|webp)$/i.test(p)) ?? result.path
            const allocatedStem = stemFromAtlasPath(atlasPath) ?? defaultName
            const pitchTag = `_pitch${formatPitchForFilename(pitch)}`
            if (allocatedStem.endsWith(pitchTag)) {
              allocatedBaseStem = allocatedStem.slice(0, -pitchTag.length)
            }
            const packPreview = previewAtlasPack({
              tileW: plannedCapture.outputSize.width,
              tileH: plannedCapture.outputSize.height,
              frameCount: totalFrames,
              packMode: rec.atlasPackMode,
              maxEdge: atlasMaxEdge,
            })
            pitchLevels.push(
              buildPitchLevelFromPreview(
                pitch,
                allocatedStem,
                rec.imageFormat,
                packPreview,
                totalFrames
              )
            )
          }

          if (pitchIndex < pitchesToRun.length - 1) {
            patchRecordingTab({
              recording: true,
              exporting: false,
              exportPhase: {
                kind: 'capturing',
                done: globalDone,
                total: totalCaptureFrames,
              },
            })
          }
        }

        if (multiAxis && rec.exportAtlas && pitchLevels.length > 0) {
          const manifest = buildMultiAxisManifest({
            baseStem: allocatedBaseStem,
            pitchAngles,
            levels: pitchLevels,
            yawColumns: totalFrames,
            sourceWidth: plannedCapture.outputSize.width,
            sourceHeight: plannedCapture.outputSize.height,
            imageFormat: rec.imageFormat,
            atlasMaxEdge,
          })
          const manifestDir =
            outputDir.trim() ||
            (lastSavedPath.includes('/') || lastSavedPath.includes('\\')
              ? lastSavedPath.replace(/[/\\][^/\\]+$/, '')
              : '')
          if (manifestDir && window.desktop.writeRecordingManifest) {
            const manifestRes = await window.desktop.writeRecordingManifest({
              outputDir: manifestDir,
              fileName: `${allocatedBaseStem}_multiaxis.json`,
              json: JSON.stringify(manifest, null, 2),
            })
            if (manifestRes.ok) {
              lastSavedPath = manifestRes.path
            }
          }
        }

        if (lastSavedPath) {
          pushFileSavedToast(lastSavedPath, 'record.savedTitle', 12000)
        }
      } catch (err) {
        patchRecordingTab({ error: err instanceof Error ? err.message : t('error.recordingFailed') })
      } finally {
        if (activeSessionId) {
          void window.desktop.abortRecordingSession?.(activeSessionId)
        }
        if (multiAxis && !overrideProjection) {
          liveCaptureHandle.applyCameraPose(savedCamera)
        }
        patchRecordingTab({
          recording: false,
          exporting: false,
          recordingJob: null,
          exportPhase: { kind: 'idle' },
          progressRad: 0,
          camera: savedCamera,
        })
      }
    },
    [canvasRefs, captureHandleRefs, pushFileSavedToast, recordingPrefsRef, setTabState, t, tabStateRef]
  )

  const stopRecording = useCallback(() => {
    if (!recording || exporting) return
    if (!window.confirm(t('record.stopConfirm'))) return
    abortRef.current.aborted = true
  }, [exporting, recording, t])

  return { startRecording, stopRecording }
}
