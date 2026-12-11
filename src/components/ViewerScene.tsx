import { Canvas, useThree } from '@react-three/fiber'
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react'
import {
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  Group,
  Mesh,
  MOUSE,
  Object3D,
} from 'three'
import type { CameraSettings } from '../config/cameraDefaults'
import type { LightingSettings } from '../config/lightingDefaults'
import type { RecordingImageFormat, RecordingMode } from '../desktopTypes'
import { DEFAULT_FLATTEN_COLOR, normalizeFlattenColor } from '../lib/recordingPresets'
import { viewZoomFactor } from '../lib/cameraFocus'
import {
  applyClipLoop,
  bindClipAction,
  captureSeekTime,
  createAnimationMixer,
  seekAction,
  type AnimationCaptureApi,
} from '../lib/modelAnimation'
import {
  extractGeometries,
  extractMaterials,
  extractSceneInfo,
  extractTextures,
  withResolvedMeshIds,
} from '../lib/inspectScene'
import type { ModelSource } from '../lib/modelSource'
import {
  buildMeshBvhForRoot,
  disposeMeshBvhForRoot,
  type MeshBvhBuildHandle,
} from '../lib/meshBvh'
import {
  buildSceneHierarchy,
  syncHierarchyVisibility,
  type HierarchyNode,
} from '../lib/sceneHierarchy'
import { HierarchyPanel } from './HierarchyPanel'
import { GeometriesPanel } from './inspect/GeometriesPanel'
import { InfoPanel } from './inspect/InfoPanel'
import { MaterialsPanel } from './inspect/MaterialsPanel'
import { TexturesPanel } from './inspect/TexturesPanel'
import { DecimatePanel } from './inspect/DecimatePanel'
import { SurfaceAnnotate, type AnnotateStroke } from './SurfaceAnnotate'
import { SurfaceMeasure, type Measurement } from './SurfaceMeasure'
import { ViewportToolOptions } from './ViewportToolOptions'
import {
  isSurfaceToolId,
  isTransformMode,
  type ViewportInteractionToolId,
} from '../lib/viewportTools'
import {
  isNarrowPaneWidth,
  resolveInspectPanelSelection,
  resolveViewportToolToggle,
} from '../lib/panelCoordination'
import { TransformHistory } from '../lib/transform/transformHistory'
import type { InspectPanelId } from '../lib/inspectPanelIds'
import { ObjectTransformGizmo } from './transform/ObjectTransformGizmo'
import { useDecimateSession } from '../lib/decimate/useDecimateSession'
import { useT } from '../i18n'
import {
  computeSceneHelperExtents,
  measureObjectSize,
  type SceneHelperExtents,
} from '../lib/modelDisplayScale'
import { ViewportToolbar } from './ViewportToolbar'
import { ViewportInfoHud } from './ViewportInfoHud'
import { AnimationPlaybackBar } from './AnimationPlaybackBar'
import {
  createNavGizmoOrientationRef,
  NavGizmoCard,
  type NavGizmoApi,
} from './NavGizmo'
import { applyShadingMode, type ShadingMode } from '../lib/shadingMode'
import {
  applyTriplanarPreview,
  clearTriplanarPreview,
  createStampTexture,
  type WatermarkConfig,
} from '../lib/watermark'
import { setModelOwnLightsEnabled } from '../lib/modelOwnRig'
import {
  sceneBgCssForTheme,
  sceneBgForTheme,
  SIMPLE_SCENE_BG_CSS,
} from '../lib/previewTheme'
import { usePreviewTheme } from '../previewTheme'
import { AnimationClock, ViewportCameraControls } from './viewer/CameraControls'
import { CaptureBridge, TurntableGroup, type CaptureHandle } from './viewer/CaptureBridge'
import {
  applyEnvMapIntensity,
  LoadedModel,
  ModelLoadErrorBoundary,
  type ModelRoots,
} from './viewer/ModelLoaders'
import {
  Ground,
  MaskContactShadow,
  ProfessionalFloor,
  SceneLighting,
  SoftContactShadow,
} from './viewer/SceneLighting'

export type { CaptureHandle }

/** @deprecated Prefer sceneBgCssForTheme — kept for callers expecting the simple theme. */
export const SCENE_BG_CSS = SIMPLE_SCENE_BG_CSS

export type RecordDrive = {
  active: boolean
  radiansPerSecond: number
  onProgress: (accumulatedRad: number) => void
  onComplete: () => void
}

function CanvasBridge({
  onCanvasReady,
}: {
  onCanvasReady: (canvas: HTMLCanvasElement | null) => void
}) {
  const gl = useThree(s => s.gl)
  const onCanvasReadyRef = useRef(onCanvasReady)
  onCanvasReadyRef.current = onCanvasReady

  useEffect(() => {
    onCanvasReadyRef.current(gl.domElement)
    return () => onCanvasReadyRef.current(null)
  }, [gl])

  return null
}

type ViewerSceneProps = {
  model: ModelSource
  cameraSettings: CameraSettings
  lightingSettings: LightingSettings
  shadingMode: ShadingMode
  recording: boolean
  recordingMode: RecordingMode
  /** When false: remove background layers from exports. */
  exportBackground: boolean
  /** Used to decide JPEG opaque flatten vs PNG/WebP alpha capture. */
  imageFormat?: RecordingImageFormat
  /** JPEG + no background → companion grayscale mask PNGs. */
  exportMask?: boolean
  /** Solid fill for Video / JPEG when exportBackground is false. */
  exportFlattenColor?: string
  secondsPerRevolution: number
  msaa?: boolean
  maxTextureSize?: number
  autoNormalizeUnits?: boolean
  importAssumeZUp?: boolean
  driveRef: MutableRefObject<RecordDrive>
  onLoading: (loading: boolean) => void
  onError?: (message: string) => void
  onCanvasReady: (canvas: HTMLCanvasElement | null) => void
  onCameraSettingsChange?: (next: CameraSettings) => void
  captureRef?: MutableRefObject<CaptureHandle | null>
  showInfoHud?: boolean
  onToast?: (tip: { severity: 'info' | 'error' | 'success'; message: string; durationMs?: number }) => void
  onFileSavedToast?: (path: string, skippedTextures?: number) => void
  /** When false, mesh export from Reduce panel is disabled. */
  allowExport?: boolean
  /** When false, texture previews/downloads and asset inspect tools are limited. */
  allowInspectAssets?: boolean
  /** Optional watermark shown on viewport and baked into captures. */
  watermarkText?: string | null
  /** Live Tools → Add Watermark preview (shader only; never mutates inspectRoot). */
  watermarkPreview?: WatermarkConfig | null
  /** True when the Watermark dock is currently open on this pane. */
  watermarkOpen?: boolean
  /** Incremented by parent when another surface forces the left inspect panel closed. */
  closeInspectSignal?: number
  onLeftPanelWillOpen?: () => void
  onSurfaceToolWillOpen?: () => void
  onInspectOpenChange?: (open: boolean) => void
  onNarrowChange?: (narrow: boolean) => void
}

export function ViewerScene({
  model,
  cameraSettings,
  lightingSettings,
  shadingMode,
  recording,
  recordingMode,
  exportBackground,
  imageFormat = 'png',
  exportMask = false,
  exportFlattenColor = DEFAULT_FLATTEN_COLOR,
  secondsPerRevolution,
  msaa = true,
  maxTextureSize = 0,
  autoNormalizeUnits = true,
  importAssumeZUp = false,
  driveRef,
  onLoading,
  onError,
  onCanvasReady,
  onCameraSettingsChange,
  captureRef,
  showInfoHud = false,
  onToast,
  onFileSavedToast,
  allowExport = true,
  allowInspectAssets = true,
  watermarkText = null,
  watermarkPreview = null,
  watermarkOpen = false,
  closeInspectSignal = 0,
  onLeftPanelWillOpen,
  onSurfaceToolWillOpen,
  onInspectOpenChange,
  onNarrowChange,
}: ViewerSceneProps) {
  const t = useT()
  const { previewTheme } = usePreviewTheme()
  const sceneBg = sceneBgForTheme(previewTheme)
  const sceneBgCss = sceneBgCssForTheme(previewTheme)
  const noExportBackground = recording && !exportBackground
  const jpegNoBg = noExportBackground && recordingMode === 'images' && imageFormat === 'jpeg'
  const captureFlatten = noExportBackground && (recordingMode === 'video' || jpegNoBg)
  const captureNeedsAlpha =
    noExportBackground && recordingMode === 'images' && imageFormat !== 'jpeg'
  const flattenCss = normalizeFlattenColor(exportFlattenColor)
  const navGizmoApiRef = useRef<NavGizmoApi | null>(null)
  const navGizmoOrientationRef = useMemo(() => createNavGizmoOrientationRef(), [])
  const [hierarchyRoot, setHierarchyRoot] = useState<HierarchyNode | null>(null)
  const [hierarchyPaths, setHierarchyPaths] = useState<Map<string, string[]> | null>(null)
  const meshBvhBuildRef = useRef<MeshBvhBuildHandle | null>(null)
  const [modelRoot, setModelRoot] = useState<Object3D | null>(null)
  const [inspectRoot, setInspectRoot] = useState<Object3D | null>(null)
  const [innerRoot, setInnerRoot] = useState<Object3D | null>(null)
  const [animations, setAnimations] = useState<AnimationClip[]>([])
  const [clipIndex, setClipIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(true)
  const [animTime, setAnimTime] = useState(0)
  const animTimeListenersRef = useRef<Set<(time: number) => void>>(new Set())
  const subscribeAnimTime = useCallback((listener: (time: number) => void) => {
    animTimeListenersRef.current.add(listener)
    return () => {
      animTimeListenersRef.current.delete(listener)
    }
  }, [])
  const emitAnimTime = useCallback((time: number) => {
    for (const listener of animTimeListenersRef.current) {
      listener(time)
    }
  }, [])
  const mixerRef = useRef<AnimationMixer | null>(null)
  const actionRef = useRef<AnimationAction | null>(null)
  const playingRef = useRef(false)
  const loopRef = useRef(true)
  const clipIndexRef = useRef(0)
  const liveEnabledRef = useRef(true)
  const animationsRef = useRef<AnimationClip[]>([])
  const animationApiRef = useRef<AnimationCaptureApi | null>(null)
  const modelRootRef = useRef<Object3D | null>(null)
  const turntableGroupRef = useRef<Group | null>(null)
  const maskShadowMeshRef = useRef<Mesh | null>(null)
  const exportHelpersRef = useRef<Group | null>(null)
  const syncSourceRef = useRef<'panel' | 'viewport'>('panel')
  const cameraSettingsRef = useRef(cameraSettings)
  cameraSettingsRef.current = cameraSettings
  const onCameraSettingsChangeRef = useRef(onCameraSettingsChange)
  onCameraSettingsChangeRef.current = onCameraSettingsChange
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeInspectPanel, setActiveInspectPanel] = useState<InspectPanelId | null>(null)
  const [activeViewportTool, setActiveViewportTool] = useState<ViewportInteractionToolId | null>(
    null
  )
  const activeInspectPanelRef = useRef(activeInspectPanel)
  activeInspectPanelRef.current = activeInspectPanel
  const activeViewportToolRef = useRef(activeViewportTool)
  activeViewportToolRef.current = activeViewportTool
  const onLeftPanelWillOpenRef = useRef(onLeftPanelWillOpen)
  onLeftPanelWillOpenRef.current = onLeftPanelWillOpen
  const onSurfaceToolWillOpenRef = useRef(onSurfaceToolWillOpen)
  onSurfaceToolWillOpenRef.current = onSurfaceToolWillOpen
  const onInspectOpenChangeRef = useRef(onInspectOpenChange)
  onInspectOpenChangeRef.current = onInspectOpenChange
  const onNarrowChangeRef = useRef(onNarrowChange)
  onNarrowChangeRef.current = onNarrowChange
  const lastNarrowRef = useRef<boolean | null>(null)
  const [gizmoDragging, setGizmoDragging] = useState(false)
  const transformHistoryRef = useRef(new TransformHistory())
  const sceneRootRef = useRef<HTMLDivElement>(null)
  const [viewportAspect, setViewportAspect] = useState(1)
  const [annotateColor, setAnnotateColor] = useState('#EA334C')
  const [strokes, setStrokes] = useState<AnnotateStroke[]>([])
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const objectsRef = useRef<Map<string, Object3D>>(new Map())
  const onLoadingRef = useRef(onLoading)
  const onErrorRef = useRef(onError)
  onLoadingRef.current = onLoading
  onErrorRef.current = onError
  const modelKey = model.path ?? model.mainUrl
  const isProfessional = previewTheme === 'professional'

  const helperExtents: SceneHelperExtents = useMemo(() => {
    if (!modelRoot) return computeSceneHelperExtents(null)
    return computeSceneHelperExtents(measureObjectSize(modelRoot))
  }, [modelRoot])

  useEffect(() => {
    driveRef.current.radiansPerSecond = (Math.PI * 2) / Math.max(secondsPerRevolution, 1)
    // Offline capture drives rotation; keep live turntable inactive.
    driveRef.current.active = false
  }, [driveRef, secondsPerRevolution])

  // Reset only when the model identity changes — not when parent re-creates callback props.
  useEffect(() => {
    onLoadingRef.current(true)
    setSelectedId(null)
    setHierarchyRoot(null)
    setModelRoot(null)
    setInspectRoot(null)
    setInnerRoot(null)
    setAnimations([])
    setClipIndex(0)
    setPlaying(false)
    setAnimTime(0)
    playingRef.current = false
    clipIndexRef.current = 0
    setStrokes([])
    setMeasurements([])
    objectsRef.current = new Map()
    transformHistoryRef.current.clear()
  }, [modelKey])

  const handleModelReady = useCallback(() => {
    onLoadingRef.current(false)
  }, [])
  const handleLoadError = useCallback((message: string) => {
    onLoadingRef.current(false)
    onErrorRef.current?.(message)
  }, [])

  const handleRootChange = useCallback((roots: ModelRoots | null) => {
    meshBvhBuildRef.current?.abort()
    meshBvhBuildRef.current = null
    disposeMeshBvhForRoot(modelRootRef.current)

    const displayRoot = roots?.displayRoot ?? null
    modelRootRef.current = displayRoot
    setModelRoot(displayRoot)
    setInspectRoot(roots?.inspectRoot ?? null)
    setInnerRoot(roots?.innerRoot ?? null)
    setAnimations(roots?.animations ?? [])
    if (!displayRoot) {
      objectsRef.current = new Map()
      setHierarchyRoot(null)
      setHierarchyPaths(null)
      setSelectedId(null)
      return
    }
    const hierarchySource = roots?.innerRoot ?? displayRoot
    const built = buildSceneHierarchy(hierarchySource)
    objectsRef.current = built.objects
    setHierarchyRoot(built.root)
    setHierarchyPaths(built.paths)
    meshBvhBuildRef.current = buildMeshBvhForRoot(hierarchySource)
  }, [])

  useEffect(() => {
    return () => {
      meshBvhBuildRef.current?.abort()
      meshBvhBuildRef.current = null
      disposeMeshBvhForRoot(modelRootRef.current)
    }
  }, [])

  animationsRef.current = animations
  playingRef.current = playing
  loopRef.current = loop
  clipIndexRef.current = clipIndex

  useEffect(() => {
    if (!innerRoot) {
      mixerRef.current = null
      actionRef.current = null
      return
    }
    const mixer = createAnimationMixer(innerRoot)
    mixerRef.current = mixer
    const onFinished = () => {
      if (loopRef.current) return
      playingRef.current = false
      setPlaying(false)
      const action = actionRef.current
      if (action) setAnimTime(action.time)
    }
    mixer.addEventListener('finished', onFinished)
    return () => {
      mixer.removeEventListener('finished', onFinished)
      mixer.stopAllAction()
      mixer.uncacheRoot(innerRoot)
      if (mixerRef.current === mixer) mixerRef.current = null
    }
  }, [innerRoot])

  useEffect(() => {
    const mixer = mixerRef.current
    const clips = animations
    setPlaying(false)
    playingRef.current = false
    setClipIndex(0)
    clipIndexRef.current = 0
    setAnimTime(0)
    if (!mixer || clips.length === 0) {
      actionRef.current = null
      return
    }
    actionRef.current = bindClipAction(mixer, clips[0]!, loopRef.current)
  }, [innerRoot, animations])

  const handleClipChange = useCallback((index: number) => {
    const mixer = mixerRef.current
    const clips = animationsRef.current
    const clip = clips[index]
    if (!mixer || !clip) return
    actionRef.current = bindClipAction(mixer, clip, loopRef.current)
    clipIndexRef.current = index
    setClipIndex(index)
    playingRef.current = false
    setPlaying(false)
    setAnimTime(0)
  }, [])

  const handleTogglePlay = useCallback(() => {
    const mixer = mixerRef.current
    const action = actionRef.current
    const clip = animationsRef.current[clipIndexRef.current]
    if (!mixer || !action || !clip) return
    if (playingRef.current) {
      action.paused = true
      mixer.update(0)
      playingRef.current = false
      setPlaying(false)
      setAnimTime(action.time)
      return
    }
    if (!loopRef.current && action.time >= Math.max(clip.duration, 0) - 1e-4) {
      action.time = 0
    }
    action.paused = false
    action.enabled = true
    action.play()
    playingRef.current = true
    setPlaying(true)
  }, [])

  const handleSeek = useCallback((time: number) => {
    const mixer = mixerRef.current
    const action = actionRef.current
    if (!mixer || !action) return
    const wasPlaying = playingRef.current
    seekAction(mixer, action, time)
    setAnimTime(time)
    if (wasPlaying) {
      action.paused = false
      action.play()
    }
  }, [])

  const handleToggleLoop = useCallback(() => {
    const next = !loopRef.current
    loopRef.current = next
    setLoop(next)
    const action = actionRef.current
    if (action) applyClipLoop(action, next)
  }, [])

  const handleAnimTime = useCallback(
    (time: number) => {
      emitAnimTime(time)
    },
    [emitAnimTime]
  )

  useEffect(() => {
    animationApiRef.current = {
      snapshot: () => {
        const clips = animationsRef.current
        if (clips.length === 0) return null
        const clip = clips[clipIndexRef.current] ?? clips[0]!
        return {
          playing: playingRef.current,
          clipIndex: clipIndexRef.current,
          time: actionRef.current?.time ?? 0,
          duration: clip.duration,
          loop: loopRef.current,
        }
      },
      seekCapture: (snapshot, frameIndex, fps) => {
        const mixer = mixerRef.current
        const clips = animationsRef.current
        const clip = clips[snapshot.clipIndex]
        if (!mixer || !clip) return
        let action = actionRef.current
        if (!action || clipIndexRef.current !== snapshot.clipIndex) {
          action = bindClipAction(mixer, clip, snapshot.loop)
          actionRef.current = action
          clipIndexRef.current = snapshot.clipIndex
        }
        applyClipLoop(action, snapshot.loop)
        const t = captureSeekTime(snapshot, frameIndex, fps)
        seekAction(mixer, action, t)
      },
      restore: snapshot => {
        const mixer = mixerRef.current
        const clips = animationsRef.current
        const clip = clips[snapshot.clipIndex]
        if (!mixer || !clip) return
        const action = bindClipAction(mixer, clip, snapshot.loop)
        actionRef.current = action
        clipIndexRef.current = snapshot.clipIndex
        loopRef.current = snapshot.loop
        setLoop(snapshot.loop)
        setClipIndex(snapshot.clipIndex)
        seekAction(mixer, action, snapshot.time)
        if (snapshot.playing) {
          action.paused = false
          action.play()
        }
        playingRef.current = snapshot.playing
        setPlaying(snapshot.playing)
        setAnimTime(snapshot.time)
      },
      setLiveEnabled: enabled => {
        liveEnabledRef.current = enabled
      },
    }
    return () => {
      animationApiRef.current = null
    }
  }, [])

  // Live Tools → Add Watermark preview on the display clone only (never inspectRoot).
  // Stamp CanvasTexture is rebuilt only when visual stamp inputs change; slider updates
  // (intensity / tileScale / rotationY) push shader uniforms in-place without recompiling.
  const watermarkStampRef = useRef<ReturnType<typeof createStampTexture> | null>(null)
  const wmStampMode = watermarkPreview?.mode ?? null
  const wmStampText = watermarkPreview?.text ?? ''
  const wmStampColor = watermarkPreview?.color ?? ''
  const wmStampFontFamily = watermarkPreview?.fontFamily ?? ''
  const wmStampFontCustom = watermarkPreview?.fontIsCustom ?? false
  const wmStampImage = watermarkPreview?.image ?? null

  useEffect(() => {
    if (!wmStampMode) {
      watermarkStampRef.current?.dispose()
      watermarkStampRef.current = null
      return
    }
    let stamp: ReturnType<typeof createStampTexture> | null = null
    try {
      stamp = createStampTexture({
        mode: wmStampMode,
        text: wmStampText,
        color: wmStampColor,
        fontFamily: wmStampFontFamily,
        fontIsCustom: wmStampFontCustom,
        intensity: 1,
        tileScale: 1,
        rotationY: 0,
        image: wmStampImage,
      })
      watermarkStampRef.current = stamp
    } catch {
      watermarkStampRef.current = null
      stamp?.dispose()
      stamp = null
    }
    return () => {
      if (watermarkStampRef.current === stamp) {
        watermarkStampRef.current = null
      }
      stamp?.dispose()
    }
  }, [wmStampMode, wmStampText, wmStampColor, wmStampFontFamily, wmStampFontCustom, wmStampImage])

  useEffect(() => {
    if (!innerRoot) return
    const stamp = watermarkStampRef.current
    if (!watermarkPreview || !stamp) {
      clearTriplanarPreview(innerRoot)
      return
    }
    applyTriplanarPreview(innerRoot, stamp, watermarkPreview)
  }, [
    innerRoot,
    watermarkPreview,
    shadingMode,
    wmStampMode,
    wmStampText,
    wmStampColor,
    wmStampFontFamily,
    wmStampFontCustom,
    wmStampImage,
  ])

  useEffect(() => {
    const root = innerRoot
    return () => {
      if (root) clearTriplanarPreview(root)
    }
  }, [innerRoot])

  const selectedObject = selectedId ? (objectsRef.current.get(selectedId) ?? null) : null
  /** While move/rotate/scale are active, overlays follow the whole model (innerRoot). */
  const overlayObject =
    isTransformMode(activeViewportTool) && innerRoot ? innerRoot : selectedObject

  const textures = useMemo(() => {
    if (!inspectRoot || activeInspectPanel !== 'textures') return []
    return extractTextures(inspectRoot, { includePreviews: allowInspectAssets })
  }, [inspectRoot, activeInspectPanel, allowInspectAssets])
  const materials = useMemo(() => {
    if (!inspectRoot || !hierarchyRoot) return []
    const extracted = extractMaterials(inspectRoot)
    return withResolvedMeshIds(extracted, objectsRef.current)
  }, [inspectRoot, hierarchyRoot])
  const geometries = useMemo(() => (modelRoot ? extractGeometries(modelRoot) : []), [modelRoot])
  const sceneInfo = useMemo(
    () =>
      modelRoot
        ? extractSceneInfo(modelRoot, model.label, inspectRoot, animations.length)
        : null,
    [modelRoot, inspectRoot, model.label, animations.length]
  )

  const handleToggleVisible = useCallback((id: string) => {
    const object = objectsRef.current.get(id)
    if (!object) return
    object.visible = !object.visible
    setHierarchyRoot(prev => (prev ? syncHierarchyVisibility(prev, objectsRef.current) : prev))
  }, [])

  const handleHierarchySelect = useCallback((id: string | null) => {
    setSelectedId(id)
  }, [])

  const openInspectPanel = useCallback((next: InspectPanelId | null) => {
    const res = resolveInspectPanelSelection(activeViewportToolRef.current, next)
    setActiveViewportTool(res.nextTool)
    setActiveInspectPanel(res.nextInspect)
    if (res.openedInspect) onLeftPanelWillOpenRef.current?.()
  }, [])

  /** Viewport pick selects the hierarchy node under the cursor (same as Hierarchy panel). */
  const handlePick = useCallback(
    (object: Object3D | null) => {
      if (!object) {
        setSelectedId(null)
        return
      }
      const id = object.userData.__hierId as string | undefined
      if (!id) return
      openInspectPanel('hierarchy')
      setSelectedId(id)
    },
    [openInspectPanel]
  )

  useEffect(() => {
    if (innerRoot) {
      clearTriplanarPreview(innerRoot)
    }
    applyShadingMode(modelRoot, shadingMode)
    const stamp = watermarkStampRef.current
    if (innerRoot && watermarkPreview && stamp) {
      applyTriplanarPreview(innerRoot, stamp, watermarkPreview)
    }
    if (lightingSettings.mode === 'studio') {
      applyEnvMapIntensity(modelRoot, lightingSettings.envIntensity)
    }
    const isRendered = lightingSettings.mode === 'rendered'
    setModelOwnLightsEnabled(modelRoot, isRendered)
    // Watermark re-application on shadingMode/modelRoot switches uses current stamp/preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelRoot, innerRoot, shadingMode, lightingSettings.envIntensity, lightingSettings.mode])

  useLayoutEffect(() => {
    const el = sceneRootRef.current
    if (!el) return
    const update = () => {
      const h = el.clientHeight
      if (h > 0) setViewportAspect(el.clientWidth / h)
      const narrow = isNarrowPaneWidth(el.clientWidth)
      if (lastNarrowRef.current !== narrow) {
        lastNarrowRef.current = narrow
        onNarrowChangeRef.current?.(narrow)
      }
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    onInspectOpenChangeRef.current?.(activeInspectPanel !== null)
  }, [activeInspectPanel])

  useEffect(() => {
    if (!watermarkOpen) return
    setActiveInspectPanel(null)
    setActiveViewportTool(prev => (isSurfaceToolId(prev) ? null : prev))
  }, [watermarkOpen])

  useEffect(() => {
    if (closeInspectSignal > 0) {
      setActiveInspectPanel(null)
    }
  }, [closeInspectSignal])

  const viewZoom = useMemo(
    () => viewZoomFactor(cameraSettings, modelRoot, viewportAspect),
    [cameraSettings, modelRoot, viewportAspect]
  )

  const handleInspectToggle = useCallback(
    (id: InspectPanelId) => {
      openInspectPanel(activeInspectPanelRef.current === id ? null : id)
    },
    [openInspectPanel]
  )

  const handleInteractionToggle = useCallback((id: ViewportInteractionToolId) => {
    const res = resolveViewportToolToggle(
      activeViewportToolRef.current,
      activeInspectPanelRef.current,
      id
    )
    setActiveViewportTool(res.nextTool)
    setActiveInspectPanel(res.nextInspect)
    if (res.openedSurfaceTool) onSurfaceToolWillOpenRef.current?.()
  }, [])

  /** Opening move/rotate/scale forces selection onto the whole-model root (gizmo target). */
  useEffect(() => {
    if (!isTransformMode(activeViewportTool) || !innerRoot) return
    const id = innerRoot.userData.__hierId as string | undefined
    if (!id) return
    setSelectedId(id)
  }, [activeViewportTool, innerRoot])

  const closeInspectPanel = useCallback(() => setActiveInspectPanel(null), [])

  const decimateActive = activeInspectPanel === 'decimate' && !recording
  const decimate = useDecimateSession(innerRoot, decimateActive)
  const [decimateExporting, setDecimateExporting] = useState(false)

  const handleDecimateExport = useCallback(async () => {
    setDecimateExporting(true)
    try {
      const exported = await decimate.exportGlb()
      const desktop = window.desktop
      if (!desktop?.saveModelFile) {
        onToast?.({ severity: 'error', message: t('error.desktopUnavailable'), durationMs: 4000 })
        return
      }
      const result = await desktop.saveModelFile({
        defaultName: `${model.label}-reduced`,
        data: exported.data,
        sourcePath: model.path ?? undefined,
        protectedSessionId: model.protectedSessionId,
      })
      if (!result.ok) {
        onToast?.({
          severity: result.reason === 'canceled' ? 'info' : 'error',
          message:
            result.reason === 'canceled'
              ? t('decimate.saveCanceled')
              : t('decimate.saveFailed', { reason: result.reason }),
          durationMs: 4000,
        })
        return
      }
      onFileSavedToast?.(result.path, exported.skippedTextures)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      onToast?.({
        severity: 'error',
        message: t('decimate.saveFailed', { reason }),
        durationMs: 4000,
      })
    } finally {
      setDecimateExporting(false)
    }
  }, [decimate, model.label, model.path, model.protectedSessionId, onFileSavedToast, onToast, t])

  const interactive = !recording
  // LMB orbit (short click still picks via ClickPicker); MMB dolly; RMB pan; wheel zoom.
  const mouseButtons = useMemo(
    () => ({
      LEFT: MOUSE.ROTATE,
      MIDDLE: MOUSE.DOLLY,
      RIGHT: MOUSE.PAN,
    }),
    []
  )

  const transformGizmoActive =
    interactive && isTransformMode(activeViewportTool) && !isSurfaceToolId(activeViewportTool)
  // LMB reserved for gizmo while translate/rotate/scale is active (orbit via MMB/RMB still limited: MMB=dolly).
  const orbitRotate =
    interactive &&
    !isSurfaceToolId(activeViewportTool) &&
    !isTransformMode(activeViewportTool) &&
    !gizmoDragging
  const pickEnabled = interactive && !isSurfaceToolId(activeViewportTool) && !gizmoDragging

  useEffect(() => {
    if (!interactive) return
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        const resolve = (hierId: string) => objectsRef.current.get(hierId) ?? null
        if (event.shiftKey) transformHistoryRef.current.redo(resolve)
        else transformHistoryRef.current.undo(resolve)
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'g') {
        event.preventDefault()
        setActiveViewportTool('translate')
      } else if (key === 'r') {
        event.preventDefault()
        setActiveViewportTool('rotate')
      } else if (key === 's') {
        event.preventDefault()
        setActiveViewportTool('scale')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [interactive])

  return (
    <div className="scene-root" ref={sceneRootRef}>
      {watermarkText && !recording ? (
        <div className="viewport-watermark" aria-hidden>
          {watermarkText}
        </div>
      ) : null}
      {!recording ? (
        <ViewportToolbar
          activeInspect={activeInspectPanel}
          activeInteraction={activeViewportTool}
          onToggleInspect={handleInspectToggle}
          onToggleInteraction={handleInteractionToggle}
          disabled={!modelRoot}
          allowInspectAssets={allowInspectAssets}
        />
      ) : null}
      {!recording && (showInfoHud || isSurfaceToolId(activeViewportTool)) ? (
        <div
          className={`viewport-top-left-stack${isSurfaceToolId(activeViewportTool) ? ' has-options' : ''}`}
        >
          <ViewportToolOptions
            active={activeViewportTool}
            annotateColor={annotateColor}
            onAnnotateColorChange={setAnnotateColor}
            canClearAnnotate={strokes.length > 0}
            canClearMeasure={measurements.length > 0}
            onClearAnnotate={() => setStrokes([])}
            onClearMeasure={() => setMeasurements([])}
          />
          {showInfoHud ? (
            <ViewportInfoHud
              projection={cameraSettings.projection}
              viewZoom={viewZoom}
              unitScale={modelRoot ? modelRoot.scale.x : null}
            />
          ) : null}
        </div>
      ) : null}
      {!recording && animations.length > 0 ? (
        <AnimationPlaybackBar
          clips={animations}
          clipIndex={clipIndex}
          playing={playing}
          loop={loop}
          time={animTime}
          subscribeTime={subscribeAnimTime}
          onClipChange={handleClipChange}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onToggleLoop={handleToggleLoop}
        />
      ) : null}
      {isProfessional && !recording ? (
        <NavGizmoCard apiRef={navGizmoApiRef} orientationRef={navGizmoOrientationRef} />
      ) : null}
      <div className="inspect-dock">
        <HierarchyPanel
          open={activeInspectPanel === 'hierarchy'}
          modelKey={modelKey}
          root={hierarchyRoot}
          paths={hierarchyPaths}
          selectedId={selectedId}
          allowCopy={!model.protectedSessionId}
          onOpenChange={open => openInspectPanel(open ? 'hierarchy' : null)}
          onSelect={handleHierarchySelect}
          onToggleVisible={handleToggleVisible}
        />
        <TexturesPanel
          open={activeInspectPanel === 'textures'}
          items={textures}
          allowInspectAssets={allowInspectAssets}
          onClose={closeInspectPanel}
        />
        <MaterialsPanel
          open={activeInspectPanel === 'materials'}
          items={materials}
          onClose={closeInspectPanel}
          onSelectMesh={id => handleHierarchySelect(id)}
        />
        <GeometriesPanel
          open={activeInspectPanel === 'geometries'}
          items={geometries}
          onClose={closeInspectPanel}
          onSelectMesh={id => handleHierarchySelect(id)}
        />
        <InfoPanel open={activeInspectPanel === 'info'} stats={sceneInfo} onClose={closeInspectPanel} />
        <DecimatePanel
          open={decimateActive}
          stats={decimate.stats}
          percent={decimate.percent}
          lockBorder={decimate.lockBorder}
          exporting={decimateExporting}
          exportDisabled={!allowExport}
          onPercentChange={decimate.setPercent}
          onLockBorderChange={decimate.setLockBorder}
          onExport={() => {
            void handleDecimateExport()
          }}
          onClose={closeInspectPanel}
        />
      </div>
      <Canvas
        key={`aa-${msaa ? 'on' : 'off'}`}
        className="scene-canvas"
        style={{ display: 'block', width: '100%', height: '100%', background: sceneBgCss }}
        gl={{
          antialias: msaa,
          // Always RGBA so PNG/WebP "no background" can capture true transparency
          // without remounting when export starts. Unpremultiplied keeps clear(a=0)
          // from collapsing into opaque black.
          alpha: true,
          premultipliedAlpha: false,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance',
        }}
        frameloop="always"
        dpr={Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 1.75)}
        onCreated={({ gl }) => {
          gl.setClearColor(sceneBg, 1)
        }}
      >
        <CanvasBridge onCanvasReady={onCanvasReady} />
        {captureRef && (
          <CaptureBridge
            turntableGroupRef={turntableGroupRef}
            captureRef={captureRef}
            captureNeedsAlpha={captureNeedsAlpha}
            captureFlatten={captureFlatten}
            exportFlattenColor={flattenCss}
            maskShadowMeshRef={maskShadowMeshRef}
            exportHelpersRef={exportHelpersRef}
            exportMask={exportMask}
            recording={recording}
            animationApiRef={animationApiRef}
            watermarkText={watermarkText}
          />
        )}
        <AnimationClock
          mixerRef={mixerRef}
          actionRef={actionRef}
          playingRef={playingRef}
          liveEnabledRef={liveEnabledRef}
          onTime={handleAnimTime}
        />
        <SceneLighting
          settings={lightingSettings}
          modelRoot={modelRoot}
          previewTheme={previewTheme}
          fogNear={helperExtents.fogNear}
          fogFar={helperExtents.fogFar}
          noExportBackground={noExportBackground}
          captureFlatten={captureFlatten}
          exportFlattenColor={flattenCss}
        />
        <group ref={exportHelpersRef} visible={!noExportBackground}>
          {isProfessional ? (
            recording ? null : (
              <ProfessionalFloor fadeDistance={Math.max(50, helperExtents.fogFar)} />
            )
          ) : (
            <>
              <Ground size={helperExtents.groundSize} />
              <SoftContactShadow size={helperExtents.shadowSize} />
            </>
          )}
        </group>
        {exportMask ? (
          <MaskContactShadow size={helperExtents.shadowSize} meshRef={maskShadowMeshRef} />
        ) : null}
        <ViewportCameraControls
          syncSourceRef={syncSourceRef}
          cameraSettingsRef={cameraSettingsRef}
          onCameraSettingsChangeRef={onCameraSettingsChangeRef}
          recording={recording}
          navGizmoApiRef={navGizmoApiRef}
          navGizmoOrientationRef={navGizmoOrientationRef}
          isProfessional={isProfessional}
          interactive={interactive}
          orbitRotate={orbitRotate}
          pickEnabled={pickEnabled}
          mouseButtons={mouseButtons}
          cameraSettings={cameraSettings}
          modelRoot={modelRoot}
          selectedObject={overlayObject}
          onPick={handlePick}
          showSelectionAxes={!transformGizmoActive}
        />
        {isTransformMode(activeViewportTool) && interactive ? (
          <ObjectTransformGizmo
            object={innerRoot}
            mode={activeViewportTool}
            space="global"
            enabled={!recording}
            history={transformHistoryRef.current}
            onDraggingChange={setGizmoDragging}
          />
        ) : null}
        <SurfaceAnnotate
          enabled={interactive && activeViewportTool === 'annotate'}
          visible={!recording}
          modelRoot={modelRoot}
          color={annotateColor}
          strokes={strokes}
          onStrokesChange={setStrokes}
        />
        <SurfaceMeasure
          enabled={interactive && activeViewportTool === 'measure'}
          visible={!recording}
          modelRoot={modelRoot}
          measurements={measurements}
          onMeasurementsChange={setMeasurements}
        />
        <Suspense fallback={null}>
          <ModelLoadErrorBoundary resetKey={modelKey} onError={handleLoadError}>
            <TurntableGroup
              recording={recording}
              modelRoot={modelRoot}
              groupRefOut={turntableGroupRef}
            >
              <LoadedModel
                key={`${modelKey}:tex-${maxTextureSize}:norm-${autoNormalizeUnits ? 'on' : 'off'}:zup-${importAssumeZUp ? 'on' : 'off'}`}
                model={model}
                maxTextureSize={maxTextureSize}
                autoNormalizeUnits={autoNormalizeUnits}
                importAssumeZUp={importAssumeZUp}
                onReady={handleModelReady}
                onRootChange={handleRootChange}
              />
            </TurntableGroup>
          </ModelLoadErrorBoundary>
        </Suspense>
      </Canvas>
    </div>
  )
}
