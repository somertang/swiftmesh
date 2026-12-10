import { describe, expect, it } from 'vitest'
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshPhongMaterial,
  MeshStandardMaterial,
  Texture,
  type Material,
} from 'three'
import { convertNonPbrMaterialsToPbr } from '../convertToPbrMaterials'
import { resolveResourceUrl } from '../modelSource'
import { exportObjectAsGlb } from './exportGltf'

function withFileReaderShim<T>(run: () => Promise<T>): Promise<T> {
  const original = (globalThis as { FileReader?: unknown }).FileReader
  class NodeFileReader {
    result: ArrayBuffer | string | null = null
    onloadend: (() => void) | null = null
    onerror: ((err: unknown) => void) | null = null
    readAsArrayBuffer(blob: Blob) {
      void blob
        .arrayBuffer()
        .then(buf => {
          this.result = buf
          this.onloadend?.()
        })
        .catch(err => this.onerror?.(err))
    }
    readAsDataURL(blob: Blob) {
      void blob
        .arrayBuffer()
        .then(buf => {
          const b64 = Buffer.from(buf).toString('base64')
          this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`
          this.onloadend?.()
        })
        .catch(err => this.onerror?.(err))
    }
  }
  ;(globalThis as { FileReader?: unknown }).FileReader = NodeFileReader
  return run().finally(() => {
    if (original === undefined) {
      delete (globalThis as { FileReader?: unknown }).FileReader
    } else {
      ;(globalThis as { FileReader?: unknown }).FileReader = original
    }
  })
}

describe('exportObjectAsGlb material isolation', () => {
  it('does not strip broken texture slots from the live scene root', async () => {
    const broken = new Texture()
    broken.image = null
    const material = new MeshStandardMaterial({ map: broken })
    const geo = new BoxGeometry()
    const root = new Group()
    root.add(new Mesh(geo, material))

    const result = await withFileReaderShim(() => exportObjectAsGlb(root))

    expect(result.skippedTextures).toBe(1)
    expect(result.data.byteLength).toBeGreaterThan(0)
    expect(material.map).toBe(broken)

    material.dispose()
    geo.dispose()
  })
})

describe('convertNonPbrMaterialsToPbr', () => {
  it('preserves material sharing when converting Phong materials', () => {
    const sharedPhong = new MeshPhongMaterial({ color: 0x336699 })
    const geo = new BoxGeometry()
    const meshA: Mesh = new Mesh(geo, sharedPhong)
    const meshB: Mesh = new Mesh(geo, sharedPhong)
    const root = new Group()
    root.add(meshA, meshB)

    convertNonPbrMaterialsToPbr(root)

    expect(meshA.material).toBeInstanceOf(MeshStandardMaterial)
    expect(meshB.material).toBe(meshA.material)

    ;(meshA.material as Material).dispose()
    geo.dispose()
  })
})

describe('resolveResourceUrl', () => {
  it('falls back to case-insensitive matching for sidecar textures', () => {
    const urls = { 'Textures/Wood_Diffuse.PNG': 'blob:wood' }
    expect(resolveResourceUrl('textures/wood_diffuse.png', urls)).toBe('blob:wood')
    expect(resolveResourceUrl('WOOD_DIFFUSE.png', urls)).toBe('blob:wood')
  })
})
