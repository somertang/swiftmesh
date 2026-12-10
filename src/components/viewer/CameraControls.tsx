import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type MutableRefObject,
} from 'react'
import {
  AnimationAction,
  AnimationMixer,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Vector3,
  type Camera,
} from 'three'
import { DEFAULT_CAMERA, type CameraSettings } from '../../config/cameraDefaults'
import {
  applyCameraSettings,
  cameraSettingsEqual,
  isViewCamera,
  readCameraSettings,
  syncOrthoFrustum,
  type ViewCamera,
} from '../../lib/cameraFocus'
import { createNavGizmoOrientationRef, NavGizmoBridge, type NavGizmoApi } from '../NavGizmo'
import { ClickPicker, InitialModelFitter, SelectionOverlay } from './SelectionOverlay'

type OrbitControlsLike = {
  target: Vector3
  update: () => void
  object?: Camera
}

function useViewportCameraPublisher(
  syncSourceRef: MutableRefObject<'panel' | 'viewport'>,
  cameraSettingsRef: MutableRefObject<CameraSettings>,
  onCameraSettingsChangeRef: MutableRefObject<((next: CameraSettings) => void) | undefined>
) {
  const camera = useThree(s => s.camera)
  const controls = useThree(s => s.controls) as OrbitControlsLike | null

  return useCallback(() => {
    if (!isViewCamera(camera)) return
    const next = readCameraSettings(camera, controls, cameraSettingsRef.current)
    if (cameraSettingsEqual(next, cameraSettingsRef.current)) return
    syncSourceRef.current = 'viewport'
    onCameraSettingsChangeRef.current?.(next)
  }, [camera, controls, syncSourceRef, cameraSettingsRef, onCameraSettingsChangeRef])
}

function syncActiveFrustum(
  camera: ViewCamera,
  controls: OrbitControlsLike | null,
  fov: number,
  aspect: number
) {
  if (camera instanceof OrthographicCamera) {
    const distance = controls ? Math.max(camera.position.distanceTo(controls.target), 0.001) : 1
    syncOrthoFrustum(camera, fov, distance, aspect)
  }
  camera.updateProjectionMatrix()
}

function CameraRig({
  cameraSettings,
  recording,
  syncSourceRef,
}: {
  cameraSettings: CameraSettings
  recording: boolean
  syncSourceRef: MutableRefObject<'panel' | 'viewport'>
}) {
  const set = useThree(s => s.set)
  const get = useThree(s => s.get)
  const size = useThree(s => s.size)
  const persp = useMemo(() => new PerspectiveCamera(DEFAULT_CAMERA.fov, 1, 0.1, 100), [])
  const ortho = useMemo(() => new OrthographicCamera(-1, 1, 1, -1, 0.1, 100), [])
  const appliedRef = useRef<CameraSettings | null>(null)

  useLayoutEffect(() => {
    const aspect = size.width / Math.max(size.height, 1)
    persp.aspect = aspect

    const nextCam = cameraSettings.projection === 'orthographic' ? ortho : persp
    const state = get()
    if (state.camera !== nextCam) {
      nextCam.position.copy(state.camera.position)
      nextCam.quaternion.copy(state.camera.quaternion)
      nextCam.up.copy(state.camera.up)
      nextCam.near = state.camera.near
      nextCam.far = state.camera.far
      set({ camera: nextCam })
      const swapped = state.controls as OrbitControlsLike | null
      if (swapped && 'object' in swapped) swapped.object = nextCam
    }

    const camera = nextCam
    const controls = get().controls as OrbitControlsLike | null

    if (recording) {
      syncActiveFrustum(camera, controls, cameraSettings.fov, aspect)
      return
    }

    if (syncSourceRef.current === 'viewport') {
      syncSourceRef.current = 'panel'
      appliedRef.current = cameraSettings
      syncActiveFrustum(camera, controls, cameraSettings.fov, aspect)
      return
    }

    if (!appliedRef.current || !cameraSettingsEqual(appliedRef.current, cameraSettings)) {
      const live = readCameraSettings(camera, controls, cameraSettings)
      if (!cameraSettingsEqual(live, cameraSettings)) {
        applyCameraSettings(camera, controls, cameraSettings, aspect)
      }
      appliedRef.current = cameraSettings
    }

    syncActiveFrustum(camera, controls, cameraSettings.fov, aspect)
  }, [cameraSettings, recording, syncSourceRef, size.width, size.height, get, set, persp, ortho])

  return (
    <>
      <primitive object={persp} />
      <primitive object={ortho} />
    </>
  )
}

/** Wires Orbit / fit / pick / gizmo camera writeback inside the Canvas. */
export function ViewportCameraControls({
  syncSourceRef,
  cameraSettingsRef,
  onCameraSettingsChangeRef,
  recording,
  cameraSettings,
  interactive,
  orbitRotate,
  pickEnabled,
  mouseButtons,
  isProfessional,
  navGizmoApiRef,
  navGizmoOrientationRef,
  modelRoot,
  selectedObject,
  onPick,
  showSelectionAxes,
}: {
  syncSourceRef: MutableRefObject<'panel' | 'viewport'>
  cameraSettingsRef: MutableRefObject<CameraSettings>
  onCameraSettingsChangeRef: MutableRefObject<((next: CameraSettings) => void) | undefined>
  recording: boolean
  cameraSettings: CameraSettings
  interactive: boolean
  orbitRotate: boolean
  pickEnabled: boolean
  mouseButtons: { LEFT: number; MIDDLE: number; RIGHT: number }
  isProfessional: boolean
  navGizmoApiRef: MutableRefObject<NavGizmoApi | null>
  navGizmoOrientationRef: ReturnType<typeof createNavGizmoOrientationRef>
  modelRoot: Object3D | null
  selectedObject: Object3D | null
  onPick: (object: Object3D | null) => void
  showSelectionAxes: boolean
}) {
  const publishCamera = useViewportCameraPublisher(
    syncSourceRef,
    cameraSettingsRef,
    onCameraSettingsChangeRef
  )

  return (
    <>
      <CameraRig
        cameraSettings={cameraSettings}
        recording={recording}
        syncSourceRef={syncSourceRef}
      />
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan={interactive}
        enableRotate={interactive && orbitRotate}
        enableZoom={interactive}
        screenSpacePanning
        mouseButtons={mouseButtons}
        onEnd={publishCamera}
      />
      {isProfessional && !recording ? (
        <NavGizmoBridge
          apiRef={navGizmoApiRef}
          orientationRef={navGizmoOrientationRef}
          onCameraSettled={publishCamera}
        />
      ) : null}
      <InitialModelFitter modelRoot={modelRoot} onCameraSettled={publishCamera} />
      <ClickPicker enabled={interactive && pickEnabled} modelRoot={modelRoot} onPick={onPick} />
      <SelectionOverlay object={selectedObject} showAxes={showSelectionAxes} />
    </>
  )
}

export function AnimationClock({
  mixerRef,
  actionRef,
  playingRef,
  liveEnabledRef,
  onTime,
}: {
  mixerRef: MutableRefObject<AnimationMixer | null>
  actionRef: MutableRefObject<AnimationAction | null>
  playingRef: MutableRefObject<boolean>
  liveEnabledRef: MutableRefObject<boolean>
  onTime: (time: number) => void
}) {
  const accRef = useRef(0)
  useFrame((_, delta) => {
    if (!liveEnabledRef.current) return
    const mixer = mixerRef.current
    const action = actionRef.current
    if (!mixer || !action || !playingRef.current) return
    mixer.update(delta)
    accRef.current += delta
    if (accRef.current >= 1 / 15) {
      accRef.current = 0
      onTime(action.time)
    }
  })
  return null
}
