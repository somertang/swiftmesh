import { useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react'
import {
  CanvasTexture,
  Color,
  Fog,
  Mesh,
  NeutralToneMapping,
  Object3D,
  PMREMGenerator,
  SRGBColorSpace,
  type Texture,
} from 'three'
import type { LightingSettings } from '../../config/lightingDefaults'
import { disposeObject3DResources } from '../../lib/disposeObject3D'
import { hasModelOwnLights } from '../../lib/modelOwnRig'
import { sceneBgForTheme, type PreviewTheme } from '../../lib/previewTheme'
import { createStudioLightScene } from '../../lib/studioLightScene'
import { InfiniteGroundGrid } from '../InfiniteGroundGrid'
import { applyEnvMapIntensity } from './ModelLoaders'

const GROUND_COLOR = 0xcbcbcb

function createRadialShadowTexture(rgb: string): CanvasTexture | null {
  const texSize = 256
  const canvas = document.createElement('canvas')
  canvas.width = texSize
  canvas.height = texSize
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const gradient = ctx.createRadialGradient(
    texSize / 2,
    texSize / 2,
    0,
    texSize / 2,
    texSize / 2,
    texSize / 2
  )
  gradient.addColorStop(0, `rgba(${rgb},0.38)`)
  gradient.addColorStop(0.35, `rgba(${rgb},0.16)`)
  gradient.addColorStop(0.7, `rgba(${rgb},0.05)`)
  gradient.addColorStop(1, `rgba(${rgb},0)`)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, texSize, texSize)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  return map
}

export function Ground({ size }: { size: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial color={GROUND_COLOR} depthWrite={false} />
    </mesh>
  )
}

export function ProfessionalFloor({ fadeDistance }: { fadeDistance: number }) {
  return <InfiniteGroundGrid fadeDistance={fadeDistance} />
}

export function SoftContactShadow({ size }: { size: number }) {
  const texture = useMemo(() => createRadialShadowTexture('0,0,0'), [])

  useEffect(() => {
    return () => {
      texture?.dispose()
    }
  }, [texture])

  if (!texture) return null

  // Keep the slight offset from the original meter-scale shadow relative to size.
  const offsetScale = size / 2.4
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0.05 * offsetScale, 0.001, 0.06 * offsetScale]}
      scale={[1.55, 1, 1.05]}
      renderOrder={-1}
    >
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  )
}

/** Mask-only contact shadow: white gradient on black, toggled visible during mask capture. */
export function MaskContactShadow({
  size,
  meshRef,
}: {
  size: number
  meshRef: MutableRefObject<Mesh | null>
}) {
  const texture = useMemo(() => createRadialShadowTexture('255,255,255'), [])

  useEffect(() => {
    return () => {
      texture?.dispose()
    }
  }, [texture])

  if (!texture) return null

  const offsetScale = size / 2.4
  return (
    <mesh
      ref={meshRef}
      visible={false}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0.05 * offsetScale, 0.001, 0.06 * offsetScale]}
      scale={[1.55, 1, 1.05]}
      renderOrder={-1}
    >
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial color={0xffffff} map={texture} transparent depthWrite={false} />
    </mesh>
  )
}

export function SceneLighting({
  settings,
  modelRoot,
  previewTheme,
  fogNear,
  fogFar,
  noExportBackground,
  captureFlatten,
  exportFlattenColor,
}: {
  settings: LightingSettings
  modelRoot: Object3D | null
  previewTheme: PreviewTheme
  fogNear: number
  fogFar: number
  noExportBackground: boolean
  /** Video / JPEG-no-bg: background must become opaque and flattened. */
  captureFlatten: boolean
  exportFlattenColor: string
}) {
  const { gl, scene } = useThree()
  const pmremRef = useRef<PMREMGenerator | null>(null)
  const envTexRef = useRef<Texture | null>(null)
  const sceneBg = sceneBgForTheme(previewTheme)
  const modelHasOwnLights = useMemo(() => hasModelOwnLights(modelRoot), [modelRoot])

  useLayoutEffect(() => {
    if (noExportBackground) {
      scene.background = null
      scene.fog = null
      // Opaque flatten (Video/JPEG) vs true transparent clear (PNG/WebP).
      gl.setClearColor(captureFlatten ? exportFlattenColor : 0x000000, captureFlatten ? 1 : 0)
    } else {
      scene.background = new Color(sceneBg)
      scene.fog =
        previewTheme === 'professional' ? null : new Fog(sceneBg, fogNear, fogFar)
      gl.setClearColor(sceneBg, 1)
    }
    gl.outputColorSpace = SRGBColorSpace
    gl.toneMapping = NeutralToneMapping
    gl.toneMappingExposure = settings.exposure
    gl.shadowMap.enabled = false

    applyEnvMapIntensity(modelRoot, settings.envIntensity)
  }, [
    gl,
    scene,
    settings.exposure,
    settings.envIntensity,
    modelRoot,
    previewTheme,
    sceneBg,
    noExportBackground,
    captureFlatten,
    exportFlattenColor,
    fogNear,
    fogFar,
  ])

  useLayoutEffect(() => {
    if (envTexRef.current) {
      envTexRef.current.dispose()
      envTexRef.current = null
    }
    scene.environment = null

    if (settings.mode === 'studio') {
      if (!pmremRef.current) {
        pmremRef.current = new PMREMGenerator(gl)
      }
      const studioScene = createStudioLightScene()
      try {
        const envTexture = pmremRef.current.fromScene(studioScene).texture
        envTexRef.current = envTexture
        scene.environment = envTexture
      } finally {
        disposeObject3DResources(studioScene, { geometries: true, materials: true, textures: false })
      }
    }
  }, [gl, scene, settings.mode])

  useEffect(() => {
    return () => {
      if (envTexRef.current) {
        envTexRef.current.dispose()
        envTexRef.current = null
      }
      if (pmremRef.current) {
        pmremRef.current.dispose()
        pmremRef.current = null
      }
      scene.environment = null
      scene.fog = null
    }
  }, [scene])

  if (settings.mode === 'classic') {
    return (
      <>
        <hemisphereLight args={[0xffffff, 0x8d8d8d, 1.35]} position={[0, 8, 0]} />
        <directionalLight intensity={0.28} position={[-2.5, 5, 3]} color="#ffffff" />
      </>
    )
  }

  if (settings.mode === 'neutral') {
    return <ambientLight intensity={0.9} color="#ffffff" />
  }

  if (settings.mode === 'rendered') {
    // Model's own lights drive the scene. When the model has no embedded lights
    // add a very dim ambient so the scene isn't pitch-black.
    return modelHasOwnLights ? null : <ambientLight intensity={0.3} color="#ffffff" />
  }

  // Studio: IBL only (glb-viewer-core style)
  return null
}
