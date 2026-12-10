import { useLoader, useThree } from '@react-three/fiber'
import {
  Component,
  useEffect,
  useLayoutEffect,
  useMemo,
  type ReactNode,
} from 'react'
import {
  AnimationClip,
  Box3,
  Group,
  MeshStandardMaterial,
  Object3D,
} from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { configureFbxLoader } from '../../lib/configureFbxLoader'
import { configureGltfLoader, getKtx2Loader } from '../../lib/configureGltfLoader'
import { convertNonPbrMaterialsToPbr } from '../../lib/convertToPbrMaterials'
import { disposeDisplayRootClone, disposeObject3DResources } from '../../lib/disposeObject3D'
import { deserializeRenderPayload, type RenderPayload } from '../../lib/smsh/renderPayload'
import { isMeshObject } from '../../lib/isMeshObject'
import { limitObjectTextures } from '../../lib/limitObjectTextures'
import { computeUnitScaleFactor, measureObjectSize } from '../../lib/modelDisplayScale'
import { hideModelOwnCameras, initModelOwnLights } from '../../lib/modelOwnRig'
import {
  attachResourceUrlModifier,
  findMtlBlobUrl,
  type ModelSource,
} from '../../lib/modelSource'

const EMPTY_CLIPS: AnimationClip[] = []

export type ModelRoots = {
  /** Wrapper with unit scale + ground offset. Rendered / camera / helpers. */
  displayRoot: Object3D
  /** Skeleton clone that the AnimationMixer binds to. */
  innerRoot: Object3D
  /** Original loaded scene — materials/textures inspection only (never mutated). */
  inspectRoot: Object3D
  animations: AnimationClip[]
}

/** Clone scene graph with correct SkinnedMesh/Skeleton binding, then own materials. */
function deepCloneScene(source: Object3D) {
  const cloned = skeletonClone(source)
  cloned.traverse(child => {
    if (!isMeshObject(child)) return
    if (Array.isArray(child.material)) {
      child.material = child.material.map(mat => mat.clone())
    } else if (child.material) {
      child.material = child.material.clone()
    }
  })
  return cloned
}

/** Lift so the bbox rests on the ground plane (minY → 0). Does not recenter XZ. */
function placeModelOnGround(root: Object3D) {
  root.updateMatrixWorld(true)
  const box = new Box3().setFromObject(root)
  if (box.isEmpty()) return
  root.position.y -= box.min.y
  root.updateMatrixWorld(true)
}

export function applyEnvMapIntensity(root: Object3D | null, intensity: number) {
  if (!root) return
  root.traverse(child => {
    if (!isMeshObject(child)) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    for (const mat of materials) {
      if (mat && 'envMapIntensity' in mat) {
        ;(mat as MeshStandardMaterial).envMapIntensity = intensity
        mat.needsUpdate = true
      }
    }
  })
}

function prepareModelMeshes(root: Object3D) {
  root.traverse(child => {
    if (isMeshObject(child)) {
      child.castShadow = false
      child.receiveShadow = false
    }
  })
}

function prepareDisplayRoot(
  source: Object3D,
  maxTextureSize: number,
  autoNormalizeUnits: boolean,
  importAssumeZUp: boolean
): { displayRoot: Object3D; innerRoot: Object3D } {
  const innerRoot = deepCloneScene(source)
  convertNonPbrMaterialsToPbr(innerRoot)
  hideModelOwnCameras(innerRoot)
  initModelOwnLights(innerRoot)
  prepareModelMeshes(innerRoot)
  limitObjectTextures(innerRoot, maxTextureSize)

  const displayRoot = new Group()
  displayRoot.name = 'DisplayRoot'

  if (importAssumeZUp) {
    const axisConvert = new Group()
    axisConvert.name = 'AxisConvert'
    // Blender Z-up → Three.js Y-up: rotate −90° about X so +Z becomes +Y.
    axisConvert.rotation.x = -Math.PI / 2
    axisConvert.add(innerRoot)
    displayRoot.add(axisConvert)
  } else {
    displayRoot.add(innerRoot)
  }

  if (autoNormalizeUnits) {
    const { maxDim } = measureObjectSize(innerRoot)
    const factor = computeUnitScaleFactor(maxDim)
    if (factor !== 1) {
      displayRoot.scale.setScalar(factor)
      displayRoot.updateMatrixWorld(true)
    }
  }
  placeModelOnGround(displayRoot)
  return { displayRoot, innerRoot }
}

function usePublishModelRoots(
  source: Object3D,
  animations: AnimationClip[],
  onReady: () => void,
  onRootChange: (roots: ModelRoots | null) => void,
  maxTextureSize: number,
  autoNormalizeUnits: boolean,
  importAssumeZUp: boolean
) {
  const prepared = useMemo(
    () => prepareDisplayRoot(source, maxTextureSize, autoNormalizeUnits, importAssumeZUp),
    [source, maxTextureSize, autoNormalizeUnits, importAssumeZUp]
  )

  useEffect(() => {
    onRootChange({
      displayRoot: prepared.displayRoot,
      innerRoot: prepared.innerRoot,
      inspectRoot: source,
      animations,
    })
    const id = window.setTimeout(() => onReady(), 0)
    return () => {
      window.clearTimeout(id)
      onRootChange(null)
      disposeDisplayRootClone(prepared.displayRoot, source)
    }
  }, [prepared, source, animations, onReady, onRootChange])

  return prepared.displayRoot
}

type LoaderChildProps = {
  mainUrl: string
  resourceUrls: Record<string, string>
  maxTextureSize: number
  autoNormalizeUnits: boolean
  importAssumeZUp: boolean
  onReady: () => void
  onRootChange: (roots: ModelRoots | null) => void
}

function LoadedGltfModel({
  mainUrl,
  resourceUrls,
  maxTextureSize,
  autoNormalizeUnits,
  importAssumeZUp,
  onReady,
  onRootChange,
}: LoaderChildProps) {
  const gl = useThree(s => s.gl)
  const ktx2Loader = useMemo(() => getKtx2Loader(gl), [gl])
  const gltf = useLoader(GLTFLoader, mainUrl, loader => {
    configureGltfLoader(loader, { resourceUrls, ktx2Loader })
  })
  const displayRoot = usePublishModelRoots(
    gltf.scene,
    gltf.animations ?? EMPTY_CLIPS,
    onReady,
    onRootChange,
    maxTextureSize,
    autoNormalizeUnits,
    importAssumeZUp
  )
  return <primitive object={displayRoot} />
}

function LoadedObjWithMtl({
  mainUrl,
  mtlUrl,
  resourceUrls,
  maxTextureSize,
  autoNormalizeUnits,
  importAssumeZUp,
  onReady,
  onRootChange,
}: LoaderChildProps & { mtlUrl: string }) {
  const materials = useLoader(MTLLoader, mtlUrl, loader => {
    attachResourceUrlModifier(loader.manager, resourceUrls)
  })
  useLayoutEffect(() => {
    materials.preload()
  }, [materials])
  const object = useLoader(OBJLoader, mainUrl, loader => {
    attachResourceUrlModifier(loader.manager, resourceUrls)
    loader.setMaterials(materials)
  })
  const displayRoot = usePublishModelRoots(
    object,
    EMPTY_CLIPS,
    onReady,
    onRootChange,
    maxTextureSize,
    autoNormalizeUnits,
    importAssumeZUp
  )
  return <primitive object={displayRoot} />
}

function LoadedObjBare({
  mainUrl,
  resourceUrls,
  maxTextureSize,
  autoNormalizeUnits,
  importAssumeZUp,
  onReady,
  onRootChange,
}: LoaderChildProps) {
  const object = useLoader(OBJLoader, mainUrl, loader => {
    attachResourceUrlModifier(loader.manager, resourceUrls)
  })
  const displayRoot = usePublishModelRoots(
    object,
    EMPTY_CLIPS,
    onReady,
    onRootChange,
    maxTextureSize,
    autoNormalizeUnits,
    importAssumeZUp
  )
  return <primitive object={displayRoot} />
}

function LoadedFbxModel({
  mainUrl,
  resourceUrls,
  maxTextureSize,
  autoNormalizeUnits,
  importAssumeZUp,
  onReady,
  onRootChange,
}: LoaderChildProps) {
  const object = useLoader(FBXLoader, mainUrl, loader => {
    configureFbxLoader(loader, resourceUrls)
  })
  const displayRoot = usePublishModelRoots(
    object,
    object.animations ?? EMPTY_CLIPS,
    onReady,
    onRootChange,
    maxTextureSize,
    autoNormalizeUnits,
    importAssumeZUp
  )
  return <primitive object={displayRoot} />
}

function LoadedProtectedPayloadModel({
  renderPayload,
  maxTextureSize,
  autoNormalizeUnits,
  importAssumeZUp,
  onReady,
  onRootChange,
}: {
  renderPayload: RenderPayload
  maxTextureSize: number
  autoNormalizeUnits: boolean
  importAssumeZUp: boolean
  onReady: () => void
  onRootChange: (roots: ModelRoots | null) => void
}) {
  const rebuilt = useMemo(() => deserializeRenderPayload(renderPayload), [renderPayload])
  useEffect(() => {
    return () => {
      disposeObject3DResources(rebuilt.scene)
    }
  }, [rebuilt])
  const displayRoot = usePublishModelRoots(
    rebuilt.scene,
    rebuilt.animations,
    onReady,
    onRootChange,
    maxTextureSize,
    autoNormalizeUnits,
    importAssumeZUp
  )
  return <primitive object={displayRoot} />
}

export function LoadedModel({
  model,
  maxTextureSize,
  autoNormalizeUnits,
  importAssumeZUp,
  onReady,
  onRootChange,
}: {
  model: ModelSource
  maxTextureSize: number
  autoNormalizeUnits: boolean
  importAssumeZUp: boolean
  onReady: () => void
  onRootChange: (roots: ModelRoots | null) => void
}) {
  if (model.renderPayload) {
    return (
      <LoadedProtectedPayloadModel
        renderPayload={model.renderPayload}
        maxTextureSize={maxTextureSize}
        autoNormalizeUnits={autoNormalizeUnits}
        importAssumeZUp={importAssumeZUp}
        onReady={onReady}
        onRootChange={onRootChange}
      />
    )
  }

  if (model.format === 'obj') {
    const mtlUrl = findMtlBlobUrl(model.resourceUrls)
    if (mtlUrl) {
      return (
        <LoadedObjWithMtl
          mainUrl={model.mainUrl}
          mtlUrl={mtlUrl}
          resourceUrls={model.resourceUrls}
          maxTextureSize={maxTextureSize}
          autoNormalizeUnits={autoNormalizeUnits}
          importAssumeZUp={importAssumeZUp}
          onReady={onReady}
          onRootChange={onRootChange}
        />
      )
    }
    return (
      <LoadedObjBare
        mainUrl={model.mainUrl}
        resourceUrls={model.resourceUrls}
        maxTextureSize={maxTextureSize}
        autoNormalizeUnits={autoNormalizeUnits}
        importAssumeZUp={importAssumeZUp}
        onReady={onReady}
        onRootChange={onRootChange}
      />
    )
  }

  if (model.format === 'fbx') {
    return (
      <LoadedFbxModel
        mainUrl={model.mainUrl}
        resourceUrls={model.resourceUrls}
        maxTextureSize={maxTextureSize}
        autoNormalizeUnits={autoNormalizeUnits}
        importAssumeZUp={importAssumeZUp}
        onReady={onReady}
        onRootChange={onRootChange}
      />
    )
  }

  if (model.format === 'glb' || model.format === 'gltf') {
    return (
      <LoadedGltfModel
        mainUrl={model.mainUrl}
        resourceUrls={model.resourceUrls}
        maxTextureSize={maxTextureSize}
        autoNormalizeUnits={autoNormalizeUnits}
        importAssumeZUp={importAssumeZUp}
        onReady={onReady}
        onRootChange={onRootChange}
      />
    )
  }

  return null
}

export class ModelLoadErrorBoundary extends Component<
  { resetKey: string; onError: (message: string) => void; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error: Error) {
    this.props.onError(error.message || 'Failed to load model.')
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false })
    }
  }

  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}
