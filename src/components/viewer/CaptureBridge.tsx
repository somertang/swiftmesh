import { useThree } from '@react-three/fiber'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react'
import {
  Box3,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  RGBAFormat,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type ColorSpace,
  type Material,
} from 'three'
import type { CameraSettings } from '../../config/cameraDefaults'
import {
  applyCameraSettings,
  isViewCamera,
  setOrbitElevationDegrees as applyLiveOrbitElevation,
} from '../../lib/cameraFocus'
import { isMeshObject } from '../../lib/isMeshObject'
import type {
  AnimationCaptureApi,
  AnimationPlaybackSnapshot,
  CaptureFrameOptions,
} from '../../lib/modelAnimation'

type OrbitControlsLike = {
  target: Vector3
  update: () => void
  object?: Camera
}

export type CaptureHandle = {
  captureFrame: (
    rotationY: number,
    outputSize: { width: number; height: number },
    renderScale?: number,
    capture?: CaptureFrameOptions
  ) => Promise<ArrayBuffer>
  planCapture: (
    outputSize: { width: number; height: number },
    renderScale: number
  ) => {
    outputSize: { width: number; height: number }
    renderScale: number
    adjusted: boolean
    reason?: string
  }
  setOrbitElevationDegrees: (elevationDeg: number, baseSettings?: CameraSettings) => void
  applyCameraPose: (settings: CameraSettings) => void
  captureMaskFrame?: (
    rotationY: number,
    outputSize: { width: number; height: number },
    renderScale?: number,
    capture?: CaptureFrameOptions
  ) => Promise<ArrayBuffer>
}

type MaskMaterialEntry = {
  original: Material | Material[]
  mask: MeshBasicMaterial
}

function applyMaskMaterials(root: Object3D | null, cache: Map<Mesh, MaskMaterialEntry>) {
  if (!root) return
  root.traverse(obj => {
    if (!isMeshObject(obj) || !obj.geometry) return
    let entry = cache.get(obj)
    if (!entry) {
      entry = { original: obj.material, mask: new MeshBasicMaterial({ color: 0xffffff }) }
      cache.set(obj, entry)
    } else {
      entry.original = obj.material
    }
    obj.material = entry.mask
  })
}

function restoreMaskMaterials(root: Object3D | null, cache: Map<Mesh, MaskMaterialEntry>) {
  if (!root) return
  root.traverse(obj => {
    if (!isMeshObject(obj)) return
    const entry = cache.get(obj)
    if (entry) obj.material = entry.original
  })
}

function disposeMaskMaterialCache(cache: Map<Mesh, MaskMaterialEntry>) {
  for (const entry of cache.values()) {
    entry.mask.dispose()
  }
  cache.clear()
}

function resolveCoverRenderSize(
  width: number,
  height: number,
  sourceAspect: number,
  targetAspect: number
) {
  let rw = width
  let rh = height
  if (sourceAspect > targetAspect) {
    rh = height
    rw = Math.max(width, Math.round(height * sourceAspect))
  } else if (sourceAspect < targetAspect) {
    rw = width
    rh = Math.max(height, Math.round(width / Math.max(sourceAspect, 0.001)))
  }
  return { rw, rh }
}

function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number
): void {
  const fontSize = Math.max(12, width * 0.04)
  ctx.save()
  ctx.font = `600 ${fontSize}px system-ui, sans-serif`
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.translate(width / 2, height / 2)
  ctx.rotate(-Math.PI / 6)
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

function featherAlphaChannel(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): void {
  if (radius <= 0 || width <= 0 || height <= 0) return
  const count = width * height
  const src = new Float32Array(count)
  for (let i = 0; i < count; i++) src[i] = data[i * 4 + 3]
  const tmp = new Float32Array(count)
  const kernelSize = radius * 2 + 1

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (let k = -radius; k <= radius; k++) {
        const xx = Math.min(width - 1, Math.max(0, x + k))
        sum += src[rowOffset + xx]
      }
      tmp[rowOffset + x] = sum / kernelSize
    }
  }

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let sum = 0
      for (let k = -radius; k <= radius; k++) {
        const yy = Math.min(height - 1, Math.max(0, y + k))
        sum += tmp[yy * width + x]
      }
      data[(y * width + x) * 4 + 3] = Math.round(sum / kernelSize)
    }
  }
}

/**
 * Turntable parent for offline capture. Rotates around the model bbox center via an
 * independent pivot so the mesh stays feet-on-ground (same framing in viewport + export).
 */
export function TurntableGroup({
  recording,
  modelRoot,
  children,
  groupRefOut,
}: {
  recording: boolean
  modelRoot: Object3D | null
  children: ReactNode
  groupRefOut?: MutableRefObject<Group | null>
}) {
  const groupRef = useRef<Group>(null)
  const [pivot, setPivot] = useState({ x: 0, y: 0, z: 0 })

  useEffect(() => {
    if (groupRefOut) groupRefOut.current = groupRef.current
  })

  useLayoutEffect(() => {
    if (!modelRoot) {
      setPivot(prev => (prev.x === 0 && prev.y === 0 && prev.z === 0 ? prev : { x: 0, y: 0, z: 0 }))
      return
    }
    modelRoot.updateMatrixWorld(true)
    const box = new Box3().setFromObject(modelRoot)
    if (box.isEmpty()) {
      setPivot(prev => (prev.x === 0 && prev.y === 0 && prev.z === 0 ? prev : { x: 0, y: 0, z: 0 }))
      return
    }
    const center = box.getCenter(new Vector3())
    setPivot(prev =>
      Math.abs(prev.x - center.x) < 1e-6 &&
      Math.abs(prev.y - center.y) < 1e-6 &&
      Math.abs(prev.z - center.z) < 1e-6
        ? prev
        : { x: center.x, y: center.y, z: center.z }
    )
  }, [modelRoot])

  useEffect(() => {
    if (groupRef.current) groupRef.current.rotation.y = 0
  }, [recording])

  return (
    <group ref={groupRef} position={[pivot.x, pivot.y, pivot.z]}>
      <group position={[-pivot.x, -pivot.y, -pivot.z]}>{children}</group>
    </group>
  )
}

/** Provides fixed-step offline capture capability via ref. */
export function CaptureBridge({
  turntableGroupRef,
  captureRef,
  captureNeedsAlpha,
  captureFlatten,
  exportFlattenColor,
  maskShadowMeshRef,
  exportHelpersRef,
  exportMask,
  recording,
  animationApiRef,
  watermarkText,
}: {
  turntableGroupRef: MutableRefObject<Group | null>
  captureRef: MutableRefObject<CaptureHandle | null>
  captureNeedsAlpha: boolean
  captureFlatten: boolean
  exportFlattenColor: string
  maskShadowMeshRef: MutableRefObject<Mesh | null>
  exportHelpersRef: MutableRefObject<Group | null>
  exportMask: boolean
  recording: boolean
  animationApiRef: MutableRefObject<AnimationCaptureApi | null>
  watermarkText?: string | null
}) {
  const { gl, scene, camera } = useThree()
  const controls = useThree(s => s.controls) as OrbitControlsLike | null
  const captureAnimSnapRef = useRef<AnimationPlaybackSnapshot | null>(null)
  const maskCacheRef = useRef<Map<Mesh, MaskMaterialEntry>>(new Map())
  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const rawCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const alphaTargetRef = useRef<{
    rt: WebGLRenderTarget
    width: number
    height: number
    colorSpace: ColorSpace
  } | null>(null)

  useEffect(() => {
    const maskCache = maskCacheRef.current
    return () => {
      disposeMaskMaterialCache(maskCache)
      if (alphaTargetRef.current) {
        alphaTargetRef.current.rt.dispose()
        alphaTargetRef.current = null
      }
      stageCanvasRef.current = null
      rawCanvasRef.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const api = animationApiRef.current
    if (!recording) {
      api?.setLiveEnabled(true)
      return
    }
    captureAnimSnapRef.current = api?.snapshot() ?? null
    api?.setLiveEnabled(false)
    return () => {
      const snap = captureAnimSnapRef.current
      if (snap) api?.restore(snap)
      api?.setLiveEnabled(true)
      captureAnimSnapRef.current = null
    }
  }, [recording, animationApiRef])

  useLayoutEffect(() => {
    const getStageCanvas = (tw: number, th: number) => {
      let canvas = stageCanvasRef.current
      if (!canvas) {
        canvas = document.createElement('canvas')
        stageCanvasRef.current = canvas
      }
      if (canvas.width !== tw) canvas.width = tw
      if (canvas.height !== th) canvas.height = th
      return canvas
    }

    const getRawCanvas = (rw: number, rh: number) => {
      let canvas = rawCanvasRef.current
      if (!canvas) {
        canvas = document.createElement('canvas')
        rawCanvasRef.current = canvas
      }
      if (canvas.width !== rw) canvas.width = rw
      if (canvas.height !== rh) canvas.height = rh
      return canvas
    }

    const getAlphaTarget = (rw: number, rh: number, colorSpace: ColorSpace) => {
      const existing = alphaTargetRef.current
      if (
        existing &&
        existing.width === rw &&
        existing.height === rh &&
        existing.colorSpace === colorSpace
      ) {
        return existing.rt
      }
      existing?.rt.dispose()
      const rt = new WebGLRenderTarget(rw, rh, {
        format: RGBAFormat,
        type: UnsignedByteType,
        colorSpace,
        depthBuffer: true,
        stencilBuffer: false,
        samples: 0,
      })
      alphaTargetRef.current = { rt, width: rw, height: rh, colorSpace }
      return rt
    }

    const captureFrameInternal = (
      rotationY: number,
      outputSize: { width: number; height: number },
      renderScale: number,
      options: {
        stageAlphaEnabled: boolean
        useAlphaRenderTarget?: boolean
        preFill?: string
        prepareScene?: () => void
        restoreScene?: () => void
        capture?: CaptureFrameOptions
      }
    ): Promise<ArrayBuffer> => {
      return new Promise((resolve, reject) => {
        const prevPixelRatio = gl.getPixelRatio()
        const prevSize = new Vector2()
        gl.getSize(prevSize)
        const prevRenderTarget = gl.getRenderTarget()
        let usedAlphaTarget = false
        try {
          const cap = options.capture
          const snap = captureAnimSnapRef.current
          if (cap && cap.frameIndex != null && cap.fps != null && snap?.playing) {
            animationApiRef.current?.seekCapture(snap, cap.frameIndex, cap.fps)
          }

          const root = turntableGroupRef.current
          if (root) root.rotation.y = rotationY

          options.prepareScene?.()

          const tw = outputSize.width
          const th = outputSize.height
          const sourceAspect = prevSize.x / Math.max(prevSize.y, 1)
          const targetAspect = tw / Math.max(th, 1)
          const { rw, rh } = resolveCoverRenderSize(tw, th, sourceAspect, targetAspect)

          const MIN_ALPHA_SSAA = 1.5
          let ssaa = options.useAlphaRenderTarget
            ? Math.max(renderScale, MIN_ALPHA_SSAA)
            : Math.max(1, renderScale)
          if (options.useAlphaRenderTarget) {
            const maxTexture = gl.capabilities.maxTextureSize
            const safeMaxDim = Math.max(1024, Math.floor(maxTexture * 0.92))
            const largestDim = Math.max(rw, rh) * ssaa
            if (largestDim > safeMaxDim) {
              ssaa = Math.max(1, ssaa * (safeMaxDim / largestDim))
            }
          }
          const renderW = Math.round(rw * ssaa)
          const renderH = Math.round(rh * ssaa)

          const stage = getStageCanvas(tw, th)
          const ctx = stage.getContext('2d', { alpha: options.stageAlphaEnabled }) as
            | CanvasRenderingContext2D
            | null
          if (!ctx) {
            reject(new Error('Failed to get 2D context for capture'))
            return
          }
          ctx.clearRect(0, 0, tw, th)
          const cropW = Math.round(tw * ssaa)
          const cropH = Math.round(th * ssaa)
          const sx = Math.max(0, Math.floor((renderW - cropW) / 2))
          const syTop = Math.max(0, Math.floor((renderH - cropH) / 2))
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'

          if (options.useAlphaRenderTarget) {
            usedAlphaTarget = true
            const alphaTarget = getAlphaTarget(renderW, renderH, gl.outputColorSpace as ColorSpace)
            gl.setRenderTarget(alphaTarget)
            gl.setClearColor(0x000000, 0)
            gl.clear(true, true, true)
            gl.render(scene, camera)

            const pixels = new Uint8Array(renderW * renderH * 4)
            gl.readRenderTargetPixels(alphaTarget, 0, 0, renderW, renderH, pixels)
            gl.setRenderTarget(prevRenderTarget)

            const raw = getRawCanvas(renderW, renderH)
            const rawCtx = raw.getContext('2d', { alpha: true })
            if (!rawCtx) {
              reject(new Error('Failed to get 2D context for alpha render target'))
              return
            }
            const imageData = rawCtx.createImageData(renderW, renderH)
            const rowBytes = renderW * 4
            for (let y = 0; y < renderH; y++) {
              const srcOffset = (renderH - 1 - y) * rowBytes
              const dstOffset = y * rowBytes
              imageData.data.set(pixels.subarray(srcOffset, srcOffset + rowBytes), dstOffset)
            }
            rawCtx.putImageData(imageData, 0, 0)
            ctx.clearRect(0, 0, tw, th)
            ctx.drawImage(raw, sx, syTop, cropW, cropH, 0, 0, tw, th)

            const finalFrame = ctx.getImageData(0, 0, tw, th)
            featherAlphaChannel(finalFrame.data, tw, th, 1)
            ctx.putImageData(finalFrame, 0, 0)
          } else {
            gl.setPixelRatio(1)
            gl.setSize(renderW, renderH, false)
            gl.render(scene, camera)
            gl.getContext().finish()

            if (options.preFill) {
              ctx.fillStyle = options.preFill
              ctx.fillRect(0, 0, tw, th)
            }
            ctx.drawImage(gl.domElement, sx, syTop, cropW, cropH, 0, 0, tw, th)
          }

          if (watermarkText) {
            drawWatermarkOnCanvas(ctx, watermarkText, tw, th)
          }

          stage.toBlob(
            blob => {
              if (!blob) {
                reject(new Error('toBlob failed'))
                return
              }
              blob.arrayBuffer().then(resolve).catch(reject)
            },
            'image/png'
          )
        } catch (err) {
          reject(err)
        } finally {
          options.restoreScene?.()
          if (usedAlphaTarget) {
            gl.setRenderTarget(prevRenderTarget)
          }
          if (!options.useAlphaRenderTarget) {
            gl.setPixelRatio(prevPixelRatio)
            gl.setSize(prevSize.x, prevSize.y, false)
          }
        }
      })
    }

    captureRef.current = {
      setOrbitElevationDegrees: (elevationDeg: number, baseSettings?: CameraSettings) => {
        if (!isViewCamera(camera)) return
        if (baseSettings) {
          applyCameraSettings(camera, controls, baseSettings)
        }
        applyLiveOrbitElevation(camera, controls, elevationDeg)
      },
      applyCameraPose: (settings: CameraSettings) => {
        if (!isViewCamera(camera)) return
        applyCameraSettings(camera, controls, settings)
      },
      planCapture: (outputSize, renderScale) => {
        const prevSize = new Vector2()
        gl.getSize(prevSize)

        const sourceAspect = prevSize.x / Math.max(prevSize.y, 1)
        const targetAspect = outputSize.width / Math.max(outputSize.height, 1)
        const maxTexture = gl.capabilities.maxTextureSize
        const hardCap = 4096
        const safeMaxDim = Math.max(1024, Math.min(hardCap, Math.floor(maxTexture * 0.85)))

        const fitForScale = (width: number, height: number, scale: number) => {
          const { rw, rh } = resolveCoverRenderSize(width, height, sourceAspect, targetAspect)
          return Math.max(Math.round(rw * scale), Math.round(rh * scale))
        }

        const requestedScale = Math.max(1, renderScale)
        const scaleCandidates = Array.from(
          new Set([requestedScale, 1.5, 1].filter(v => v >= 1 && v <= requestedScale))
        ).sort((a, b) => b - a)
        const dims = {
          width: outputSize.width,
          height: outputSize.height,
        }

        let fitsCurrentSize = false
        for (const candidate of scaleCandidates) {
          if (fitForScale(dims.width, dims.height, candidate) <= safeMaxDim) {
            fitsCurrentSize = true
            break
          }
        }

        if (!fitsCurrentSize) {
          const baseMax = fitForScale(dims.width, dims.height, 1)
          if (baseMax > safeMaxDim) {
            const shrink = Math.max(0.1, safeMaxDim / baseMax)
            dims.width = Math.max(2, Math.floor((dims.width * shrink) / 2) * 2)
            dims.height = Math.max(2, Math.floor((dims.height * shrink) / 2) * 2)
          }
        }

        let chosenAfterResize = 1
        for (const candidate of scaleCandidates) {
          if (fitForScale(dims.width, dims.height, candidate) <= safeMaxDim) {
            chosenAfterResize = candidate
            break
          }
        }

        const adjusted =
          chosenAfterResize !== requestedScale ||
          dims.width !== outputSize.width ||
          dims.height !== outputSize.height
        const reason = adjusted
          ? `Auto-adjusted recording for GPU stability (max texture ${maxTexture}, cap ${hardCap}, safe ${safeMaxDim}px).`
          : undefined

        return {
          outputSize: dims,
          renderScale: chosenAfterResize,
          adjusted,
          reason,
        }
      },
      captureFrame: (rotationY, outputSize, renderScale = 1, capture) => {
        if (captureNeedsAlpha) {
          const prevClear = new Color()
          gl.getClearColor(prevClear)
          const prevClearAlpha = gl.getClearAlpha()
          const prevBackground = scene.background
          const prevFog = scene.fog
          const helpers = exportHelpersRef.current
          const prevHelpersVisible = helpers ? helpers.visible : true
          return captureFrameInternal(rotationY, outputSize, renderScale, {
            stageAlphaEnabled: true,
            useAlphaRenderTarget: true,
            capture,
            prepareScene: () => {
              scene.background = null
              scene.fog = null
              if (helpers) helpers.visible = false
              gl.setClearColor(0x000000, 0)
            },
            restoreScene: () => {
              scene.background = prevBackground
              scene.fog = prevFog
              if (helpers) helpers.visible = prevHelpersVisible
              gl.setClearColor(prevClear, prevClearAlpha)
            },
          })
        }
        return captureFrameInternal(rotationY, outputSize, renderScale, {
          stageAlphaEnabled: false,
          preFill: captureFlatten ? exportFlattenColor : '#000',
          capture,
        })
      },
      captureMaskFrame: exportMask
        ? (rotationY, outputSize, renderScale = 1, capture) => {
            const prevClear = new Color()
            gl.getClearColor(prevClear)
            const prevClearAlpha = gl.getClearAlpha()
            const prevEnvironment = scene.environment
            const prevBackground = scene.background
            const prevFog = scene.fog
            const helpers = exportHelpersRef.current
            const prevHelpersVisible = helpers ? helpers.visible : true
            return captureFrameInternal(rotationY, outputSize, renderScale, {
              stageAlphaEnabled: false,
              preFill: '#000000',
              capture,
              prepareScene: () => {
                applyMaskMaterials(turntableGroupRef.current, maskCacheRef.current)
                const maskMesh = maskShadowMeshRef.current
                if (maskMesh) maskMesh.visible = true
                scene.environment = null
                scene.background = null
                scene.fog = null
                if (helpers) helpers.visible = false
                gl.setClearColor(0x000000, 1)
              },
              restoreScene: () => {
                restoreMaskMaterials(turntableGroupRef.current, maskCacheRef.current)
                const maskMesh = maskShadowMeshRef.current
                if (maskMesh) maskMesh.visible = false
                scene.environment = prevEnvironment
                scene.background = prevBackground
                scene.fog = prevFog
                if (helpers) helpers.visible = prevHelpersVisible
                gl.setClearColor(prevClear, prevClearAlpha)
              },
            })
          }
        : undefined,
    }

    return () => {
      captureRef.current = null
    }
  }, [
    gl,
    scene,
    camera,
    controls,
    turntableGroupRef,
    captureRef,
    captureFlatten,
    captureNeedsAlpha,
    exportFlattenColor,
    maskShadowMeshRef,
    exportHelpersRef,
    exportMask,
    animationApiRef,
    watermarkText,
  ])

  return null
}
