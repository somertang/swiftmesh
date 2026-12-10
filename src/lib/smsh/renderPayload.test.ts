import { describe, expect, it } from 'vitest'
import {
  AnimationClip,
  BoxGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  VectorKeyframeTrack,
} from 'three'
import {
  deserializeRenderPayload,
  isRenderPayload,
  serializeSceneToRenderPayload,
} from './renderPayload'

describe('src/lib/smsh/renderPayload', () => {
  it('round-trips mesh geometry, material/node names, DataTexture, and animations while stripping userData & cameras', () => {
    const root = new Group()
    root.name = 'HeroAsset'
    root.userData = { secretAuthor: 'classified', gltfExtensions: { KHR_foo: {} } }

    const pixels = new Uint8Array([
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 255, 255,
      255, 255, 255, 255,
    ])
    const tex = new DataTexture(pixels, 2, 2, RGBAFormat, UnsignedByteType)
    tex.colorSpace = SRGBColorSpace

    const mat = new MeshStandardMaterial({
      name: 'ArmorMetal',
      color: 0xcc8844,
      roughness: 0.35,
      metalness: 0.85,
      map: tex,
    })
    mat.userData = { secretPipelineTag: 'internal' }

    const mesh = new Mesh(new BoxGeometry(1, 2, 3), mat)
    mesh.name = 'ChestPlate'
    mesh.position.set(1, 2, 3)
    mesh.userData = { originalSourcePath: '/secret/source.blend' }
    root.add(mesh)

    const cam = new PerspectiveCamera()
    cam.name = 'StudioCam'
    root.add(cam)

    const clip = new AnimationClip('Idle', 1.0, [
      new VectorKeyframeTrack('ChestPlate.position', [0, 1], [1, 2, 3, 1, 2.5, 3]),
    ])

    const payload = serializeSceneToRenderPayload(root, [clip])
    expect(isRenderPayload(payload)).toBe(true)
    expect(payload.textures.length).toBe(1)
    expect(payload.materials.length).toBe(1)
    expect(payload.geometries.length).toBe(1)
    // Camera stripped; root + mesh preserved
    expect(payload.nodes.map(n => n.name)).toEqual(['HeroAsset', 'ChestPlate'])
    expect(payload.materials[0]?.name).toBe('ArmorMetal')
    expect(payload.animations.length).toBe(1)

    const { scene, animations } = deserializeRenderPayload(payload)
    expect(scene.name).toBe('HeroAsset')
    expect(scene.userData).toEqual({})
    expect(scene.children.length).toBe(1)

    const rebuiltMesh = scene.children[0] as Mesh
    expect(rebuiltMesh.name).toBe('ChestPlate')
    expect(rebuiltMesh.userData).toEqual({})
    expect(rebuiltMesh.position.toArray()).toEqual([1, 2, 3])
    expect(rebuiltMesh.geometry.getAttribute('position').count).toBeGreaterThan(0)

    const rebuiltMat = rebuiltMesh.material as MeshStandardMaterial
    expect(rebuiltMat.name).toBe('ArmorMetal')
    expect(rebuiltMat.roughness).toBeCloseTo(0.35)
    expect(rebuiltMat.metalness).toBeCloseTo(0.85)
    expect(rebuiltMat.map).toBeInstanceOf(DataTexture)
    expect(rebuiltMat.map?.colorSpace).toBe(SRGBColorSpace)

    expect(animations.length).toBe(1)
    expect(animations[0]?.name).toBe('Idle')
    expect(animations[0]?.tracks.length).toBe(1)
  })
})
