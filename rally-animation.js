// @ts-check
// Animation for glTF models: samples clips (linear, step and cubic-spline keys), and mixes them in layers with
// crossfades, additive layers (such as breathing or bracing on top of any clip) and per-bone masks (such as arms
// that steer while the body does something else). The result is written into the model's nodes.

/** @typedef {import('./rally-gltf.js').GltfModel} GltfModel */
/** @typedef {import('./rally-gltf.js').GltfChannel} GltfChannel */
/** @typedef {{ translation?: Float32Array, rotation?: Float32Array, scale?: Float32Array, weights?: Float32Array }} NodePose */
/** @typedef {Map<number, NodePose>} Pose */

/**
 * The index of the last key at or before `time`, by binary search.
 * @param {Float32Array} times
 * @param {number} time
 */
function keyBefore(times, time) {
  let low = 0,
    high = times.length - 1;
  if (time <= times[0]) return 0;
  if (time >= times[high]) return high;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (times[mid] <= time) low = mid;
    else high = mid;
  }
  return low;
}

/** Spherical interpolation of two unit quaternions into out. @param {Float32Array} out @param {ArrayLike<number>} a @param {ArrayLike<number>} b @param {number} t */
export function slerp(out, a, b, t) {
  let bx = b[0],
    by = b[1],
    bz = b[2],
    bw = b[3];
  let cos = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (cos < 0) {
    cos = -cos;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let wa = 1 - t,
    wb = t;
  if (cos < 0.9995) {
    const angle = Math.acos(cos),
      sin = Math.sin(angle);
    wa = Math.sin((1 - t) * angle) / sin;
    wb = Math.sin(t * angle) / sin;
  }
  out[0] = a[0] * wa + bx * wb;
  out[1] = a[1] * wa + by * wb;
  out[2] = a[2] * wa + bz * wb;
  out[3] = a[3] * wa + bw * wb;
  return normalise(out);
}

/** @param {Float32Array} q */
function normalise(q) {
  const length = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) || 1;
  for (let i = 0; i < 4; i++) q[i] /= length;
  return q;
}

/**
 * The value of one channel at a time.
 * @param {GltfChannel} channel
 * @param {number} time seconds
 * @param {Float32Array} out
 */
/** Where a key's value starts. @param {number} key @param {number} _part @param {number} size */
const atLinear = (key, _part, size) => key * size;
/** @param {number} key @param {number} part 0 in-tangent, 1 value, 2 out-tangent @param {number} size */
const atCubic = (key, part, size) => (key * 3 + part) * size;
const keyA = new Float32Array(4),
  keyB = new Float32Array(4);
export function sampleChannel(channel, time, out) {
  const { times, values, interpolation, path } = channel;
  const size = out.length;
  const i = keyBefore(times, time);
  const cubic = interpolation === 'CUBICSPLINE';
  // Cubic-spline keys store in-tangent, value, out-tangent. (A function, not a closure, so sampling makes no garbage.)
  const at = cubic ? atCubic : atLinear;
  if (i >= times.length - 1 || interpolation === 'STEP' || time <= times[0]) {
    for (let c = 0; c < size; c++) out[c] = values[at(i, 1, size) + c];
    return path === 'rotation' ? normalise(out) : out;
  }
  const dt = times[i + 1] - times[i];
  const t = (time - times[i]) / dt;
  if (cubic) {
    const t2 = t * t,
      t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1,
      h10 = t3 - 2 * t2 + t,
      h01 = -2 * t3 + 3 * t2,
      h11 = t3 - t2;
    for (let c = 0; c < size; c++)
      out[c] =
        h00 * values[at(i, 1, size) + c] +
        h10 * dt * values[at(i, 2, size) + c] +
        h01 * values[at(i + 1, 1, size) + c] +
        h11 * dt * values[at(i + 1, 0, size) + c];
    return path === 'rotation' ? normalise(out) : out;
  }
  if (path === 'rotation') {
    // Copied out rather than viewed with subarray, so sampling makes no garbage.
    const a = at(i, 1, size),
      b = at(i + 1, 1, size);
    for (let c = 0; c < 4; c++) {
      keyA[c] = values[a + c];
      keyB[c] = values[b + c];
    }
    return slerp(out, keyA, keyB, t);
  }
  for (let c = 0; c < size; c++) out[c] = values[at(i, 1, size) + c] * (1 - t) + values[at(i + 1, 1, size) + c] * t;
  return out;
}

/**
 * A clip's pose at a time.
 * @param {GltfModel} model
 * @param {number} clip index into model.animations
 * @param {number} time
 * @param {Pose} [pose]
 * @returns {Pose}
 */
export function sampleClip(model, clip, time, pose = new Map()) {
  for (const channel of model.animations[clip].channels) {
    let node = pose.get(channel.node);
    if (!node) pose.set(channel.node, (node = {}));
    const size = channel.path === 'rotation' ? 4 : channel.path === 'weights' ? model.nodes[channel.node].weights.length || 1 : 3;
    const out = (node[channel.path] ??= new Float32Array(size));
    sampleChannel(channel, time, out);
  }
  return pose;
}

/** Each node's resting pose, as the file gives it. @param {GltfModel} model */
export function restPose(model) {
  /** @type {Pose} */
  const pose = new Map();
  model.nodes.forEach((node, i) =>
    pose.set(i, {
      translation: node.translation.slice(),
      rotation: node.rotation.slice(),
      scale: node.scale.slice(),
      weights: node.weights.slice()
    })
  );
  return pose;
}

/**
 * @typedef {object} Layer
 * @property {number} clip
 * @property {number} time
 * @property {number} speed
 * @property {boolean} loop
 * @property {number} weight current weight, eased towards target
 * @property {number} target
 * @property {number} fade seconds to reach the target weight
 * @property {'blend' | 'additive'} mode
 * @property {Set<number> | null} mask only these nodes are affected; null for all
 * @property {Pose | null} reference for additive layers: the clip's first frame, which adds nothing
 * @property {Pose} [sample] the clip's pose at its time, refilled every update
 */

/**
 * Plays clips on a model and writes the mixed pose into its nodes.
 * @param {GltfModel} model
 */
export function createMixer(model) {
  const rest = restPose(model);
  /** @type {Layer[]} */
  const order = [];
  /** @type {Map<number, number>} */
  const total = new Map();
  /** A copy of the rotation being blended, reused. */
  const held = new Float32Array(4);
  /** @type {Layer[]} */
  const layers = [];
  const byName = (/** @type {string | number} */ clip) => {
    const index = typeof clip === 'number' ? clip : model.animations.findIndex(a => a.name === clip);
    if (index < 0 || index >= model.animations.length) throw new Error('No animation named ' + clip);
    return index;
  };
  /** Nodes under (and including) the named bones, for masks. @param {string[]} names */
  function branch(names) {
    const set = new Set();
    const add = (/** @type {number} */ i) => {
      set.add(i);
      model.nodes[i].children.forEach(add);
    };
    for (const name of names) {
      const i = model.nodes.findIndex(n => n.name === name);
      if (i >= 0) add(i);
    }
    return set;
  }
  /**
   * Starts a clip. Base clips crossfade: every other blend layer without a mask fades out over the same time.
   * @param {string | number} clip
   * @param {{ fade?: number, weight?: number, loop?: boolean, speed?: number, additive?: boolean, bones?: string[], time?: number }} [options]
   */
  function play(clip, { fade = 0.25, weight = 1, loop = true, speed = 1, additive = false, bones, time = 0 } = {}) {
    const index = byName(clip);
    const mask = bones ? branch(bones) : null;
    if (!additive && !mask)
      for (const layer of layers)
        if (layer.mode === 'blend' && !layer.mask && layer.clip !== index) Object.assign(layer, { target: 0, fade });
    let layer = layers.find(
      l => l.clip === index && l.mode === (additive ? 'additive' : 'blend') && String(l.mask && [...l.mask]) === String(mask && [...mask])
    );
    if (!layer) {
      layer = {
        clip: index,
        time,
        speed,
        loop,
        weight: fade > 0 ? 0 : weight,
        target: weight,
        fade,
        mode: additive ? 'additive' : 'blend',
        mask,
        reference: additive ? sampleClip(model, index, 0) : null
      };
      layers.push(layer);
    } else Object.assign(layer, { target: weight, fade, speed, loop });
    return layer;
  }
  /** Fades a clip out. @param {string | number} clip @param {number} [fade] */
  function stop(clip, fade = 0.25) {
    const index = byName(clip);
    for (const layer of layers) if (layer.clip === index) Object.assign(layer, { target: 0, fade });
  }
  /** Moves time on, mixes the layers and writes the pose into the model's nodes. @param {number} dt seconds */
  function update(dt) {
    for (const layer of layers) {
      const duration = model.animations[layer.clip].duration || 1;
      layer.time += dt * layer.speed;
      if (layer.loop) layer.time = ((layer.time % duration) + duration) % duration;
      else layer.time = Math.min(layer.time, duration);
      const step = layer.fade > 0 ? dt / layer.fade : 1;
      layer.weight += Math.max(-step, Math.min(step, layer.target - layer.weight));
    }
    for (let i = layers.length - 1; i >= 0; i--) if (layers[i].target === 0 && layers[i].weight <= 0) layers.splice(i, 1);
    // Start from rest; blend layers lerp towards their pose by their weight, in order; additive layers add on top.
    const nodes = model.nodes;
    rest.forEach((pose, i) => {
      const n = nodes[i];
      if (pose.translation) n.translation.set(pose.translation);
      if (pose.rotation) n.rotation.set(pose.rotation);
      if (pose.scale) n.scale.set(pose.scale);
      if (pose.weights) n.weights.set(pose.weights);
    });
    // Unmasked base layers first, as a weighted average, so a crossfade never dips towards the rest pose. Where their
    // weights add up to less than 1, the rest pose makes up the difference. Masked overrides and additive layers follow.
    // Both reused between updates, so mixing makes no garbage.
    order.length = 0;
    for (const layer of layers) order.push(layer);
    order.sort(byRank);
    total.clear();
    let baseDone = false;
    for (const layer of order) {
      if (!baseDone && rank(layer) > 0) {
        settle(total);
        baseDone = true;
      }
      if (layer.weight <= 0) continue;
      // Each layer keeps its sampled pose and refills it, so playing clips makes no garbage.
      const sample = sampleClip(model, layer.clip, layer.time, (layer.sample ??= new Map()));
      sample.forEach((pose, i) => {
        if (layer.mask && !layer.mask.has(i)) return;
        const n = nodes[i];
        let w = layer.weight;
        if (rank(layer) === 0) {
          const sum = (total.get(i) ?? 0) + w;
          total.set(i, sum);
          w = w / sum;
        }
        if (layer.mode === 'blend') {
          if (pose.translation) lerp(n.translation, pose.translation, w);
          if (pose.scale) lerp(n.scale, pose.scale, w);
          if (pose.weights) lerp(n.weights, pose.weights, w);
          if (pose.rotation) slerp(n.rotation, (held.set(n.rotation), held), pose.rotation, w);
        } else {
          const base = layer.reference?.get(i);
          if (pose.translation && base?.translation)
            for (let c = 0; c < 3; c++) n.translation[c] += (pose.translation[c] - base.translation[c]) * w;
          if (pose.weights && base?.weights)
            for (let c = 0; c < n.weights.length; c++) n.weights[c] += (pose.weights[c] - base.weights[c]) * w;
          if (pose.rotation && base?.rotation) {
            // delta = pose × inverse(base), scaled by weight, then applied before the current rotation.
            const delta = multiplyQuat(new Float32Array(4), pose.rotation, conjugate(base.rotation));
            const scaled = slerp(new Float32Array(4), [0, 0, 0, 1], delta, w);
            n.rotation.set(multiplyQuat(new Float32Array(4), scaled, n.rotation));
          }
        }
      });
    }
    if (!baseDone) settle(total);
  }
  /** Blends nodes whose base weights add up to less than 1 back towards rest. @param {Map<number, number>} total */
  function settle(total) {
    total.forEach((sum, i) => {
      if (sum >= 1) return;
      const n = model.nodes[i],
        r = /** @type {NodePose} */ (rest.get(i));
      if (r.translation) lerpFrom(n.translation, r.translation, sum);
      if (r.scale) lerpFrom(n.scale, r.scale, sum);
      if (r.weights) lerpFrom(n.weights, r.weights, sum);
      if (r.rotation) slerp(n.rotation, r.rotation, (held.set(n.rotation), held), sum);
    });
  }
  return {
    play,
    stop,
    update,
    get layers() {
      return layers;
    }
  };
}

/** @param {Layer} layer */
const rank = layer => (layer.mode === 'additive' ? 2 : layer.mask ? 1 : 0);
/** @param {Layer} a @param {Layer} b */
const byRank = (a, b) => rank(a) - rank(b);

/** @param {Float32Array} out @param {Float32Array} to @param {number} t */
function lerp(out, to, t) {
  for (let i = 0; i < out.length; i++) out[i] += (to[i] - out[i]) * t;
}

/** out = from + (out − from) × t @param {Float32Array} out @param {Float32Array} from @param {number} t */
function lerpFrom(out, from, t) {
  for (let i = 0; i < out.length; i++) out[i] = from[i] + (out[i] - from[i]) * t;
}

/** @param {ArrayLike<number>} q */
const conjugate = q => [-q[0], -q[1], -q[2], q[3]];

/** @param {Float32Array} out @param {ArrayLike<number>} a @param {ArrayLike<number>} b */
export function multiplyQuat(out, a, b) {
  const [ax, ay, az, aw] = [a[0], a[1], a[2], a[3]],
    [bx, by, bz, bw] = [b[0], b[1], b[2], b[3]];
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}
