import { describe, expect, it, vi } from 'vitest'
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three'
import { disposeDisplayRootClone, disposeObject3DResources } from './disposeObject3D'

describe('disposeObject3DResources', () => {
  it('disposes shared geometries, materials, and textures at most once', () => {
    const geo = new BoxGeometry()
    const tex = new Texture()
    const mat = new MeshStandardMaterial({ map: tex })
    const geoDispose = vi.spyOn(geo, 'dispose')
    const matDispose = vi.spyOn(mat, 'dispose')
    const texDispose = vi.spyOn(tex, 'dispose')

    const root = new Group()
    root.add(new Mesh(geo, mat), new Mesh(geo, mat))

    disposeObject3DResources(root, { geometries: true, materials: true, textures: true })

    expect(geoDispose).toHaveBeenCalledTimes(1)
    expect(matDispose).toHaveBeenCalledTimes(1)
    expect(texDispose).toHaveBeenCalledTimes(1)
  })
})

describe('disposeDisplayRootClone', () => {
  it('disposes cloned materials and non-shared textures while preserving inspectRoot assets', () => {
    const sharedGeo = new BoxGeometry()
    const sharedTex = new Texture()
    const sourceMat = new MeshStandardMaterial({ map: sharedTex })
    const inspectRoot = new Group()
    inspectRoot.add(new Mesh(sharedGeo, sourceMat))

    const downscaledTex = new Texture()
    const clonedMat = new MeshStandardMaterial({ map: downscaledTex, normalMap: sharedTex })
    const displayRoot = new Group()
    displayRoot.add(new Mesh(sharedGeo, clonedMat))

    const sharedGeoDispose = vi.spyOn(sharedGeo, 'dispose')
    const sharedTexDispose = vi.spyOn(sharedTex, 'dispose')
    const sourceMatDispose = vi.spyOn(sourceMat, 'dispose')
    const clonedMatDispose = vi.spyOn(clonedMat, 'dispose')
    const downscaledTexDispose = vi.spyOn(downscaledTex, 'dispose')

    disposeDisplayRootClone(displayRoot, inspectRoot)

    expect(sharedGeoDispose).not.toHaveBeenCalled()
    expect(sharedTexDispose).not.toHaveBeenCalled()
    expect(sourceMatDispose).not.toHaveBeenCalled()
    expect(clonedMatDispose).toHaveBeenCalledTimes(1)
    expect(downscaledTexDispose).toHaveBeenCalledTimes(1)

    sharedGeo.dispose()
    sharedTex.dispose()
    sourceMat.dispose()
  })
})
