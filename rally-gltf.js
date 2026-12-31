// @ts-check
// glTF 2.0 models for the game's own engine: reads .glb files (meshes, node hierarchies, skins, morph targets,
// animations, materials and textures), decodes meshoptimizer compression, and skins and morphs meshes on the CPU.
// Nothing here touches WebGL, so it runs in tests too. timberline-models.js turns the result into drawable meshes.

/** @typedef {Float32Array} Mat4 a column-major 4×4 matrix */

/**
 * @typedef {object} GltfPrimitive
 * @property {Float32Array} position
 * @property {Float32Array | null} normal
 * @property {Float32Array | null} uv
 * @property {Float32Array | null} color RGBA per vertex
 * @property {Uint16Array | null} joints
 * @property {Float32Array | null} weights
 * @property {Float32Array | null} [region] clothing region / 16 per vertex, on people
 * @property {Uint32Array} indices
 * @property {{ position: Float32Array, normal: Float32Array | null }[]} targets morph targets (offsets)
 * @property {number} material index into model.materials, or -1
 * @property {[number, number, number, number]} bounds centre and radius of a sphere around the primitive
 */

/**
 * @typedef {object} GltfNode
 * @property {string} name
 * @property {number[]} children
 * @property {number} parent -1 for a root
 * @property {Float32Array} translation
 * @property {Float32Array} rotation quaternion x, y, z, w
 * @property {Float32Array} scale
 * @property {Mat4 | null} matrix a fixed matrix, when the file gives one instead of TRS
 * @property {number} mesh -1 when none
 * @property {number} skin -1 when none
 * @property {Float32Array} weights morph weights
 */

/**
 * @typedef {object} GltfChannel
 * @property {number} node
 * @property {'translation' | 'rotation' | 'scale' | 'weights'} path
 * @property {Float32Array} times
 * @property {Float32Array} values
 * @property {'LINEAR' | 'STEP' | 'CUBICSPLINE'} interpolation
 */

/**
 * @typedef {object} GltfModel
 * @property {GltfNode[]} nodes
 * @property {number[]} roots
 * @property {{ name: string, primitives: GltfPrimitive[], weights: number[] }[]} meshes
 * @property {{ joints: number[], inverseBind: Float32Array, skeleton: number }[]} skins
 * @property {{ name: string, duration: number, channels: GltfChannel[] }[]} animations
 * @property {{ name: string, color: number[], metallic: number, roughness: number, emissive: number[], colorTexture: number, normalTexture: number, alpha: 'OPAQUE' | 'MASK' | 'BLEND' }[]} materials
 * @property {{ mime: string, bytes: Uint8Array }[]} textures
 * @property {string[]} extensions extensions the file requires
 */

const GLB_MAGIC = 0x46546c67,
  JSON_CHUNK = 0x4e4f534a,
  BIN_CHUNK = 0x004e4942;
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
/** @type {Record<number, [any, number]>} */
const TYPES = {
  5120: [Int8Array, 127],
  5121: [Uint8Array, 255],
  5122: [Int16Array, 32767],
  5123: [Uint16Array, 65535],
  5125: [Uint32Array, 0],
  5126: [Float32Array, 0]
};
/** Extensions this reader understands. A file that requires any other is refused, and the game draws its own model. */
export const SUPPORTED = ['EXT_meshopt_compression', 'KHR_texture_basisu', 'KHR_mesh_quantization', 'KHR_materials_emissive_strength'];

/**
 * Splits a .glb file into its JSON and binary chunk.
 * @param {ArrayBuffer} buffer
 */
export function splitGLB(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== GLB_MAGIC) throw new Error('Not a .glb file');
  if (view.getUint32(4, true) !== 2) throw new Error('Only glTF 2.0 is supported');
  let offset = 12;
  /** @type {any} */
  let json = null;
  /** @type {Uint8Array | null} */
  let bin = null;
  while (offset + 8 <= buffer.byteLength) {
    const length = view.getUint32(offset, true),
      type = view.getUint32(offset + 4, true);
    const body = new Uint8Array(buffer, offset + 8, length);
    if (type === JSON_CHUNK) json = JSON.parse(new TextDecoder().decode(body));
    else if (type === BIN_CHUNK) bin = body;
    offset += 8 + length + ((4 - (length % 4)) % 4);
  }
  if (!json) throw new Error('The .glb file has no JSON chunk');
  return { json, bin };
}

/**
 * Reads a .glb file into a model.
 * @param {ArrayBuffer} buffer
 * @param {{ meshopt?: { ready: Promise<void>, decodeGltfBuffer: (target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter: string) => void } }} [decoders]
 * @returns {Promise<GltfModel>}
 */
export async function readGLB(buffer, decoders = {}) {
  const { json, bin } = splitGLB(buffer);
  const required = json.extensionsRequired ?? [];
  const unknown = required.filter((/** @type {string} */ e) => !SUPPORTED.includes(e));
  if (unknown.length) throw new Error('Unsupported glTF extensions: ' + unknown.join(', '));
  /** @type {Uint8Array[]} */
  const buffers = (json.buffers ?? []).map((/** @type {any} */ b, /** @type {number} */ i) => {
    if (b.uri) throw new Error('External buffers are not supported; pack the model as one .glb');
    if (i === 0 && bin) return bin;
    return new Uint8Array(b.byteLength); // filled by meshopt decoding below, or a fallback-only buffer
  });
  // Buffer views compressed with meshoptimizer are decoded once, up front.
  /** @type {Map<number, Uint8Array>} */
  const decoded = new Map();
  for (const [index, view] of (json.bufferViews ?? []).entries()) {
    const meshopt = view.extensions?.EXT_meshopt_compression;
    if (!meshopt) continue;
    if (!decoders.meshopt) throw new Error('This model needs the meshoptimizer decoder');
    await decoders.meshopt.ready;
    const source = buffers[meshopt.buffer];
    const input = source.subarray(meshopt.byteOffset ?? 0, (meshopt.byteOffset ?? 0) + meshopt.byteLength);
    const output = new Uint8Array(meshopt.count * meshopt.byteStride);
    decoders.meshopt.decodeGltfBuffer(output, meshopt.count, meshopt.byteStride, input, meshopt.mode, meshopt.filter ?? 'NONE');
    decoded.set(index, output);
  }
  const viewBytes = (/** @type {number} */ index) => {
    if (decoded.has(index)) return /** @type {Uint8Array} */ (decoded.get(index));
    const view = json.bufferViews[index];
    return buffers[view.buffer].subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  };
  /** @type {Map<number, Float32Array | Uint32Array>} */
  const cache = new Map();
  /**
   * An accessor as floats (or as integers for indices and joints), normalised integers turned into 0–1 or −1–1.
   * @param {number} index
   * @param {boolean} [integer]
   */
  function accessor(index, integer = false) {
    const key = index * 2 + (integer ? 1 : 0);
    const known = cache.get(key);
    if (known) return known;
    const a = json.accessors[index];
    const size = COMPONENTS[/** @type {keyof typeof COMPONENTS} */ (a.type)];
    const [Type, max] = TYPES[a.componentType];
    const out = integer ? new Uint32Array(a.count * size) : new Float32Array(a.count * size);
    if (a.bufferView !== undefined) {
      const bytes = viewBytes(a.bufferView);
      const stride = json.bufferViews[a.bufferView].byteStride || size * Type.BYTES_PER_ELEMENT;
      const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const read = reader(a.componentType);
      for (let i = 0; i < a.count; i++)
        for (let c = 0; c < size; c++) {
          let v = read(data, (a.byteOffset ?? 0) + i * stride + c * Type.BYTES_PER_ELEMENT);
          if (!integer && a.normalized && max) v = Math.max(v / max, -1);
          out[i * size + c] = v;
        }
    }
    if (a.sparse) {
      const s = a.sparse;
      const idx = new DataView(viewBytes(s.indices.bufferView).buffer, viewBytes(s.indices.bufferView).byteOffset);
      const vals = new DataView(viewBytes(s.values.bufferView).buffer, viewBytes(s.values.bufferView).byteOffset);
      const readIndex = reader(s.indices.componentType),
        readValue = reader(a.componentType);
      for (let i = 0; i < s.count; i++) {
        const at = readIndex(idx, (s.indices.byteOffset ?? 0) + i * TYPES[s.indices.componentType][0].BYTES_PER_ELEMENT);
        for (let c = 0; c < size; c++) {
          let v = readValue(vals, (s.values.byteOffset ?? 0) + (i * size + c) * Type.BYTES_PER_ELEMENT);
          if (!integer && a.normalized && max) v = Math.max(v / max, -1);
          out[at * size + c] = v;
        }
      }
    }
    cache.set(key, out);
    return out;
  }
  const floats = (/** @type {number | undefined} */ i) => (i === undefined ? null : /** @type {Float32Array} */ (accessor(i)));

  const meshes = (json.meshes ?? []).map((/** @type {any} */ mesh) => ({
    name: mesh.name ?? '',
    weights: mesh.weights ?? [],
    primitives: mesh.primitives
      .filter((/** @type {any} */ p) => (p.mode ?? 4) === 4)
      .map((/** @type {any} */ p) => {
        const position = /** @type {Float32Array} */ (accessor(p.attributes.POSITION));
        const count = position.length / 3;
        let color = floats(p.attributes.COLOR_0);
        if (color && json.accessors[p.attributes.COLOR_0].type === 'VEC3') {
          const rgba = new Float32Array(count * 4);
          for (let i = 0; i < count; i++) rgba.set([color[i * 3], color[i * 3 + 1], color[i * 3 + 2], 1], i * 4);
          color = rgba;
        }
        const indices =
          p.indices === undefined
            ? Uint32Array.from({ length: count }, (_, i) => i)
            : /** @type {Uint32Array} */ (accessor(p.indices, true));
        const joints = p.attributes.JOINTS_0 === undefined ? null : Uint16Array.from(accessor(p.attributes.JOINTS_0, true));
        return {
          position,
          normal: floats(p.attributes.NORMAL),
          uv: floats(p.attributes.TEXCOORD_0),
          color,
          joints,
          weights: floats(p.attributes.WEIGHTS_0),
          // A clothing region per vertex on people (see timberline-people.js).
          region: floats(p.attributes._REGION),
          indices,
          targets: (p.targets ?? []).map((/** @type {any} */ t) => ({
            position: floats(t.POSITION) ?? new Float32Array(count * 3),
            normal: floats(t.NORMAL)
          })),
          material: p.material ?? -1,
          bounds: sphere(position)
        };
      })
  }));
  const nodes = (json.nodes ?? []).map((/** @type {any} */ n) => ({
    name: n.name ?? '',
    children: n.children ?? [],
    parent: -1,
    translation: new Float32Array(n.translation ?? [0, 0, 0]),
    rotation: new Float32Array(n.rotation ?? [0, 0, 0, 1]),
    scale: new Float32Array(n.scale ?? [1, 1, 1]),
    matrix: n.matrix ? new Float32Array(n.matrix) : null,
    mesh: n.mesh ?? -1,
    skin: n.skin ?? -1,
    weights: new Float32Array(n.weights ?? (n.mesh !== undefined ? (json.meshes[n.mesh].weights ?? []) : []))
  }));
  nodes.forEach((/** @type {GltfNode} */ n, /** @type {number} */ i) => n.children.forEach(c => (nodes[c].parent = i)));
  const scene = json.scenes?.[json.scene ?? 0];
  const roots =
    scene?.nodes ??
    nodes.map((/** @type {GltfNode} */ n, /** @type {number} */ i) => (n.parent < 0 ? i : -1)).filter((/** @type {number} */ i) => i >= 0);
  const skins = (json.skins ?? []).map((/** @type {any} */ s) => ({
    joints: s.joints,
    skeleton: s.skeleton ?? -1,
    inverseBind:
      s.inverseBindMatrices === undefined ? identities(s.joints.length) : /** @type {Float32Array} */ (accessor(s.inverseBindMatrices))
  }));
  const animations = (json.animations ?? []).map((/** @type {any} */ a, /** @type {number} */ i) => {
    const channels = a.channels
      .filter((/** @type {any} */ c) => c.target.node !== undefined)
      .map((/** @type {any} */ c) => {
        const sampler = a.samplers[c.sampler];
        return {
          node: c.target.node,
          path: c.target.path,
          times: /** @type {Float32Array} */ (accessor(sampler.input)),
          values: /** @type {Float32Array} */ (accessor(sampler.output)),
          interpolation: sampler.interpolation ?? 'LINEAR'
        };
      });
    const duration = Math.max(0, ...channels.map((/** @type {GltfChannel} */ c) => c.times[c.times.length - 1] ?? 0));
    return { name: a.name ?? 'animation-' + i, duration, channels };
  });
  const materials = (json.materials ?? []).map((/** @type {any} */ m) => {
    const pbr = m.pbrMetallicRoughness ?? {};
    const strength = m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
    return {
      name: m.name ?? '',
      color: pbr.baseColorFactor ?? [1, 1, 1, 1],
      metallic: pbr.metallicFactor ?? 1,
      roughness: pbr.roughnessFactor ?? 1,
      emissive: (m.emissiveFactor ?? [0, 0, 0]).map((/** @type {number} */ v) => v * strength),
      colorTexture: pbr.baseColorTexture?.index ?? -1,
      normalTexture: m.normalTexture?.index ?? -1,
      alpha: m.alphaMode ?? 'OPAQUE'
    };
  });
  const textures = (json.textures ?? []).map((/** @type {any} */ t) => {
    const source = t.extensions?.KHR_texture_basisu?.source ?? t.source;
    const image = json.images?.[source];
    if (!image || image.bufferView === undefined) return { mime: '', bytes: new Uint8Array(0) };
    return { mime: image.mimeType ?? '', bytes: viewBytes(image.bufferView) };
  });
  return { nodes, roots, meshes, skins, animations, materials, textures, extensions: required };
}

/** @param {number} type */
function reader(type) {
  switch (type) {
    case 5120:
      return (/** @type {DataView} */ d, /** @type {number} */ o) => d.getInt8(o);
    case 5121:
      return (/** @type {DataView} */ d, /** @type {number} */ o) => d.getUint8(o);
    case 5122:
      return (/** @type {DataView} */ d, /** @type {number} */ o) => d.getInt16(o, true);
    case 5123:
      return (/** @type {DataView} */ d, /** @type {number} */ o) => d.getUint16(o, true);
    case 5125:
      return (/** @type {DataView} */ d, /** @type {number} */ o) => d.getUint32(o, true);
    default:
      return (/** @type {DataView} */ d, /** @type {number} */ o) => d.getFloat32(o, true);
  }
}

/** @param {number} count */
function identities(count) {
  const out = new Float32Array(count * 16);
  for (let i = 0; i < count; i++) out.set(identity(), i * 16);
  return out;
}

/** A sphere around the points: the centre of their box and the farthest point from it. @param {Float32Array} p */
export function sphere(p) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3)
    for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c], p[i + c]);
      max[c] = Math.max(max[c], p[i + c]);
    }
  const centre = [0, 1, 2].map(c => (min[c] + max[c]) / 2);
  let radius = 0;
  for (let i = 0; i < p.length; i += 3) radius = Math.max(radius, Math.hypot(p[i] - centre[0], p[i + 1] - centre[1], p[i + 2] - centre[2]));
  return /** @type {[number, number, number, number]} */ ([...centre, radius]);
}

// --- Matrices ----------------------------------------------------------------------------------------

export function identity() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

/** a × b into out (which may be a or b). @param {Mat4} out @param {Mat4} a @param {Mat4} b */
export function multiply(out, a, b) {
  multiplyAt(scratch, a, 0, b, 0);
  out.set(scratch);
  return out;
}
/** Reused so drawing animated models makes no garbage. */
const scratch = new Float32Array(16);
/** a (from offset ao) × b (from offset bo) into out, which must not overlap them. */
function multiplyAt(out, a, ao, b, bo, oo = 0) {
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++)
      out[oo + col * 4 + row] =
        a[ao + row] * b[bo + col * 4] +
        a[ao + 4 + row] * b[bo + col * 4 + 1] +
        a[ao + 8 + row] * b[bo + col * 4 + 2] +
        a[ao + 12 + row] * b[bo + col * 4 + 3];
  return out;
}

/** A matrix from translation, rotation (quaternion) and scale. @param {Mat4} out @param {ArrayLike<number>} t @param {ArrayLike<number>} q @param {ArrayLike<number>} s */
export function compose(out, t, q, s) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  const x2 = x + x,
    y2 = y + y,
    z2 = z + z;
  const xx = x * x2,
    xy = x * y2,
    xz = x * z2,
    yy = y * y2,
    yz = y * z2,
    zz = z * z2,
    wx = w * x2,
    wy = w * y2,
    wz = w * z2;
  out[0] = (1 - (yy + zz)) * s[0];
  out[1] = (xy + wz) * s[0];
  out[2] = (xz - wy) * s[0];
  out[3] = 0;
  out[4] = (xy - wz) * s[1];
  out[5] = (1 - (xx + zz)) * s[1];
  out[6] = (yz + wx) * s[1];
  out[7] = 0;
  out[8] = (xz + wy) * s[2];
  out[9] = (yz - wx) * s[2];
  out[10] = (1 - (xx + yy)) * s[2];
  out[11] = 0;
  out[12] = t[0];
  out[13] = t[1];
  out[14] = t[2];
  out[15] = 1;
  return out;
}

/** Each node's matrix in model space, parents before children. @param {GltfModel} model @param {Mat4[]} [out] */
export function worldMatrices(model, out = model.nodes.map(() => identity())) {
  for (const root of model.roots) visit(model, out, root, null);
  return out;
}
const local = new Float32Array(16);
/** @param {GltfModel} model @param {Mat4[]} out @param {number} index @param {Mat4 | null} parent */
function visit(model, out, index, parent) {
  const node = model.nodes[index];
  if (node.matrix) local.set(node.matrix);
  else compose(local, node.translation, node.rotation, node.scale);
  if (parent) multiplyAt(out[index], parent, 0, local, 0);
  else out[index].set(local);
  for (const child of node.children) visit(model, out, child, out[index]);
}

/** Finds nodes by name, such as wheel-fl or steering-wheel. @param {GltfModel} model @param {string} name */
export const findNode = (model, name) => model.nodes.findIndex(n => n.name === name);

// --- Skinning and morphing -------------------------------------------------------------------------------

/**
 * Joint matrices for a skin: joint world × inverse bind, relative to the skinned node.
 * @param {GltfModel} model
 * @param {number} skinIndex
 * @param {Mat4[]} world from worldMatrices
 * @param {Float32Array} [out]
 */
export function jointMatrices(model, skinIndex, world, out) {
  const skin = model.skins[skinIndex];
  const result = out ?? new Float32Array(skin.joints.length * 16);
  for (let i = 0; i < skin.joints.length; i++) multiplyAt(result, world[skin.joints[i]], 0, skin.inverseBind, i * 16, i * 16);
  return result;
}

/**
 * Applies morph target weights, then the skin, to a primitive's positions and normals.
 * @param {GltfPrimitive} primitive
 * @param {ArrayLike<number>} weights morph weights (may be empty)
 * @param {Float32Array | null} joints from jointMatrices, or null for no skin
 * @param {{ position: Float32Array, normal: Float32Array | null }} [out]
 */
export function deform(primitive, weights, joints, out) {
  const count = primitive.position.length / 3;
  const position = out?.position ?? new Float32Array(count * 3);
  const normal = primitive.normal ? (out?.normal ?? new Float32Array(count * 3)) : null;
  position.set(primitive.position);
  if (normal && primitive.normal) normal.set(primitive.normal);
  for (let t = 0; t < primitive.targets.length; t++) {
    const target = primitive.targets[t];
    const w = weights[t] ?? 0;
    if (!w) continue;
    for (let i = 0; i < position.length; i++) position[i] += target.position[i] * w;
    if (normal && target.normal) for (let i = 0; i < normal.length; i++) normal[i] += target.normal[i] * w;
  }
  if (joints && primitive.joints && primitive.weights) {
    for (let v = 0; v < count; v++) {
      let p0 = 0,
        p1 = 0,
        p2 = 0,
        n0 = 0,
        n1 = 0,
        n2 = 0;
      const x = position[v * 3],
        y = position[v * 3 + 1],
        z = position[v * 3 + 2];
      const nx = normal ? normal[v * 3] : 0,
        ny = normal ? normal[v * 3 + 1] : 0,
        nz = normal ? normal[v * 3 + 2] : 0;
      for (let k = 0; k < 4; k++) {
        const w = primitive.weights[v * 4 + k];
        if (!w) continue;
        const m = primitive.joints[v * 4 + k] * 16;
        p0 += w * (joints[m] * x + joints[m + 4] * y + joints[m + 8] * z + joints[m + 12]);
        p1 += w * (joints[m + 1] * x + joints[m + 5] * y + joints[m + 9] * z + joints[m + 13]);
        p2 += w * (joints[m + 2] * x + joints[m + 6] * y + joints[m + 10] * z + joints[m + 14]);
        n0 += w * (joints[m] * nx + joints[m + 4] * ny + joints[m + 8] * nz);
        n1 += w * (joints[m + 1] * nx + joints[m + 5] * ny + joints[m + 9] * nz);
        n2 += w * (joints[m + 2] * nx + joints[m + 6] * ny + joints[m + 10] * nz);
      }
      position[v * 3] = p0;
      position[v * 3 + 1] = p1;
      position[v * 3 + 2] = p2;
      if (normal) {
        const length = Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2) || 1;
        normal[v * 3] = n0 / length;
        normal[v * 3 + 1] = n1 / length;
        normal[v * 3 + 2] = n2 / length;
      }
    }
  }
  return { position, normal };
}
