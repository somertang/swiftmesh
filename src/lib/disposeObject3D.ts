import type { BufferGeometry, Material, Object3D, Texture } from 'three'
import { isMeshObject } from './isMeshObject'

function isTexture(value: unknown): value is Texture {
  return Boolean(value && typeof value === 'object' && (value as Texture).isTexture === true)
}

function collectObjectTexturesSet(root: Object3D | null | undefined): Set<Texture> {
  const out = new Set<Texture>()
  if (!root) return out
  root.traverse(obj => {
    const matField = (obj as Object3D & { material?: Material | Material[] }).material
    if (!matField) return
    const list = Array.isArray(matField) ? matField : [matField]
    for (const mat of list) {
      if (!mat) continue
      for (const value of Object.values(mat)) {
        if (isTexture(value)) out.add(value)
      }
    }
  })
  return out
}

export type DisposeObjectOptions = {
  geometries?: boolean
  materials?: boolean
  textures?: boolean
}

/**
 * Dispose Three.js GPU resources on a standalone/offscreen Object3D tree.
 * Safe against shared geometries, materials, or textures within the tree.
 */
export function disposeObject3DResources(
  root: Object3D | null | undefined,
  options: DisposeObjectOptions = { geometries: true, materials: true, textures: true }
) {
  if (!root) return
  const disposedGeometries = new Set<BufferGeometry>()
  const disposedMaterials = new Set<Material>()
  const disposedTextures = new Set<Texture>()

  root.traverse(obj => {
    const geo = (obj as Object3D & { geometry?: BufferGeometry }).geometry
    if (options.geometries && geo && !disposedGeometries.has(geo)) {
      disposedGeometries.add(geo)
      geo.dispose()
    }

    const matField = (obj as Object3D & { material?: Material | Material[] }).material
    if (!matField) return
    const mats = Array.isArray(matField) ? matField : [matField]
    for (const mat of mats) {
      if (!mat) continue
      if (options.textures) {
        for (const value of Object.values(mat)) {
          if (isTexture(value) && !disposedTextures.has(value)) {
            disposedTextures.add(value)
            value.dispose()
          }
        }
      }
      if (options.materials && !disposedMaterials.has(mat)) {
        disposedMaterials.add(mat)
        mat.dispose()
      }
    }
  })
}

/**
 * Dispose cloned display materials (and any cloned/downscaled textures not shared
 * with `inspectRoot`), while keeping shared `inspectRoot` geometries/textures intact
 * for R3F's `useLoader` cache.
 */
export function disposeDisplayRootClone(
  displayRoot: Object3D | null | undefined,
  inspectRoot: Object3D | null | undefined
) {
  if (!displayRoot) return
  const sharedTextures = collectObjectTexturesSet(inspectRoot)
  const disposedMaterials = new Set<Material>()
  const disposedTextures = new Set<Texture>()

  const disposeMatAndOwnedTextures = (mat: Material | null | undefined) => {
    if (!mat) return
    for (const value of Object.values(mat)) {
      if (isTexture(value) && !sharedTextures.has(value) && !disposedTextures.has(value)) {
        disposedTextures.add(value)
        value.dispose()
      }
    }
    if (!disposedMaterials.has(mat)) {
      disposedMaterials.add(mat)
      mat.dispose()
    }
  }

  displayRoot.traverse(obj => {
    if (!isMeshObject(obj)) return
    const shadingData = obj.userData.__shadingData as
      | { originals?: Material | Material[]; temps?: Material | Material[] | null }
      | undefined
    if (shadingData) {
      if (shadingData.temps) {
        const temps = Array.isArray(shadingData.temps)
          ? shadingData.temps
          : [shadingData.temps]
        for (const temp of temps) disposeMatAndOwnedTextures(temp)
      }
      if (shadingData.originals) {
        const originals = Array.isArray(shadingData.originals)
          ? shadingData.originals
          : [shadingData.originals]
        for (const orig of originals) disposeMatAndOwnedTextures(orig)
      }
      delete obj.userData.__shadingData
    }
    const matField = obj.material
    if (Array.isArray(matField)) {
      for (const m of matField) disposeMatAndOwnedTextures(m)
    } else {
      disposeMatAndOwnedTextures(matField)
    }
  })
}
