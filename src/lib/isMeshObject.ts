import { Mesh, type BufferGeometry, type Object3D } from 'three'
import { triangleCountOf } from './decimate/decimateMath'

/** Duck-type Mesh so FBXLoader/example jsm objects still match if `three` is duplicated. */
export function isMeshObject(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true
}

/** True when `object` and every ancestor up to the root are visible. */
export function isWorldVisible(object: Object3D): boolean {
  let current: Object3D | null = object
  while (current) {
    if (!current.visible) return false
    current = current.parent
  }
  return true
}

/** Triangle count of a BufferGeometry (indexed or non-indexed). */
export function geometryTriangleCount(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position')
  return triangleCountOf(
    geometry.index ? geometry.index.count : null,
    position ? position.count : 0
  )
}
