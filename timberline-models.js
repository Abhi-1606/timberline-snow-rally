// glTF models in the game's own renderer. A model listed in assets/manifest.js is loaded with its LODs and drawn
// with the renderer's draw(); anything without a model, or whose model fails to load, keeps its procedural mesh.
// Meshes shared between several copies are uploaded once. Skinned and morphed parts are deformed on the CPU into a
// buffer of their own for each copy. Textures are read but drawn as their material's colour until the PBR shader.
import { readGLB, worldMatrices, jointMatrices, deform, findNode, identity } from './rally-gltf.js';
import { createMixer } from './rally-animation.js';
import { rallyLog } from './rally-log.js';

/** Distances (in metres) at which a model switches to LOD 1 and LOD 2, for a model 1 m across. */
const LOD_STEPS = [18, 55];

/**
 * @param {{ gl: WebGLRenderingContext, mesh: (data: Float32Array, dynamic?: boolean) => any, upload3: (data: Float32Array) => WebGLBuffer,
 *   upload: (net: any, data: Float32Array) => void, draw: (net: any, position: number[], right: number[], up: number[], forward: number[], opacity?: number) => void,
 *   release: (net: any) => void }} engine
 */
export function createModels(engine) {
  /** @type {Map<string, { lods: any[], radius: number } | 'loading' | 'failed'>} */
  const library = new Map();
  let decoder = null;
  const meshopt = async () => {
    if (!decoder) decoder = (await import('./lib/meshopt-decoder.mjs')).MeshoptDecoder;
    return decoder;
  };

  /** Turns one model's primitives into the renderer's interleaved triangles (position, colour) and normals. */
  function prepare(model) {
    return model.meshes.map(mesh =>
      mesh.primitives.map(p => {
        const material = model.materials[p.material];
        const base = material?.color ?? [1, 1, 1, 1];
        const glow = material?.emissive ?? [0, 0, 0];
        const count = p.indices.length;
        const colours = new Float32Array(count * 3);
        const kind = surfaceClass(material);
        for (let i = 0; i < count; i++) {
          const v = p.indices[i];
          for (let c = 0; c < 3; c++) colours[i * 3 + c] = Math.min(1, base[c] * (p.color ? p.color[v * 4 + c] : 1) + glow[c]);
          // The car shader reads a surface class packed above the red channel's 0–1 range.
          colours[i * 3] += 2 * kind;
        }
        const dynamic = p.targets.length > 0 || Boolean(p.joints);
        /** @type {any} */
        const part = { primitive: p, colours, dynamic, net: null, normals: null };
        if (dynamic) {
          // Deformed parts are drawn indexed: each frame uploads their vertices once, not once per triangle corner.
          const vertices = p.position.length / 3;
          part.vertexColours = new Float32Array(vertices * 3);
          for (let v = 0; v < vertices; v++) {
            for (let c = 0; c < 3; c++) part.vertexColours[v * 3 + c] = Math.min(1, base[c] * (p.color ? p.color[v * 4 + c] : 1) + glow[c]);
            part.vertexColours[v * 3] += 2 * kind;
          }
          const gl = engine.gl,
            big = vertices > 65535;
          if (big) gl.getExtension('OES_element_index_uint');
          part.index = { buffer: gl.createBuffer(), count: p.indices.length, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.index.buffer);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? Uint32Array.from(p.indices) : Uint16Array.from(p.indices), gl.STATIC_DRAW);
        } else {
          const { data, normals } = flatten(p.position, p.normal, p.indices, colours);
          part.net = engine.mesh(data);
          if (normals) part.net.normalBuffer = engine.upload3(normals);
        }
        return part;
      })
    );
  }

  /**
   * Loads a model and its LODs. Resolves to true when it can be drawn.
   * @param {string} id
   * @param {string[]} urls LOD 0 first
   */
  async function load(id, urls) {
    if (library.has(id)) return library.get(id) !== 'failed';
    library.set(id, 'loading');
    try {
      const lods = [];
      for (const url of urls) {
        const model = await readGLB(await readFile(url), { meshopt: await meshopt() });
        lods.push({ model, parts: prepare(model) });
      }
      const radius = Math.max(
        0.5,
        ...lods[0].model.meshes.flatMap(m => m.primitives.map(p => Math.hypot(...p.bounds.slice(0, 3)) + p.bounds[3]))
      );
      library.set(id, { lods, radius });
      return true;
    } catch (error) {
      rallyLog.quiet('model ' + id, error);
      library.set(id, 'failed');
      return false;
    }
  }

  /** Adds a model that is already in memory, such as one made by a test. @param {string} id @param {ArrayBuffer[]} files */
  async function add(id, files) {
    const lods = [];
    for (const file of files) {
      const model = await readGLB(file, { meshopt: await meshopt() });
      lods.push({ model, parts: prepare(model) });
    }
    const radius = Math.max(
      0.5,
      ...lods[0].model.meshes.flatMap(m => m.primitives.map(p => Math.hypot(...p.bounds.slice(0, 3)) + p.bounds[3]))
    );
    library.set(id, { lods, radius });
  }

  /** Loads every model listed in assets/manifest.js. Missing files leave their procedural meshes in place. */
  async function loadManifest(manifest, base) {
    const jobs = [];
    for (const [id, entry] of Object.entries(manifest?.assets ?? {}))
      if (entry.type === 'model')
        jobs.push(
          load(
            id,
            entry.outputs.map(o => new URL('assets/' + o.file, base).href)
          )
        );
    return Promise.all(jobs);
  }

  const ready = id => {
    const entry = library.get(id);
    return typeof entry === 'object' ? entry : null;
  };

  /**
   * One copy of a model in the world, with its own pose, animation and deformed buffers.
   * `shared` copies deform into scratch buffers shared by every copy of the model (they are drawn at once, so one
   * buffer serves them all); `recolour` gives a copy its own colours for a part (people's clothes); `hidden` skips
   * meshes whose name matches (hair under a hat).
   * @param {string} id
   * @param {{ shared?: boolean, recolour?: (primitive: any, part: string) => Float32Array, hidden?: RegExp | null }} [options]
   */
  function instance(id, { shared = false, recolour, hidden = null } = {}) {
    const entry = ready(id);
    if (!entry) return null;
    const copies = entry.lods.map(({ model }) => cloneNodes(model));
    const mixers = copies.map(model => (model.animations.length ? createMixer(model) : null));
    const buffers = shared ? (entry.scratch ??= new Map()) : new Map();
    return {
      shared,
      recolour,
      hidden,
      id,
      radius: entry.radius,
      /** Nodes of LOD 0, to turn wheels or open doors; the same changes are copied to the other LODs. */
      node: name => {
        const i = findNode(copies[0], name);
        return i < 0 ? null : copies[0].nodes[i];
      },
      play: (clip, options) => mixers.forEach(m => m?.play(clip, options)),
      stop: (clip, fade) => mixers.forEach(m => m?.stop(clip, fade)),
      update: dt => mixers.forEach(m => m?.update(dt)),
      copies,
      mixers,
      buffers,
      entry
    };
  }

  /** Which LOD to draw at a distance. @param {number} radius @param {number} distance @param {number} [bias] */
  const lodFor = (radius, distance, bias = 1) => {
    const d = distance / Math.max(0.5, radius * 2) / bias;
    return d < LOD_STEPS[0] ? 0 : d < LOD_STEPS[1] ? 1 : 2;
  };

  /**
   * Draws a copy at a place and orientation. Returns false when it was culled.
   * @param {ReturnType<typeof instance>} copy
   * @param {number[]} position @param {number[]} right @param {number[]} up @param {number[]} forward
   * @param {{ distance?: number, visible?: (centre: number[], radius: number) => boolean, opacity?: number, bias?: number }} [options]
   */
  function drawInstance(copy, position, right, up, forward, { distance = 0, visible, opacity = 1, bias = 1 } = {}) {
    if (!copy) return false;
    if (visible && !visible(position, copy.radius)) return false;
    // glTF is right-handed with +X on the model's left; the renderer's basis (right, up, forward) is left-handed.
    // Mapping +X to the left keeps a model unmirrored: a car's front-left wheel on its left.
    const left = flipped;
    left[0] = -right[0];
    left[1] = -right[1];
    left[2] = -right[2];
    right = left;
    const level = Math.min(copy.entry.lods.length - 1, lodFor(copy.radius, distance, bias));
    const model = copy.copies[level];
    if (level > 0) syncPose(copy.copies[0], model);
    const { parts } = copy.entry.lods[level];
    // Matrices are kept with the copy and reused, so drawing makes no garbage.
    const held = (copy.matrices ??= []);
    const world = worldMatrices(model, (held[level] ??= model.nodes.map(() => identity())));
    for (let n = 0; n < model.nodes.length; n++) {
      const node = model.nodes[n];
      if (node.mesh < 0) continue;
      const jointsOut =
        node.skin >= 0
          ? ((held.joints ??= [])[level * 16 + node.skin] ??= new Float32Array(model.skins[node.skin].joints.length * 16))
          : null;
      const joints = jointsOut ? jointMatrices(model, node.skin, world, jointsOut) : null;
      // A skinned mesh is placed by its joints, not by its own node.
      const m = joints ? IDENTITY : world[n];
      const origin = add3(axes[0], position, right, up, forward, m[12], m[13], m[14]);
      const r = add3(axes[1], ZERO, right, up, forward, m[0], m[1], m[2]);
      const u = add3(axes[2], ZERO, right, up, forward, m[4], m[5], m[6]);
      const f = add3(axes[3], ZERO, right, up, forward, m[8], m[9], m[10]);
      if (copy.hidden?.test(model.meshes[node.mesh].name)) continue;
      const list = parts[node.mesh];
      for (let p = 0; p < list.length; p++) {
        const part = list[p];
        let net = part.net;
        if (part.dynamic) {
          const key = ((part.slots ??= [])[n] ??= level + ':' + n + ':' + p);
          let held = copy.buffers.get(key);
          const shape = deform(part.primitive, node.weights, joints, held?.shape);
          const colours = copy.recolour
            ? copy.recolour(part.primitive, (part.key ??= level + ':' + node.mesh + ':' + p))
            : part.vertexColours;
          const data = interleave(shape.position, colours, held?.data);
          const normals = shape.normal;
          if (!held) {
            held = holder(shape, data, part, copy.shared ? RING : 1);
            copy.buffers.set(key, held);
          } else {
            // Shared copies take turns through a ring of buffers: refilling the one a copy drew from a moment ago
            // makes the browser wait for the graphics card to finish with it.
            // A ring smaller than twice the copies drawn in a frame wraps onto buffers still in flight, so it grows.
            if (held.frame !== frameCount) {
              held.frame = frameCount;
              held.used = 0;
            }
            if (copy.shared && ++held.used * 2 > held.nets.length && held.nets.length < RING_MAX)
              held.nets.splice(held.next + 1, 0, spare(held, part));
            held.next = (held.next + 1) % held.nets.length;
            engine.upload(held.nets[held.next], data);
            if (normals) {
              engine.gl.bindBuffer(engine.gl.ARRAY_BUFFER, held.nets[held.next].normalBuffer);
              engine.gl.bufferSubData(engine.gl.ARRAY_BUFFER, 0, normals);
            }
          }
          net = held.nets[held.next];
        }
        engine.draw(net, origin, r, u, f, opacity);
      }
    }
    return true;
  }

  /**
   * Makes the scratch buffers that shared copies of a model deform into, for every LOD, so they exist from the start
   * rather than appearing one by one as copies come into view.
   * @param {string} id
   */
  function warm(id) {
    const entry = ready(id);
    if (!entry) return;
    const buffers = (entry.scratch ??= new Map());
    entry.lods.forEach(({ model, parts }, level) =>
      model.nodes.forEach((node, n) => {
        if (node.mesh < 0) return;
        parts[node.mesh].forEach((part, p) => {
          if (!part.dynamic) return;
          const key = ((part.slots ??= [])[n] ??= level + ':' + n + ':' + p);
          if (buffers.has(key)) return;
          const shape = deform(part.primitive, node.weights, null);
          buffers.set(key, holder(shape, interleave(shape.position, part.vertexColours), part, RING));
        });
      })
    );
  }

  /**
   * Deformed arrays and the buffers they are uploaded to.
   * @param {{ position: Float32Array, normal: Float32Array | null }} shape
   * @param {Float32Array} data
   * @param {any} part
   * @param {number} count how many buffers take turns
   */
  function holder(shape, data, part, count) {
    const held = { shape, data, nets: [], next: 0, frame: -1, used: 0 };
    for (let i = 0; i < count; i++) held.nets.push(spare(held, part));
    return held;
  }
  /** One more buffer for a holder's ring. */
  function spare(held, part) {
    const net = engine.mesh(held.data, true);
    net.index = part.index;
    if (held.shape.normal) net.normalBuffer = engine.upload3(held.shape.normal);
    return net;
  }
  let frameCount = 0;

  /** Frees one copy's deformed buffers (shared buffers stay with their model). */
  function dispose(copy) {
    if (!copy || copy.shared) return;
    copy.buffers.forEach(held => held.nets.forEach(net => engine.release(net)));
    copy?.buffers.clear();
  }

  return {
    load,
    add,
    loadManifest,
    ready,
    instance,
    drawInstance,
    dispose,
    warm,
    lodFor,
    /** Call once per drawn frame, so shared rings know how many copies one frame draws. */
    nextFrame: () => frameCount++,
    has: id => Boolean(ready(id)),
    /** Whether a model is still being read. */
    loading: id => library.get(id) === 'loading'
  };
}

/**
 * A shipped file's bytes. Pages opened from disk (the built dist/index.html) cannot fetch, so there the build's
 * script copy of the file (vite.config.mjs) is loaded instead.
 * @param {string} url
 * @returns {Promise<ArrayBuffer>}
 */
export async function readFile(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(response.status + ' for ' + url);
    return await response.arrayBuffer();
  } catch (error) {
    if (typeof location === 'undefined' || location.protocol !== 'file:') throw error;
    const files = /** @type {any} */ (globalThis.timberlineFiles ??= {});
    const key = url.slice(url.lastIndexOf('/assets/') + 1);
    if (!files[key])
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = url + '.js';
        script.onload = resolve;
        script.onerror = () => reject(error);
        document.head.append(script);
      });
    const text = files[key];
    if (!text) throw error;
    delete files[key];
    // Counted, so a test can tell that files really came from their scripts.
    /** @type {any} */ (globalThis).timberlineFilesRead = /** @type {any} */ (globalThis.timberlineFilesRead ?? 0) + 1;
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }
}

/**
 * The renderer's surface class for a glTF material: 1 glass, 2 rough (tyres, plastic), 3 metal, 4 paint with clear coat,
 * 5 lamp. The car shader chooses roughness, coat and glow from it.
 */
export function surfaceClass(material) {
  if (!material) return 4;
  if (material.alpha === 'BLEND' || /glass|window|screen/i.test(material.name)) return 1;
  if (Math.max(...material.emissive) > 0.05 || /lamp|light/i.test(material.name)) return 5;
  if (material.metallic > 0.5) return 3;
  if (material.roughness > 0.7) return 2;
  return 4;
}

/** origin + right·x + up·y + forward·z, into out. @returns {number[]} */
function add3(out, origin, right, up, forward, x, y, z) {
  for (let c = 0; c < 3; c++) out[c] = origin[c] + right[c] * x + up[c] * y + forward[c] * z;
  return out;
}
// Scratch for drawInstance, which draws each part straight away, so one set serves every copy.
const flipped = [0, 0, 0],
  ZERO = [0, 0, 0],
  IDENTITY = identity(),
  axes = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0]
  ];

/** Positions and per-vertex colours into the renderer's interleaved layout (indexed drawing). */
/** Buffers that shared copies of a model take turns to deform into. */
const RING = 8,
  RING_MAX = 48;

export function interleave(position, colours, data) {
  const count = position.length / 3;
  const out = data ?? new Float32Array(count * 6);
  for (let v = 0; v < count; v++) {
    out[v * 6] = position[v * 3];
    out[v * 6 + 1] = position[v * 3 + 1];
    out[v * 6 + 2] = position[v * 3 + 2];
    out[v * 6 + 3] = colours[v * 3];
    out[v * 6 + 4] = colours[v * 3 + 1];
    out[v * 6 + 5] = colours[v * 3 + 2];
  }
  return out;
}

/** Indexed triangles into the renderer's interleaved non-indexed layout. */
export function flatten(position, normal, indices, colours, data, normals) {
  const count = indices.length;
  const out = data ?? new Float32Array(count * 6);
  const outNormals = normal ? (normals ?? new Float32Array(count * 3)) : null;
  for (let i = 0; i < count; i++) {
    const v = indices[i];
    out[i * 6] = position[v * 3];
    out[i * 6 + 1] = position[v * 3 + 1];
    out[i * 6 + 2] = position[v * 3 + 2];
    out[i * 6 + 3] = colours[i * 3];
    out[i * 6 + 4] = colours[i * 3 + 1];
    out[i * 6 + 5] = colours[i * 3 + 2];
    if (outNormals) {
      outNormals[i * 3] = normal[v * 3];
      outNormals[i * 3 + 1] = normal[v * 3 + 1];
      outNormals[i * 3 + 2] = normal[v * 3 + 2];
    }
  }
  return { data: out, normals: outNormals };
}

/** A model whose nodes can be posed without changing the shared one. Meshes, skins and clips are shared. */
function cloneNodes(model) {
  return {
    ...model,
    nodes: model.nodes.map(n => ({
      ...n,
      translation: n.translation.slice(),
      rotation: n.rotation.slice(),
      scale: n.scale.slice(),
      weights: n.weights.slice()
    }))
  };
}

/** For each node of a LOD, the index of the node with its name in LOD 0 (or -1). */
const sameNames = new WeakMap();
/** Copies the pose of named nodes from LOD 0 to another LOD, so wheels turn the same at every distance. */
function syncPose(from, to) {
  let map = sameNames.get(to);
  if (!map) sameNames.set(to, (map = to.nodes.map(node => from.nodes.findIndex(n => n.name === node.name))));
  to.nodes.forEach((node, i) => {
    const source = from.nodes[map[i]];
    if (!source) return;
    node.translation.set(source.translation);
    node.rotation.set(source.rotation);
    node.scale.set(source.scale);
    if (source.weights.length === node.weights.length) node.weights.set(source.weights);
  });
}
