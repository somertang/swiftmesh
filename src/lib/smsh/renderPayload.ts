import {
  AnimationClip,
  Bone,
  BooleanKeyframeTrack,
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DoubleSide,
  FrontSide,
  Group,
  KeyframeTrack,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NumberKeyframeTrack,
  Object3D,
  QuaternionKeyframeTrack,
  RGBAFormat,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Texture,
  UnsignedByteType,
  Vector2,
  VectorKeyframeTrack,
  type ColorSpace,
  type InterpolationModes,
  type MagnificationTextureFilter,
  type Material,
  type MinificationTextureFilter,
  type Side,
  type Wrapping,
} from 'three'

export type TypedArrayKind =
  | 'float32'
  | 'uint32'
  | 'uint16'
  | 'uint8'
  | 'int32'
  | 'int16'
  | 'int8'

export type SerializedAttribute = {
  array: ArrayBuffer
  type: TypedArrayKind
  itemSize: number
  normalized: boolean
}

export type SerializedTexture = {
  width: number
  height: number
  /** Raw RGBA8 pixels (never original compressed file bytes or metadata). */
  pixels: ArrayBuffer
  colorSpace: string
  wrapS: number
  wrapT: number
  repeat: [number, number]
  offset: [number, number]
  rotation: number
  flipY: boolean
  magFilter: number
  minFilter: number
  premultiplyAlpha: boolean
}

export type MaterialMapSlot =
  | 'map'
  | 'normalMap'
  | 'roughnessMap'
  | 'metalnessMap'
  | 'emissiveMap'
  | 'aoMap'
  | 'alphaMap'

const MATERIAL_MAP_SLOTS: readonly MaterialMapSlot[] = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
]

export type SerializedMaterial = {
  name: string
  type: 'standard' | 'physical' | 'basic'
  color: number
  opacity: number
  transparent: boolean
  alphaTest: number
  side: number
  depthWrite: boolean
  roughness: number
  metalness: number
  emissive: number
  emissiveIntensity: number
  envMapIntensity: number
  wireframe: boolean
  vertexColors: boolean
  flatShading: boolean
  normalScale: [number, number]
  maps: Partial<Record<MaterialMapSlot, number>>
}

export type SerializedGeometry = {
  attributes: Record<string, SerializedAttribute>
  index: SerializedAttribute | null
  groups: Array<{ start: number; count: number; materialIndex?: number }>
  morphAttributes?: Record<string, SerializedAttribute[]>
  morphTargetsRelative?: boolean
}

export type SerializedNode = {
  kind: 'group' | 'mesh' | 'skinnedMesh' | 'bone'
  name: string
  parentIndex: number
  position: [number, number, number]
  quaternion: [number, number, number, number]
  scale: [number, number, number]
  visible: boolean
  castShadow: boolean
  receiveShadow: boolean
  geometryIndex?: number
  materialIndices?: number[]
  morphTargetInfluences?: number[]
  morphTargetDictionary?: Record<string, number>
  bindMatrix?: number[]
  skeleton?: {
    boneIndices: number[]
    boneInverses: number[][]
  }
}

export type SerializedTrack = {
  name: string
  type: 'vector' | 'quaternion' | 'number' | 'boolean'
  times: ArrayBuffer
  values: ArrayBuffer
  interpolation: number
}

export type SerializedAnimation = {
  name: string
  duration: number
  tracks: SerializedTrack[]
}

/**
 * Sanitized render-only representation of a 3D scene.
 * Preserves node and material names, geometry, PBR material scalars, raw RGBA
 * texture pixels, skeletons, and animations.
 * Strips original source bytes, `userData`, glTF `extras`/`extensions`, and
 * auxiliary metadata.
 */
export type RenderPayload = {
  version: 1
  textures: SerializedTexture[]
  materials: SerializedMaterial[]
  geometries: SerializedGeometry[]
  nodes: SerializedNode[]
  animations: SerializedAnimation[]
}

function toCopiedArrayBuffer(view: ArrayBufferView): ArrayBuffer {
  const out = new Uint8Array(view.byteLength)
  out.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength))
  return out.buffer
}

function detectTypedArrayKind(arr: ArrayBufferView): TypedArrayKind {
  if (arr instanceof Float32Array) return 'float32'
  if (arr instanceof Uint32Array) return 'uint32'
  if (arr instanceof Uint16Array) return 'uint16'
  if (arr instanceof Uint8Array || arr instanceof Uint8ClampedArray) return 'uint8'
  if (arr instanceof Int32Array) return 'int32'
  if (arr instanceof Int16Array) return 'int16'
  if (arr instanceof Int8Array) return 'int8'
  return 'float32'
}

function serializeAttribute(attr: BufferAttribute): SerializedAttribute {
  const arr = attr.array
  if (
    arr instanceof Float32Array ||
    arr instanceof Uint32Array ||
    arr instanceof Uint16Array ||
    arr instanceof Uint8Array ||
    arr instanceof Uint8ClampedArray ||
    arr instanceof Int32Array ||
    arr instanceof Int16Array ||
    arr instanceof Int8Array
  ) {
    return {
      array: toCopiedArrayBuffer(arr),
      type: detectTypedArrayKind(arr),
      itemSize: attr.itemSize,
      normalized: attr.normalized,
    }
  }
  const f32 = Float32Array.from(arr)
  return {
    array: toCopiedArrayBuffer(f32),
    type: 'float32',
    itemSize: attr.itemSize,
    normalized: attr.normalized,
  }
}

function deserializeAttribute(s: SerializedAttribute): BufferAttribute {
  let typed:
    | Float32Array
    | Uint32Array
    | Uint16Array
    | Uint8Array
    | Int32Array
    | Int16Array
    | Int8Array
  switch (s.type) {
    case 'float32':
      typed = new Float32Array(s.array)
      break
    case 'uint32':
      typed = new Uint32Array(s.array)
      break
    case 'uint16':
      typed = new Uint16Array(s.array)
      break
    case 'uint8':
      typed = new Uint8Array(s.array)
      break
    case 'int32':
      typed = new Int32Array(s.array)
      break
    case 'int16':
      typed = new Int16Array(s.array)
      break
    case 'int8':
      typed = new Int8Array(s.array)
      break
  }
  return new BufferAttribute(typed, s.itemSize, s.normalized)
}

function extractTexturePixels(
  texture: Texture
): { width: number; height: number; pixels: ArrayBuffer } | null {
  const image = texture.image as
    | {
        width?: number
        height?: number
        naturalWidth?: number
        naturalHeight?: number
        data?: ArrayBufferView
      }
    | undefined
  if (!image) return null

  const width = image.naturalWidth ?? image.width ?? 0
  const height = image.naturalHeight ?? image.height ?? 0
  if (width <= 0 || height <= 0) return null

  // DataTexture / raw pixel buffer path (also works in Node tests).
  if (image.data && ArrayBuffer.isView(image.data)) {
    const expected = width * height * 4
    if (image.data.byteLength === expected) {
      return { width, height, pixels: toCopiedArrayBuffer(image.data) }
    }
  }

  // Browser canvas rasterization path: strips original compressed image bytes & metadata.
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (ctx) {
      try {
        ctx.drawImage(image as CanvasImageSource, 0, 0, width, height)
        const imgData = ctx.getImageData(0, 0, width, height)
        return {
          width,
          height,
          pixels: toCopiedArrayBuffer(imgData.data),
        }
      } catch {
        return null
      }
    }
  }

  return null
}

function serializeGeometry(geometry: BufferGeometry): SerializedGeometry {
  const attributes: Record<string, SerializedAttribute> = {}
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    if (attr instanceof BufferAttribute) {
      attributes[name] = serializeAttribute(attr)
    }
  }

  const index =
    geometry.index instanceof BufferAttribute ? serializeAttribute(geometry.index) : null

  const groups = geometry.groups.map(g => ({
    start: g.start,
    count: g.count,
    ...(g.materialIndex !== undefined ? { materialIndex: g.materialIndex } : {}),
  }))

  let morphAttributes: Record<string, SerializedAttribute[]> | undefined
  const morphEntries = Object.entries(geometry.morphAttributes)
  if (morphEntries.length > 0) {
    morphAttributes = {}
    for (const [name, list] of morphEntries) {
      morphAttributes[name] = list
        .filter((a): a is BufferAttribute => a instanceof BufferAttribute)
        .map(serializeAttribute)
    }
  }

  return {
    attributes,
    index,
    groups,
    ...(morphAttributes ? { morphAttributes } : {}),
    ...(geometry.morphTargetsRelative ? { morphTargetsRelative: true } : {}),
  }
}

function deserializeGeometry(s: SerializedGeometry): BufferGeometry {
  const geom = new BufferGeometry()
  for (const [name, attr] of Object.entries(s.attributes)) {
    geom.setAttribute(name, deserializeAttribute(attr))
  }
  if (s.index) {
    geom.setIndex(deserializeAttribute(s.index))
  }
  for (const g of s.groups) {
    geom.addGroup(g.start, g.count, g.materialIndex)
  }
  if (s.morphAttributes) {
    for (const [name, list] of Object.entries(s.morphAttributes)) {
      geom.morphAttributes[name] = list.map(deserializeAttribute)
    }
  }
  if (s.morphTargetsRelative) {
    geom.morphTargetsRelative = true
  }
  geom.computeBoundingBox()
  geom.computeBoundingSphere()
  return geom
}

function serializeTrack(track: KeyframeTrack): SerializedTrack | null {
  let type: SerializedTrack['type']
  if (track instanceof QuaternionKeyframeTrack) type = 'quaternion'
  else if (track instanceof VectorKeyframeTrack) type = 'vector'
  else if (track instanceof NumberKeyframeTrack) type = 'number'
  else if (track instanceof BooleanKeyframeTrack) type = 'boolean'
  else return null

  const times =
    track.times instanceof Float32Array ? track.times : Float32Array.from(track.times)
  const values =
    track.values instanceof Float32Array
      ? track.values
      : Float32Array.from(track.values as ArrayLike<number>)

  return {
    name: track.name,
    type,
    times: toCopiedArrayBuffer(times),
    values: toCopiedArrayBuffer(values),
    interpolation: track.getInterpolation(),
  }
}

function deserializeTrack(s: SerializedTrack): KeyframeTrack {
  const times = new Float32Array(s.times)
  const values = new Float32Array(s.values)
  const interp = s.interpolation as InterpolationModes
  switch (s.type) {
    case 'quaternion':
      return new QuaternionKeyframeTrack(s.name, times, values, interp)
    case 'vector':
      return new VectorKeyframeTrack(s.name, times, values, interp)
    case 'number':
      return new NumberKeyframeTrack(s.name, times, values, interp)
    case 'boolean':
      return new BooleanKeyframeTrack(s.name, times, Array.from(values, v => v !== 0))
  }
}

/**
 * Serialize a Three.js scene + animations into a sanitized render-only payload.
 * Preserves node and material names while stripping userData, extras, extensions,
 * and original file bytes.
 */
export function serializeSceneToRenderPayload(
  root: Object3D,
  animations: AnimationClip[] = []
): RenderPayload {
  const textures: SerializedTexture[] = []
  const textureIndexMap = new Map<Texture, number>()

  const registerTexture = (tex: Texture | null | undefined): number | undefined => {
    if (!tex) return undefined
    const existing = textureIndexMap.get(tex)
    if (existing !== undefined) return existing
    const extracted = extractTexturePixels(tex)
    if (!extracted) return undefined
    const idx = textures.length
    textures.push({
      width: extracted.width,
      height: extracted.height,
      pixels: extracted.pixels,
      colorSpace: tex.colorSpace || LinearSRGBColorSpace,
      wrapS: tex.wrapS,
      wrapT: tex.wrapT,
      repeat: [tex.repeat.x, tex.repeat.y],
      offset: [tex.offset.x, tex.offset.y],
      rotation: tex.rotation,
      flipY: tex.flipY,
      magFilter: tex.magFilter,
      minFilter: tex.minFilter,
      premultiplyAlpha: tex.premultiplyAlpha,
    })
    textureIndexMap.set(tex, idx)
    return idx
  }

  const materials: SerializedMaterial[] = []
  const materialIndexMap = new Map<Material, number>()

  const registerMaterial = (mat: Material): number => {
    const existing = materialIndexMap.get(mat)
    if (existing !== undefined) return existing
    const m = mat as MeshStandardMaterial & MeshPhysicalMaterial & MeshBasicMaterial
    const maps: Partial<Record<MaterialMapSlot, number>> = {}
    for (const slot of MATERIAL_MAP_SLOTS) {
      const tex = (m as unknown as Record<string, Texture | null | undefined>)[slot]
      const texIdx = registerTexture(tex)
      if (texIdx !== undefined) maps[slot] = texIdx
    }
    const type: SerializedMaterial['type'] =
      mat instanceof MeshPhysicalMaterial
        ? 'physical'
        : mat instanceof MeshBasicMaterial
          ? 'basic'
          : 'standard'
    const idx = materials.length
    materials.push({
      name: mat.name || '',
      type,
      color: m.color instanceof Color ? m.color.getHex() : 0xffffff,
      opacity: typeof m.opacity === 'number' ? m.opacity : 1,
      transparent: Boolean(m.transparent),
      alphaTest: typeof m.alphaTest === 'number' ? m.alphaTest : 0,
      side: m.side ?? FrontSide,
      depthWrite: m.depthWrite !== false,
      roughness: typeof m.roughness === 'number' ? m.roughness : 0.7,
      metalness: typeof m.metalness === 'number' ? m.metalness : 0,
      emissive: m.emissive instanceof Color ? m.emissive.getHex() : 0x000000,
      emissiveIntensity: typeof m.emissiveIntensity === 'number' ? m.emissiveIntensity : 1,
      envMapIntensity: typeof m.envMapIntensity === 'number' ? m.envMapIntensity : 1,
      wireframe: Boolean(m.wireframe),
      vertexColors: Boolean(m.vertexColors),
      flatShading: Boolean(m.flatShading),
      normalScale: m.normalScale instanceof Vector2 ? [m.normalScale.x, m.normalScale.y] : [1, 1],
      maps,
    })
    materialIndexMap.set(mat, idx)
    return idx
  }

  const geometries: SerializedGeometry[] = []
  const geometryIndexMap = new Map<BufferGeometry, number>()

  const registerGeometry = (geom: BufferGeometry): number => {
    const existing = geometryIndexMap.get(geom)
    if (existing !== undefined) return existing
    const idx = geometries.length
    geometries.push(serializeGeometry(geom))
    geometryIndexMap.set(geom, idx)
    return idx
  }

  const nodes: SerializedNode[] = []
  const objectToNodeIndex = new Map<Object3D, number>()
  const skinnedMeshes: Array<{ mesh: SkinnedMesh; nodeIndex: number }> = []

  const visit = (obj: Object3D, parentIndex: number) => {
    // Strip cameras and lights from protected payloads; keep structural hierarchy + meshes + bones.
    if ((obj as { isCamera?: boolean }).isCamera || (obj as { isLight?: boolean }).isLight) {
      return
    }
    const nodeIndex = nodes.length
    objectToNodeIndex.set(obj, nodeIndex)

    const isSkinned = obj instanceof SkinnedMesh || (obj as { isSkinnedMesh?: boolean }).isSkinnedMesh === true
    const isBone = obj instanceof Bone || (obj as { isBone?: boolean }).isBone === true
    const isMesh = !isSkinned && (obj instanceof Mesh || (obj as { isMesh?: boolean }).isMesh === true)

    const kind: SerializedNode['kind'] = isSkinned
      ? 'skinnedMesh'
      : isMesh
        ? 'mesh'
        : isBone
          ? 'bone'
          : 'group'

    const record: SerializedNode = {
      kind,
      name: obj.name || '',
      parentIndex,
      position: [obj.position.x, obj.position.y, obj.position.z],
      quaternion: [obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w],
      scale: [obj.scale.x, obj.scale.y, obj.scale.z],
      visible: obj.visible,
      castShadow: obj.castShadow,
      receiveShadow: obj.receiveShadow,
    }

    if (isMesh || isSkinned) {
      const mesh = obj as Mesh
      if (mesh.geometry instanceof BufferGeometry) {
        record.geometryIndex = registerGeometry(mesh.geometry)
      }
      const mats = Array.isArray(mesh.material)
        ? mesh.material
        : mesh.material
          ? [mesh.material]
          : []
      if (mats.length > 0) {
        record.materialIndices = mats.map(registerMaterial)
      }
      if (mesh.morphTargetInfluences && mesh.morphTargetInfluences.length > 0) {
        record.morphTargetInfluences = [...mesh.morphTargetInfluences]
      }
      if (mesh.morphTargetDictionary) {
        record.morphTargetDictionary = { ...mesh.morphTargetDictionary }
      }
      if (isSkinned) {
        skinnedMeshes.push({ mesh: obj as SkinnedMesh, nodeIndex })
      }
    }

    nodes.push(record)

    for (const child of obj.children) {
      visit(child, nodeIndex)
    }
  }

  visit(root, -1)

  for (const { mesh, nodeIndex } of skinnedMeshes) {
    const node = nodes[nodeIndex]!
    if (mesh.bindMatrix) {
      node.bindMatrix = Array.from(mesh.bindMatrix.elements)
    }
    if (mesh.skeleton) {
      const boneIndices: number[] = []
      const boneInverses: number[][] = []
      for (let i = 0; i < mesh.skeleton.bones.length; i += 1) {
        const bone = mesh.skeleton.bones[i]!
        const idx = objectToNodeIndex.get(bone)
        if (idx === undefined) continue
        boneIndices.push(idx)
        const inv = mesh.skeleton.boneInverses[i]
        boneInverses.push(inv ? Array.from(inv.elements) : Array.from(new Matrix4().elements))
      }
      if (boneIndices.length > 0) {
        node.skeleton = { boneIndices, boneInverses }
      }
    }
  }

  const serializedAnimations: SerializedAnimation[] = []
  const sourceClips = animations.length > 0 ? animations : root.animations ?? []
  for (const clip of sourceClips) {
    const tracks = clip.tracks
      .map(serializeTrack)
      .filter((t): t is SerializedTrack => t !== null)
    if (tracks.length === 0) continue
    serializedAnimations.push({
      name: clip.name || '',
      duration: clip.duration,
      tracks,
    })
  }

  return {
    version: 1,
    textures,
    materials,
    geometries,
    nodes,
    animations: serializedAnimations,
  }
}

/** Reconstruct a renderable Three.js scene + animations from a RenderPayload. */
export function deserializeRenderPayload(payload: RenderPayload): {
  scene: Group
  animations: AnimationClip[]
} {
  const textures: DataTexture[] = payload.textures.map(t => {
    const data = new Uint8Array(t.pixels)
    const tex = new DataTexture(data, t.width, t.height, RGBAFormat, UnsignedByteType)
    tex.colorSpace = (
      t.colorSpace === SRGBColorSpace ? SRGBColorSpace : LinearSRGBColorSpace
    ) as ColorSpace
    tex.wrapS = (t.wrapS || ClampToEdgeWrapping) as Wrapping
    tex.wrapT = (t.wrapT || ClampToEdgeWrapping) as Wrapping
    tex.repeat.set(t.repeat[0], t.repeat[1])
    tex.offset.set(t.offset[0], t.offset[1])
    tex.rotation = t.rotation
    tex.flipY = t.flipY
    tex.magFilter = (t.magFilter || LinearFilter) as MagnificationTextureFilter
    tex.minFilter = (t.minFilter || LinearMipmapLinearFilter) as MinificationTextureFilter
    tex.premultiplyAlpha = t.premultiplyAlpha
    tex.generateMipmaps = true
    tex.needsUpdate = true
    return tex
  })

  const materials: Material[] = payload.materials.map(m => {
    const side = (m.side === DoubleSide ? DoubleSide : m.side) as Side
    let mat: MeshStandardMaterial | MeshPhysicalMaterial | MeshBasicMaterial
    if (m.type === 'basic') {
      mat = new MeshBasicMaterial({
        name: m.name,
        color: m.color,
        opacity: m.opacity,
        transparent: m.transparent,
        alphaTest: m.alphaTest,
        side,
        depthWrite: m.depthWrite,
        wireframe: m.wireframe,
        vertexColors: m.vertexColors,
      })
    } else if (m.type === 'physical') {
      mat = new MeshPhysicalMaterial({
        name: m.name,
        color: m.color,
        opacity: m.opacity,
        transparent: m.transparent,
        alphaTest: m.alphaTest,
        side,
        depthWrite: m.depthWrite,
        roughness: m.roughness,
        metalness: m.metalness,
        emissive: m.emissive,
        emissiveIntensity: m.emissiveIntensity,
        envMapIntensity: m.envMapIntensity,
        wireframe: m.wireframe,
        vertexColors: m.vertexColors,
        flatShading: m.flatShading,
        normalScale: new Vector2(m.normalScale[0], m.normalScale[1]),
      })
    } else {
      mat = new MeshStandardMaterial({
        name: m.name,
        color: m.color,
        opacity: m.opacity,
        transparent: m.transparent,
        alphaTest: m.alphaTest,
        side,
        depthWrite: m.depthWrite,
        roughness: m.roughness,
        metalness: m.metalness,
        emissive: m.emissive,
        emissiveIntensity: m.emissiveIntensity,
        envMapIntensity: m.envMapIntensity,
        wireframe: m.wireframe,
        vertexColors: m.vertexColors,
        flatShading: m.flatShading,
        normalScale: new Vector2(m.normalScale[0], m.normalScale[1]),
      })
    }

    for (const slot of MATERIAL_MAP_SLOTS) {
      const texIdx = m.maps[slot]
      if (texIdx !== undefined && textures[texIdx]) {
        ;(mat as unknown as Record<string, Texture>)[slot] = textures[texIdx]!
      }
    }
    return mat
  })

  const geometries = payload.geometries.map(deserializeGeometry)

  const objects: Object3D[] = payload.nodes.map(n => {
    let obj: Object3D
    if (n.kind === 'mesh' || n.kind === 'skinnedMesh') {
      const geom = n.geometryIndex !== undefined ? geometries[n.geometryIndex] : undefined
      const matList = (n.materialIndices ?? [])
        .map(idx => materials[idx])
        .filter((m): m is Material => m !== undefined)
      const matArg: Material | Material[] =
        matList.length === 1
          ? matList[0]!
          : matList.length > 1
            ? matList
            : new MeshStandardMaterial()
      const mesh =
        n.kind === 'skinnedMesh' ? new SkinnedMesh(geom, matArg) : new Mesh(geom, matArg)
      if (n.morphTargetInfluences) {
        mesh.morphTargetInfluences = [...n.morphTargetInfluences]
      }
      if (n.morphTargetDictionary) {
        mesh.morphTargetDictionary = { ...n.morphTargetDictionary }
      }
      obj = mesh
    } else if (n.kind === 'bone') {
      obj = new Bone()
    } else {
      obj = new Group()
    }

    obj.name = n.name
    obj.position.set(n.position[0], n.position[1], n.position[2])
    obj.quaternion.set(n.quaternion[0], n.quaternion[1], n.quaternion[2], n.quaternion[3])
    obj.scale.set(n.scale[0], n.scale[1], n.scale[2])
    obj.visible = n.visible
    obj.castShadow = n.castShadow
    obj.receiveShadow = n.receiveShadow
    return obj
  })

  const rootGroup = new Group()
  for (let i = 0; i < payload.nodes.length; i += 1) {
    const node = payload.nodes[i]!
    const obj = objects[i]!
    if (node.parentIndex >= 0 && objects[node.parentIndex]) {
      objects[node.parentIndex]!.add(obj)
    } else {
      rootGroup.add(obj)
    }
  }

  for (let i = 0; i < payload.nodes.length; i += 1) {
    const node = payload.nodes[i]!
    if (node.kind !== 'skinnedMesh' || !node.skeleton) continue
    const skinned = objects[i] as SkinnedMesh
    const bones = node.skeleton.boneIndices
      .map(idx => objects[idx])
      .filter((b): b is Bone => b instanceof Bone)
    const inverses = node.skeleton.boneInverses.map(elems => new Matrix4().fromArray(elems))
    if (bones.length > 0) {
      const skeleton = new Skeleton(bones, inverses)
      const bindMatrix = node.bindMatrix ? new Matrix4().fromArray(node.bindMatrix) : undefined
      skinned.bind(skeleton, bindMatrix)
    }
  }

  const animations = payload.animations.map(a => {
    const tracks = a.tracks.map(deserializeTrack)
    return new AnimationClip(a.name, a.duration, tracks)
  })
  rootGroup.animations = animations

  // If the serialized root was already a single Group, return it directly so hierarchy isn't double-wrapped.
  const scene =
    rootGroup.children.length === 1 && rootGroup.children[0] instanceof Group
      ? (rootGroup.children[0] as Group)
      : rootGroup
  scene.animations = animations

  return { scene, animations }
}

/** Type guard for RenderPayload crossing IPC boundaries. */
export function isRenderPayload(value: unknown): value is RenderPayload {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    v.version === 1 &&
    Array.isArray(v.textures) &&
    Array.isArray(v.materials) &&
    Array.isArray(v.geometries) &&
    Array.isArray(v.nodes) &&
    Array.isArray(v.animations)
  )
}
