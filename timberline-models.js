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
        const part = { primitive: p, colours, dynamic, net: null, normals: null };
        if (!dynamic) {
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
        const response = await fetch(url);
        if (!response.ok) throw new Error(response.status + ' for ' + url);
        const model = await readGLB(await response.arrayBuffer(), { meshopt: await meshopt() });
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
   * @param {string} id
   */
  function instance(id) {
    const entry = ready(id);
    if (!entry) return null;
    const copies = entry.lods.map(({ model }) => cloneNodes(model));
    const mixers = copies.map(model => (model.animations.length ? createMixer(model) : null));
    const buffers = new Map();
    return {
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
    const level = Math.min(copy.entry.lods.length - 1, lodFor(copy.radius, distance, bias));
    const model = copy.copies[level];
    if (level > 0) syncPose(copy.copies[0], model);
    const { parts } = copy.entry.lods[level];
    const world = worldMatrices(model);
    model.nodes.forEach((node, n) => {
      if (node.mesh < 0) return;
      const joints = node.skin >= 0 ? jointMatrices(model, node.skin, world) : null;
      // A skinned mesh is placed by its joints, not by its own node.
      const m = joints ? identity() : world[n];
      const origin = add3(position, right, up, forward, m[12], m[13], m[14]);
      const r = add3([0, 0, 0], right, up, forward, m[0], m[1], m[2]);
      const u = add3([0, 0, 0], right, up, forward, m[4], m[5], m[6]);
      const f = add3([0, 0, 0], right, up, forward, m[8], m[9], m[10]);
      parts[node.mesh].forEach((part, p) => {
        let net = part.net;
        if (part.dynamic) {
          const key = level + ':' + n + ':' + p;
          let held = copy.buffers.get(key);
          const shape = deform(part.primitive, node.weights, joints, held?.shape);
          const { data, normals } = flatten(shape.position, shape.normal, part.primitive.indices, part.colours, held?.data, held?.normals);
          if (!held) {
            held = { shape, data, normals, net: engine.mesh(data, true) };
            if (normals) held.net.normalBuffer = engine.upload3(normals);
            copy.buffers.set(key, held);
          } else {
            engine.upload(held.net, data);
            if (normals) {
              engine.gl.bindBuffer(engine.gl.ARRAY_BUFFER, held.net.normalBuffer);
              engine.gl.bufferSubData(engine.gl.ARRAY_BUFFER, 0, normals);
            }
          }
          net = held.net;
        }
        engine.draw(net, origin, r, u, f, opacity);
      });
    });
    return true;
  }

  /** Frees one copy's deformed buffers. */
  function dispose(copy) {
    copy?.buffers.forEach(held => engine.release(held.net));
    copy?.buffers.clear();
  }

  return { load, add, loadManifest, ready, instance, drawInstance, dispose, lodFor, has: id => Boolean(ready(id)) };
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

/** origin + right·x + up·y + forward·z @returns {number[]} */
function add3(origin, right, up, forward, x, y, z) {
  return [0, 1, 2].map(c => origin[c] + right[c] * x + up[c] * y + forward[c] * z);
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

/** Copies the pose of named nodes from LOD 0 to another LOD, so wheels turn the same at every distance. */
function syncPose(from, to) {
  to.nodes.forEach(node => {
    const source = from.nodes.find(n => n.name === node.name);
    if (!source) return;
    node.translation.set(source.translation);
    node.rotation.set(source.rotation);
    node.scale.set(source.scale);
    if (source.weights.length === node.weights.length) node.weights.set(source.weights);
  });
}
