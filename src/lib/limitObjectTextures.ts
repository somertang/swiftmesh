import {
  type Material,
  type Object3D,
  type Texture,
} from 'three'
import { isMeshObject } from './isMeshObject'

function isTexture(value: unknown): value is Texture {
  return Boolean(value && typeof value === 'object' && (value as Texture).isTexture)
}

function readImageSize(image: unknown): { width: number; height: number } | null {
  if (!image || typeof image !== 'object') return null
  const w = (image as { width?: unknown }).width
  const h = (image as { height?: unknown }).height
  if (typeof w !== 'number' || typeof h !== 'number' || w <= 0 || h <= 0) return null
  return { width: w, height: h }
}

function createDownscaledTexture(texture: Texture, maxSize: number): Texture | null {
  const size = readImageSize(texture.image)
  if (!size) return null
  const maxDim = Math.max(size.width, size.height)
  if (maxDim <= maxSize) return null

  const scale = maxSize / maxDim
  const nextW = Math.max(1, Math.round(size.width * scale))
  const nextH = Math.max(1, Math.round(size.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = nextW
  canvas.height = nextH
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  try {
    ctx.drawImage(texture.image as CanvasImageSource, 0, 0, nextW, nextH)
    // Clone so shared source/inspectRoot textures retain their original resolution.
    const cloned = texture.clone()
    cloned.image = canvas
    cloned.needsUpdate = true
    return cloned
  } catch {
    /* Compressed / non-drawable sources — leave as-is. */
    return null
  }
}

/** Downscale drawable textures on a display scene graph. No-op when maxSize <= 0. */
export function limitObjectTextures(root: Object3D, maxSize: number) {
  if (!Number.isFinite(maxSize) || maxSize <= 0) return

  const clonedBySource = new Map<Texture, Texture | null>()
  const seenMaterials = new Set<Material>()

  root.traverse(child => {
    if (!isMeshObject(child)) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    for (const material of materials) {
      if (!material || seenMaterials.has(material)) continue
      seenMaterials.add(material)
      let changed = false
      const slots = material as unknown as Record<string, unknown>
      for (const [key, value] of Object.entries(slots)) {
        if (!isTexture(value)) continue
        let replacement = clonedBySource.get(value)
        if (replacement === undefined) {
          replacement = createDownscaledTexture(value, maxSize)
          clonedBySource.set(value, replacement)
        }
        if (replacement) {
          slots[key] = replacement
          changed = true
        }
      }
      if (changed) {
        material.needsUpdate = true
      }
    }
  })
}
