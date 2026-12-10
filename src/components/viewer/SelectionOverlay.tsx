import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  AlwaysDepth,
  ArrowHelper,
  BoxGeometry,
  BufferGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
  type Camera,
  type Material,
} from 'three'
import {
  focusCameraOnObject,
  isViewCamera,
  worldSizeFromScreenSize,
} from '../../lib/cameraFocus'
import { geometryTriangleCount, isMeshObject } from '../../lib/isMeshObject'
import { disposeObject3DResources } from '../../lib/disposeObject3D'
import { pickHierarchyObject } from '../../lib/meshBvh'
import { isViewportClick, type PointerSample } from '../../lib/viewportPick'

type OrbitControlsLike = {
  target: Vector3
  update: () => void
  object?: Camera
}

const WIRE_COLOR = '#ec7700'
/** Above this triangle count, selection uses a bounding-box wireframe instead of full mesh wireframe. */
const SELECTION_WIRE_TRI_LIMIT = 100_000

const _selPosition = new Vector3()
const _selQuaternion = new Quaternion()
const _selScale = new Vector3()

function disposeSelectionOverlayChildren(root: Object3D) {
  while (root.children.length) {
    const child = root.children[0]!
    root.remove(child)
    if (child instanceof LineSegments) {
      child.geometry.dispose()
      continue
    }
    disposeObject3DResources(child, { geometries: true, materials: true, textures: false })
  }
}

/** Wireframe overlay + RGB origin axes — mirrors glb-viewer-core selection visuals. */
export function SelectionOverlay({
  object,
  showAxes = true,
}: {
  object: Object3D | null
  showAxes?: boolean
}) {
  const { camera, size } = useThree()
  const rootRef = useRef<Group>(null)
  const axesRef = useRef<Object3D | null>(null)
  const wireMaterial = useMemo(
    () =>
      new MeshBasicMaterial({
        color: WIRE_COLOR,
        wireframe: true,
        depthTest: false,
        depthFunc: AlwaysDepth,
        depthWrite: false,
        transparent: true,
        opacity: 0.72,
      }),
    []
  )
  const boxLineMaterial = useMemo(
    () =>
      new LineBasicMaterial({
        color: WIRE_COLOR,
        depthTest: false,
        depthFunc: AlwaysDepth,
        depthWrite: false,
      }),
    []
  )

  useEffect(() => {
    return () => {
      wireMaterial.dispose()
      boxLineMaterial.dispose()
    }
  }, [wireMaterial, boxLineMaterial])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return

    disposeSelectionOverlayChildren(root)
    axesRef.current = null

    if (!object) return

    if (isMeshObject(object) && object.geometry) {
      const geometry = object.geometry as BufferGeometry
      const tris = geometryTriangleCount(geometry)
      if (tris > SELECTION_WIRE_TRI_LIMIT) {
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        const local = geometry.boundingBox
        if (local && !local.isEmpty()) {
          const sizeVec = new Vector3()
          const center = new Vector3()
          local.getSize(sizeVec)
          local.getCenter(center)
          const boxGeo = new BoxGeometry(1, 1, 1)
          const edges = new EdgesGeometry(boxGeo)
          boxGeo.dispose()
          const lines = new LineSegments(edges, boxLineMaterial)
          lines.position.copy(center)
          lines.scale.copy(sizeVec)
          lines.renderOrder = 500
          lines.userData.__hierarchyIgnore = true
          lines.frustumCulled = false
          root.add(lines)
        }
      } else {
        const wire = new Mesh(geometry, wireMaterial)
        wire.renderOrder = 500
        wire.userData.__hierarchyIgnore = true
        wire.frustumCulled = false
        root.add(wire)
      }
    }

    if (showAxes) {
      const axes = new Object3D()
      axes.userData.__hierarchyIgnore = true
      const makeArrow = (dir: Vector3, color: string) => {
        const arrow = new ArrowHelper(dir, new Vector3(0, 0, 0), 1, color)
        arrow.traverse(child => {
          if (isMeshObject(child) || (child as { material?: Material }).material) {
            const mat = (child as Mesh).material as MeshBasicMaterial | undefined
            if (mat) {
              mat.depthTest = false
              mat.depthFunc = AlwaysDepth
            }
            child.renderOrder = 99999
          }
        })
        return arrow
      }
      axes.add(makeArrow(new Vector3(1, 0, 0), '#EA334C'))
      axes.add(makeArrow(new Vector3(0, 1, 0), '#80CA1E'))
      axes.add(makeArrow(new Vector3(0, 0, 1), '#2D83E8'))
      root.add(axes)
      axesRef.current = axes
    }

    return () => {
      disposeSelectionOverlayChildren(root)
      axesRef.current = null
    }
  }, [object, wireMaterial, boxLineMaterial, showAxes])

  useFrame(() => {
    if (!object || !isViewCamera(camera)) return
    const root = rootRef.current
    if (!root) return

    object.getWorldPosition(_selPosition)
    object.getWorldQuaternion(_selQuaternion)
    object.getWorldScale(_selScale)

    root.position.copy(_selPosition)
    root.quaternion.copy(_selQuaternion)
    root.scale.copy(_selScale)

    const axes = axesRef.current
    if (axes) {
      // Counter object scale so axes stay screen-sized in world units.
      const axisScale = worldSizeFromScreenSize(100, _selPosition, camera, size.height)
      const sx = Math.max(Math.abs(_selScale.x), 1e-6)
      const sy = Math.max(Math.abs(_selScale.y), 1e-6)
      const sz = Math.max(Math.abs(_selScale.z), 1e-6)
      axes.scale.set(axisScale / sx, axisScale / sy, axisScale / sz)
    }
  })

  return <group ref={rootRef} />
}

/** Fit camera to the full model when a new display root appears. */
export function InitialModelFitter({
  modelRoot,
  onCameraSettled,
}: {
  modelRoot: Object3D | null
  onCameraSettled?: () => void
}) {
  const camera = useThree(s => s.camera)
  const controls = useThree(s => s.controls) as OrbitControlsLike | null

  useLayoutEffect(() => {
    if (!modelRoot || !controls) return
    if (!isViewCamera(camera)) return
    focusCameraOnObject(modelRoot, camera, controls)
    onCameraSettled?.()
  }, [modelRoot, camera, controls, onCameraSettled])

  return null
}

export function ClickPicker({
  enabled,
  modelRoot,
  onPick,
}: {
  enabled: boolean
  modelRoot: Object3D | null
  onPick: (object: Object3D | null) => void
}) {
  const { camera, gl } = useThree()
  const downRef = useRef<PointerSample | null>(null)
  const raycasterRef = useRef(new Raycaster())

  useEffect(() => {
    if (!enabled) return
    const element = gl.domElement

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      downRef.current = { x: event.clientX, y: event.clientY }
    }

    const onPointerUp = (event: PointerEvent) => {
      if (event.button !== 0) return
      const down = downRef.current
      downRef.current = null
      if (!isViewportClick(down, { x: event.clientX, y: event.clientY })) return

      if (!modelRoot) {
        onPick(null)
        return
      }

      const rect = element.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const ndc = new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      )
      const raycaster = raycasterRef.current
      raycaster.setFromCamera(ndc, camera)
      onPick(pickHierarchyObject(modelRoot, raycaster))
    }

    // Capture phase: OrbitControls listens on bubble and can swallow pointerdown,
    // which used to leave the click gate with no press to compare against.
    element.addEventListener('pointerdown', onPointerDown, true)
    element.addEventListener('pointerup', onPointerUp)
    return () => {
      downRef.current = null
      element.removeEventListener('pointerdown', onPointerDown, true)
      element.removeEventListener('pointerup', onPointerUp)
    }
  }, [enabled, modelRoot, camera, gl, onPick])

  return null
}
