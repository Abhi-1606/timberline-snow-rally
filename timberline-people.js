// @ts-check
// People in the world (task 28): spectators, marshals, recovery and rescue crews, tow-truck drivers, drivers and
// co-drivers. Eight characters made with MPFB 2 (CC0 MakeHuman bodies, assets/source/blender/build_people.py) wear
// real clothing meshes for their job: winter jackets, scarves and beanies for spectators, hi-vis jackets and work
// trousers for crews, rally suits and full-face helmets for drivers. Every vertex carries a clothing region, so each
// copy is recoloured to a look from its role and a seed — skin tone, hair, jacket, trousers, boots, gloves, hat or
// helmet, hi-vis trim, scarf, height and build. Each character is one mesh, so a person is one draw call; which
// characters wear a beanie or a scarf is fixed (PERSON_WEARS), and the look's colours follow that.
// Clips come from one shared, retargeted file (people-clips) and are matched to each character's bones by name.
// Without the models the game keeps its procedural figures.

import { identity, worldMatrices } from './rally-gltf.js';
import { sampleClip } from './rally-animation.js';

/** Clothing regions, as tools/people.mjs paints them into the _REGION attribute. */
export const REGION = {
  skin: 0,
  torso: 1,
  sleeves: 2,
  trousers: 3,
  boots: 4,
  gloves: 5,
  hat: 6,
  hair: 7,
  eyes: 8,
  trim: 9,
  collar: 10,
  face: 11,
  head: 12
};
/** _REGION is stored as region / REGION_SCALE so it survives quantisation to a normalised integer. */
export const REGION_SCALE = 16;

/** @typedef {[number, number, number]} RGB */
/** @typedef {'spectator' | 'marshal' | 'recovery' | 'tow' | 'rescue' | 'driver' | 'codriver'} Role */
/**
 * @typedef {object} Look
 * @property {string} key the same key means the same colours
 * @property {'male' | 'female'} base
 * @property {string} model which character (one of PERSON_MODELS) wears the look
 * @property {RGB} skin @property {RGB} hair @property {RGB} torso @property {RGB} sleeves @property {RGB} trousers
 * @property {RGB} boots @property {RGB} gloves @property {RGB} trim @property {RGB} collar
 * @property {RGB | null} hat a beanie or cap's colour, when the character wears one
 * @property {{ colour: RGB, visor: boolean } | null} helmet
 * @property {RGB | null} scarf a spectator's scarf colour, when the character wears one
 * @property {number} height @property {number} width
 */

/** Skin tones from fair to deep, in the renderer's 0–1 colour. */
export const SKIN_TONES = /** @type {RGB[]} */ ([
  [0.97, 0.8, 0.69],
  [0.93, 0.72, 0.58],
  [0.85, 0.62, 0.47],
  [0.73, 0.51, 0.36],
  [0.6, 0.4, 0.27],
  [0.46, 0.3, 0.2],
  [0.34, 0.22, 0.15]
]);
const HAIR = /** @type {RGB[]} */ ([
  [0.07, 0.05, 0.04],
  [0.18, 0.11, 0.07],
  [0.34, 0.22, 0.13],
  [0.62, 0.48, 0.3],
  [0.46, 0.21, 0.1],
  [0.6, 0.6, 0.6]
]);
const JACKETS = /** @type {RGB[]} */ ([
  [0.72, 0.12, 0.1],
  [0.12, 0.16, 0.3],
  [0.14, 0.3, 0.2],
  [0.8, 0.6, 0.15],
  [0.36, 0.2, 0.45],
  [0.1, 0.42, 0.45],
  [0.22, 0.22, 0.24],
  [0.85, 0.4, 0.1],
  [0.35, 0.55, 0.8],
  [0.84, 0.8, 0.68]
]);
const TROUSERS = /** @type {RGB[]} */ ([
  [0.18, 0.24, 0.36],
  [0.08, 0.08, 0.09],
  [0.35, 0.35, 0.37],
  [0.5, 0.44, 0.32],
  [0.1, 0.12, 0.2]
]);
const BOOTS = /** @type {RGB[]} */ ([
  [0.3, 0.2, 0.12],
  [0.07, 0.07, 0.07],
  [0.32, 0.32, 0.33],
  [0.55, 0.4, 0.25]
]);
const HI_VIS = /** @type {RGB} */ ([1, 0.45, 0.05]),
  LIME = /** @type {RGB} */ ([0.78, 0.95, 0.12]),
  SILVER = /** @type {RGB} */ ([0.86, 0.88, 0.9]),
  NAVY = /** @type {RGB} */ ([0.12, 0.15, 0.27]),
  BLACK = /** @type {RGB} */ ([0.07, 0.07, 0.08]),
  WHITE = /** @type {RGB} */ ([0.93, 0.93, 0.92]),
  RESCUE_RED = /** @type {RGB} */ ([0.78, 0.1, 0.08]);

/** The characters, by what they wear: spectators in winter clothes, crews in hi-vis, drivers in rally suits. */
export const PERSON_MODELS = {
  spectator: { male: ['person-male', 'person-male-2'], female: ['person-female', 'person-female-2'] },
  crew: { male: ['person-crew-male'], female: ['person-crew-female'] },
  driver: { male: ['person-driver-male'], female: ['person-driver-female'] }
};
/** What each character has on its head and round its neck: each is one mesh (one draw), so these are part of it. */
export const PERSON_WEARS = /** @type {Record<string, { hat: boolean, scarf: boolean }>} */ ({
  'person-male': { hat: true, scarf: true },
  'person-male-2': { hat: false, scarf: true },
  'person-female': { hat: true, scarf: false },
  'person-female-2': { hat: true, scarf: true },
  'person-crew-male': { hat: true, scarf: false },
  'person-crew-female': { hat: true, scarf: false },
  'person-driver-male': { hat: false, scarf: false },
  'person-driver-female': { hat: false, scarf: false }
});
/** Every character id, for loading. */
export const PERSON_IDS = Object.values(PERSON_MODELS).flatMap(o => [...o.male, ...o.female]);

/** A repeatable 0–1 number from a seed and a salt. */
const pick = (/** @type {number} */ seed, /** @type {number} */ salt) => {
  const x = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** @template T @param {T[]} list @param {number} seed @param {number} salt @returns {T} */
const choose = (list, seed, salt) => list[Math.floor(pick(seed, salt) * list.length)];

/**
 * The look of one person. The same role and seed always give the same look.
 * @param {Role} role
 * @param {number} seed
 * @param {{ suit?: RGB, accent?: RGB }} [team] a crew's colours, for drivers and co-drivers
 * @returns {Look}
 */
export function lookFor(role, seed, team = {}) {
  const jacket = choose(JACKETS, seed, 6);
  /** @type {Look} */
  const look = {
    key: '',
    base: pick(seed, 1) < 0.5 ? 'male' : 'female',
    model: '',
    skin: choose(SKIN_TONES, seed, 2),
    hair: choose(HAIR, seed, 3),
    torso: jacket,
    sleeves: jacket,
    trousers: choose(TROUSERS, seed, 7),
    boots: choose(BOOTS, seed, 8),
    gloves: pick(seed, 9) < 0.5 ? BLACK : jacket,
    trim: jacket,
    collar: pick(seed, 10) < 0.4 ? choose(JACKETS, seed, 11) : jacket,
    hat: pick(seed, 12) < 0.75 ? (pick(seed, 13) < 0.25 ? WHITE : choose(JACKETS, seed, 14)) : null,
    helmet: null,
    scarf: role === 'spectator' && pick(seed, 19) < 0.55 ? choose(JACKETS, seed, 20) : null,
    height: 0.94 + pick(seed, 4) * 0.12,
    width: 0.95 + pick(seed, 5) * 0.15
  };
  if (role === 'spectator' && pick(seed, 15) < 0.3) look.trim = choose(JACKETS, seed, 16);
  if (role === 'marshal')
    Object.assign(look, {
      torso: pick(seed, 17) < 0.6 ? HI_VIS : LIME,
      trim: SILVER,
      sleeves: NAVY,
      trousers: BLACK,
      boots: BLACK,
      hat: HI_VIS,
      gloves: BLACK
    });
  if (role === 'recovery')
    Object.assign(look, {
      torso: HI_VIS,
      sleeves: HI_VIS,
      trim: SILVER,
      collar: NAVY,
      trousers: NAVY,
      boots: BLACK,
      gloves: [0.8, 0.66, 0.24],
      hat: pick(seed, 18) < 0.6 ? NAVY : null
    });
  if (role === 'tow')
    Object.assign(look, { torso: NAVY, sleeves: NAVY, trousers: NAVY, collar: NAVY, trim: LIME, boots: BLACK, gloves: BLACK, hat: NAVY });
  if (role === 'rescue')
    Object.assign(look, {
      torso: RESCUE_RED,
      sleeves: RESCUE_RED,
      trim: [0.95, 0.85, 0.2],
      collar: RESCUE_RED,
      trousers: NAVY,
      boots: BLACK,
      gloves: BLACK,
      hat: pick(seed, 18) < 0.5 ? NAVY : null
    });
  if (role === 'driver' || role === 'codriver') {
    const suit = team.suit ?? [0.1, 0.25, 0.55],
      accent = team.accent ?? WHITE;
    Object.assign(look, {
      torso: suit,
      sleeves: suit,
      trousers: suit,
      collar: suit,
      trim: accent,
      boots: BLACK,
      gloves: BLACK,
      hat: null,
      helmet: { colour: role === 'driver' ? accent : WHITE, visor: true },
      height: 0.97 + pick(seed, 4) * 0.06,
      width: 0.98 + pick(seed, 5) * 0.06
    });
  }
  const outfit = role === 'spectator' ? 'spectator' : role === 'driver' || role === 'codriver' ? 'driver' : 'crew';
  look.model = choose(PERSON_MODELS[outfit][look.base], seed, 21);
  // The hat and scarf are part of the character, so the look follows it; the colours still come from the seed.
  const wears = PERSON_WEARS[look.model];
  if (!look.helmet) look.hat = wears.hat ? (look.hat ?? (role === 'spectator' ? choose(JACKETS, seed, 14) : NAVY)) : null;
  look.scarf = wears.scarf ? (look.scarf ?? choose(JACKETS, seed, 20)) : null;
  // The scarf is painted in the collar region, so it takes the collar's colour.
  if (look.scarf) look.collar = look.scarf;
  const { model, skin, hair, torso, sleeves, trousers, boots, gloves, trim, collar, hat, helmet, scarf } = look;
  look.key = JSON.stringify([model, skin, hair, torso, sleeves, trousers, boots, gloves, trim, collar, hat, helmet, scarf]);
  return look;
}

/** Surface classes the car shader understands (see timberline-models.js surfaceClass). */
const ROUGH = 2,
  GLOSS = 4,
  GLASS = 1;

/**
 * Colours for each vertex of one primitive of a base character, dressed in a look. The baked texture's light and shade
 * stays on top: fully on skin, faintly on cloth.
 * @param {{ position: Float32Array, color: Float32Array | null, region?: Float32Array | null }} primitive
 * @param {Look} look
 * @param {RGB} skinAverage the base character's average skin colour, to shift its tone
 * @returns {Float32Array}
 */
export function dress(primitive, look, skinAverage) {
  const { color, region } = primitive;
  const count = primitive.position.length / 3;
  const out = new Float32Array(count * 3);
  const regionAt = (/** @type {number} */ v) => (region ? Math.round(region[v] * REGION_SCALE) : REGION.skin);
  const lum = (/** @type {ArrayLike<number>} */ c, /** @type {number} */ o) => c[o] * 0.3 + c[o + 1] * 0.59 + c[o + 2] * 0.11;
  const skinLum = lum(skinAverage, 0) || 1;
  const times = (/** @type {RGB} */ rgb, /** @type {number} */ k) => [rgb[0] * k, rgb[1] * k, rgb[2] * k];
  for (let v = 0; v < count; v++) {
    const area = regionAt(v);
    const shade = Math.min(1.15, Math.max(0.7, (color ? lum(color, v * 4) : skinLum) / skinLum));
    // Cloth keeps only a hint of the skin's shading, so muscles do not show through a jacket.
    const soft = Math.pow(shade, 0.15);
    /** @type {ArrayLike<number>} */
    let rgb;
    let kind = ROUGH;
    switch (area) {
      case REGION.eyes:
        rgb = color ? [color[v * 4], color[v * 4 + 1], color[v * 4 + 2]] : WHITE;
        break;
      case REGION.hair:
        // Hair is hidden under a hat or helmet; eyebrows share its colour.
        rgb = times(look.hair, shade);
        break;
      case REGION.hat:
        if (look.helmet) {
          rgb = look.helmet.colour;
          kind = GLOSS;
        } else rgb = look.hat ? times(look.hat, soft) : look.hair;
        break;
      case REGION.head:
        if (look.helmet) {
          rgb = look.helmet.colour;
          kind = GLOSS;
        } else rgb = tone(color, v, look.skin, skinAverage);
        break;
      case REGION.face:
        if (look.helmet?.visor) {
          rgb = [0.05, 0.06, 0.08];
          kind = GLASS;
        } else rgb = tone(color, v, look.skin, skinAverage);
        break;
      case REGION.torso:
        rgb = times(look.torso, soft);
        break;
      case REGION.sleeves:
        rgb = times(look.sleeves, soft);
        break;
      case REGION.trousers:
        rgb = times(look.trousers, soft);
        break;
      case REGION.boots:
        rgb = times(look.boots, soft);
        break;
      case REGION.gloves:
        rgb = times(look.gloves, soft);
        break;
      case REGION.trim:
        rgb = look.trim;
        break;
      case REGION.collar:
        rgb = times(look.collar, soft);
        break;
      default:
        rgb = tone(color, v, look.skin, skinAverage);
    }
    out[v * 3] = Math.min(1, rgb[0]) + 2 * kind;
    out[v * 3 + 1] = Math.min(1, rgb[1]);
    out[v * 3 + 2] = Math.min(1, rgb[2]);
  }
  return out;
}

/** The baked skin colour moved to another tone, keeping its shading (lips, cheeks, knuckles). */
function tone(/** @type {Float32Array | null} */ color, /** @type {number} */ v, /** @type {RGB} */ skin, /** @type {RGB} */ average) {
  if (!color) return skin;
  return [0, 1, 2].map(c => (color[v * 4 + c] * skin[c]) / Math.max(0.05, average[c]));
}

/** The average baked colour of a model's bare skin. @param {any} model @returns {RGB} */
export function skinAverage(model) {
  const sum = [0, 0, 0];
  let count = 0;
  for (const mesh of model.meshes)
    for (const p of mesh.primitives) {
      if (!p.color || !p.region) continue;
      for (let v = 0; v < p.region.length; v++)
        if (Math.round(p.region[v] * REGION_SCALE) === REGION.skin) {
          for (let c = 0; c < 3; c++) sum[c] += p.color[v * 4 + c];
          count++;
        }
    }
  return count ? [sum[0] / count, sum[1] / count, sum[2] / count] : [0.85, 0.62, 0.5];
}

/** Idle clips a spectator picks from, and the ones they switch to when a car comes past. */
export const CROWD_IDLE = ['idle', 'folded', 'phone', 'talk', 'drink', 'idle', 'folded'];
export const CROWD_CHEER = ['idle', 'yes', 'idle', 'folded'];
/** Marshals stand and watch the road, a furled flag down at their side. */
export const MARSHAL_IDLE = ['idle'];

/**
 * Copies a clips file's animations onto a character, matching bones by name.
 * @param {any} clips the clips model (a skeleton and its animations)
 * @param {any} character
 */
export function attachClips(clips, character) {
  const byName = new Map(character.nodes.map((/** @type {any} */ n, /** @type {number} */ i) => [n.name, i]));
  character.animations = clips.animations.map((/** @type {any} */ a) => ({
    ...a,
    channels: a.channels
      .filter((/** @type {any} */ c) => byName.has(clips.nodes[c.node].name))
      .map((/** @type {any} */ c) => ({ ...c, node: byName.get(clips.nodes[c.node].name) }))
  }));
}

// --- Poses over the clips -----------------------------------------------------------------------------
// Model space: +Y up, +Z the way the person faces, +X their left. A turn is applied in model space after the clip,
// so a gesture reads the same whatever the clip did to the parents of the bone it moves.

const scratch = { parent: [0, 0, 0, 1], turn: [0, 0, 0, 1], a: [0, 0, 0, 1], b: [0, 0, 0, 1] };
/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b @param {number[]} out */
function multiplyInto(a, b, out) {
  const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = w;
  return out;
}
/** Rotation of a node in its model's space, into out. @param {any} model @param {number} i @param {number[]} out */
function worldRotation(model, i, out) {
  out[0] = out[1] = out[2] = 0;
  out[3] = 1;
  for (let n = i; n >= 0; n = model.nodes[n].parent) multiplyInto(model.nodes[n].rotation, out, out);
  return out;
}
/**
 * Turns a bone about a model-space axis by an angle, on top of its current pose.
 * @param {any} model @param {number} i node index (skipped when below 0) @param {number} ax @param {number} ay @param {number} az unit axis @param {number} angle radians
 */
function turnBone(model, i, ax, ay, az, angle) {
  if (i < 0 || !angle) return;
  const sin = Math.sin(angle / 2),
    turn = scratch.turn;
  turn[0] = ax * sin;
  turn[1] = ay * sin;
  turn[2] = az * sin;
  turn[3] = Math.cos(angle / 2);
  const node = model.nodes[i],
    parent =
      node.parent >= 0
        ? worldRotation(model, node.parent, scratch.parent)
        : ((scratch.parent[0] = scratch.parent[1] = scratch.parent[2] = 0), (scratch.parent[3] = 1), scratch.parent);
  // local' = inverse(parent) × turn × parent × local
  const wanted = multiplyInto(turn, multiplyInto(parent, node.rotation, scratch.a), scratch.a);
  parent[0] = -parent[0];
  parent[1] = -parent[1];
  parent[2] = -parent[2];
  node.rotation.set(multiplyInto(parent, wanted, scratch.b));
}
/** Bone indices by name, cached per model. */
const boneCache = new WeakMap();
const BONES = [
  'upperarm_l',
  'upperarm_r',
  'lowerarm_l',
  'lowerarm_r',
  'hand_l',
  'hand_r',
  'spine_02',
  'spine_03',
  'neck_01',
  'Head',
  'foot_l',
  'foot_r',
  'pelvis',
  'clavicle_l',
  'clavicle_r'
];
/** @param {any} model @returns {Record<string, number>} */
function bonesOf(model) {
  let found = boneCache.get(model);
  if (!found) {
    found = {};
    for (const name of BONES) found[name] = model.nodes.findIndex((/** @type {any} */ n) => n.name === name);
    boneCache.set(model, found);
  }
  return found;
}

/**
 * Raises one or both arms and waves them, over whatever clip is playing: a cheer, which the free clips lack.
 * @param {any} model LOD 0 of a person @param {number} amount 0–1 @param {number} time seconds @param {boolean} both
 */
export function raiseArms(model, amount, time, both) {
  const b = bonesOf(model);
  for (let side = both ? 0 : 1; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    turnBone(model, side ? b.upperarm_r : b.upperarm_l, 0, 0, 1, sign * amount * (2.5 + 0.3 * Math.sin(time * 9 + side * 1.7)));
  }
}

/**
 * A slow breath: the chest rises and the shoulders lift a little, every few seconds.
 * @param {any} model @param {number} time seconds @param {number} amount 1 at rest, more after running
 */
export function breathe(model, time, amount = 1) {
  const b = bonesOf(model);
  const rate = 1.55 + 0.9 * Math.min(1, amount - 1),
    phase = Math.sin(time * rate);
  turnBone(model, b.spine_03, 1, 0, 0, -0.022 * amount * phase);
  turnBone(model, b.clavicle_l, 0, 0, 1, 0.018 * amount * phase);
  turnBone(model, b.clavicle_r, 0, 0, 1, -0.018 * amount * phase);
}

/**
 * Turns the head (and a little of the neck) towards a direction given in model space, within what a neck allows.
 * @param {any} model @param {number} x @param {number} z where to look, in model space (+Z ahead, +X left) @param {number} amount 0–1
 */
export function lookToward(model, x, z, amount) {
  const b = bonesOf(model);
  const yaw = Math.max(-1.15, Math.min(1.15, Math.atan2(x, z))) * amount;
  turnBone(model, b.neck_01, 0, 1, 0, yaw * 0.4);
  turnBone(model, b.Head, 0, 1, 0, yaw * 0.6);
}

/**
 * Arm gestures over the idle clip.
 *   wave: the right arm up, forearm waving. signal: both arms forward, beckoning (guiding a reversing truck).
 *   film: the right arm up and forward, holding a phone. flag: a marshal waving a flag overhead.
 *   brace: both arms up in front, as someone flinches from a car.
 * @param {any} model @param {string} gesture @param {number} amount 0–1 @param {number} time seconds
 */
export function gesture(model, gesture, amount, time) {
  if (!gesture || amount <= 0) return;
  const b = bonesOf(model);
  switch (gesture) {
    case 'wave':
      turnBone(model, b.upperarm_r, 0, 0, 1, -2.35 * amount);
      turnBone(model, b.lowerarm_r, 0, 0, 1, (0.15 + 0.5 * Math.sin(time * 8)) * amount);
      break;
    case 'signal':
      for (const [upper, lower, sign] of /** @type {[number, number, number][]} */ ([
        [b.upperarm_l, b.lowerarm_l, 1],
        [b.upperarm_r, b.lowerarm_r, -1]
      ])) {
        turnBone(model, upper, 1, 0, 0, -1.45 * amount);
        turnBone(model, upper, 0, 1, 0, sign * -0.25 * amount);
        turnBone(model, lower, 1, 0, 0, -(0.5 + 0.75 * (0.5 + 0.5 * Math.sin(time * 5.5))) * amount);
      }
      break;
    case 'film':
      turnBone(model, b.upperarm_r, 1, 0, 0, -1.2 * amount);
      turnBone(model, b.upperarm_r, 0, 1, 0, 0.35 * amount);
      turnBone(model, b.lowerarm_r, 1, 0, 0, -0.75 * amount);
      break;
    case 'flag':
      turnBone(model, b.upperarm_r, 1, 0, 0, -2.5 * amount);
      turnBone(model, b.upperarm_r, 0, 0, 1, Math.sin(time * 5.2) * 0.75 * amount);
      break;
    case 'brace':
      for (const [upper, lower, sign] of /** @type {[number, number, number][]} */ ([
        [b.upperarm_l, b.lowerarm_l, 1],
        [b.upperarm_r, b.lowerarm_r, -1]
      ])) {
        turnBone(model, upper, 1, 0, 0, -1.25 * amount);
        turnBone(model, upper, 0, 1, 0, sign * 0.45 * amount);
        turnBone(model, lower, 1, 0, 0, -1.3 * amount);
      }
      turnBone(model, b.spine_03, 1, 0, 0, 0.18 * amount);
      break;
  }
}

/**
 * How fast a looping gait clip carries a person, in model units per second at speed 1: twice the distance the feet
 * travel back and forth over one loop. Playing it at ground speed ÷ this keeps planted feet still.
 * @param {any} model @param {number} clip index into model.animations
 */
export function gaitSpeed(model, clip) {
  const b = bonesOf(model),
    animation = model.animations[clip];
  if (!animation || b.foot_l < 0) return 0;
  const world = model.nodes.map(() => identity());
  const saved = model.nodes.map((/** @type {any} */ n) => [n.translation.slice(), n.rotation.slice(), n.scale.slice()]);
  let low = Infinity,
    high = -Infinity;
  const steps = 24;
  for (let i = 0; i < steps; i++) {
    const pose = sampleClip(model, clip, (animation.duration * i) / steps);
    pose.forEach((p, n) => {
      if (p.translation) model.nodes[n].translation.set(p.translation);
      if (p.rotation) model.nodes[n].rotation.set(p.rotation);
      if (p.scale) model.nodes[n].scale.set(p.scale);
    });
    worldMatrices(model, world);
    const z = world[b.foot_l][14] - world[b.pelvis >= 0 ? b.pelvis : 0][14];
    low = Math.min(low, z);
    high = Math.max(high, z);
  }
  model.nodes.forEach((/** @type {any} */ n, /** @type {number} */ i) => {
    n.translation.set(saved[i][0]);
    n.rotation.set(saved[i][1]);
    n.scale.set(saved[i][2]);
  });
  return (2 * (high - low)) / (animation.duration || 1);
}

/**
 * The clip and playback speed for someone moving over the ground at a speed, so their feet do not slide.
 * @param {Record<string, number>} gaits natural speed of walk, jog and run (m/s at speed 1)
 * @param {number} speed m/s over the ground
 * @returns {{ clip: string, rate: number }}
 */
export function gaitFor(gaits, speed) {
  if (speed < 0.25) return { clip: 'idle', rate: 1 };
  const clip = speed > 4.2 && gaits.run ? 'run' : speed > 2.3 && gaits.jog ? 'jog' : 'walk';
  const natural = gaits[clip] || 1.3;
  return { clip, rate: Math.max(0.35, Math.min(2.2, speed / natural)) };
}

/**
 * The people kit over the model library.
 * @param {any} models what createModels in timberline-models.js returns
 */
export function createPeople(models) {
  let attached = false;
  /** @type {Record<string, RGB>} */
  const averages = {};
  /** @type {Map<string, Float32Array>} */
  const dressed = new Map();
  /** Characters that loaded; a look whose own character is missing falls back to the first spectator of its sex. */
  const present = new Set();
  /** Natural speeds of the gait clips per character, m/s at playback speed 1. @type {Record<string, Record<string, number>>} */
  const gaits = {};

  function ready() {
    if (attached) return true;
    const clips = models.ready('people-clips');
    if (!clips || !models.ready('person-male') || !models.ready('person-female')) return false;
    // Wait for every character that is still loading; ones that failed are left out.
    if (PERSON_IDS.some(id => models.loading?.(id))) return false;
    for (const id of PERSON_IDS) {
      const entry = models.ready(id);
      if (!entry) continue;
      for (const lod of entry.lods) attachClips(clips.lods[0].model, lod.model);
      averages[id] = skinAverage(entry.lods[0].model);
      const model = entry.lods[0].model;
      gaits[id] = {};
      for (const name of ['walk', 'jog', 'run']) {
        const index = model.animations.findIndex((/** @type {any} */ a) => a.name === name);
        if (index >= 0) gaits[id][name] = gaitSpeed(model, index);
      }
      models.warm(id);
      present.add(id);
    }
    attached = true;
    return true;
  }

  /** The character a look is drawn with: its own, or the first spectator of its sex if that one is missing. @param {Look} look */
  const modelOf = look => (present.has(look.model) ? look.model : 'person-' + look.base);

  /**
   * One person: a look and a posed copy of its base character.
   * @param {Role} role @param {number} seed @param {{ suit?: RGB, accent?: RGB }} [team]
   */
  function person(role, seed, team) {
    if (!ready()) return null;
    const look = lookFor(role, seed, team);
    /** @type {Map<string, Float32Array>} */
    const mine = new Map();
    const id = modelOf(look);
    const copy = models.instance(id, {
      shared: true,
      recolour: (/** @type {any} */ primitive, /** @type {string} */ part) => {
        // Each part is dressed once per look, and shared by everyone who wears that look.
        let colours = mine.get(part);
        if (colours) return colours;
        const key = id + '|' + look.key + '|' + part;
        colours = dressed.get(key) ?? dress(primitive, look, averages[id]);
        dressed.set(key, colours);
        mine.set(part, colours);
        return colours;
      }
    });
    if (!copy) return null;
    return { role, seed, look, copy, clip: '', time: pick(seed, 30) * 10 };
  }

  /**
   * Plays what a person is doing and draws them. Returns false when culled.
   * @param {any} who what person() returned
   * @param {string} clip a clip name from people-clips
   * @param {number} dt seconds since the last frame
   * @param {number[]} position feet on the ground
   * @param {number[]} right @param {number[]} up @param {number[]} forward the way they face
   * @param {{ distance?: number, visible?: (centre: number[], radius: number) => boolean, speed?: number, fade?: number, bias?: number, wave?: number, gesture?: string, target?: number[] | null, breath?: number }} [options]
   *   wave 0–1 raises the arms in a cheer over the clip; gesture names an arm gesture (see gesture()); target is a
   *   world point to turn the head towards; breath is how hard they breathe (1 at rest)
   */
  function draw(
    who,
    clip,
    dt,
    position,
    right,
    up,
    forward,
    { distance = 0, visible, speed = 1, fade = 0.3, bias = 1, wave = 0, gesture: wanted = '', target = null, breath = 1 } = {}
  ) {
    const mixer = who.copy.mixers[0];
    if (mixer) {
      if (clip !== who.clip) {
        mixer.play(clip, { fade: who.clip ? fade : 0, speed, time: who.clip ? 0 : who.time });
        who.clip = clip;
      } else mixer.play(clip, { fade, speed });
      mixer.update(dt);
    }
    who.time += dt;
    who.wave = (who.wave ?? 0) + (wave - (who.wave ?? 0)) * Math.min(1, dt * 4);
    const body = who.copy.copies[0];
    if (who.wave > 0.01) raiseArms(body, who.wave, who.time, pick(who.seed, 31) < 0.5);
    // Gestures fade in and out; a new one waits until the last has dropped away.
    if (wanted && wanted !== who.gesture && (who.amount ?? 0) < 0.05) who.gesture = wanted;
    const goal = wanted && wanted === who.gesture ? 1 : 0;
    who.amount = (who.amount ?? 0) + (goal - (who.amount ?? 0)) * Math.min(1, dt * 5);
    if (who.gesture && who.amount > 0.01) gesture(body, who.gesture, who.amount, who.time);
    breathe(body, who.time + pick(who.seed, 32) * 6, breath);
    // The head follows a target, easing round rather than snapping.
    let look = 0;
    if (target) {
      const dx = target[0] - position[0],
        dz = target[2] - position[2];
      // Model +X is the person's left, which is minus the right they were given.
      who.lookX = -(dx * right[0] + dz * right[2]);
      who.lookZ = dx * forward[0] + dz * forward[2];
      look = 1;
    }
    who.gaze = (who.gaze ?? 0) + (look - (who.gaze ?? 0)) * Math.min(1, dt * 3);
    if (who.gaze > 0.01) lookToward(body, who.lookX ?? 0, who.lookZ ?? 1, who.gaze);
    const { height, width } = who.look;
    const axes = (who.axes ??= [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ]);
    for (let c = 0; c < 3; c++) {
      axes[0][c] = right[c] * width;
      axes[1][c] = up[c] * height;
      axes[2][c] = forward[c] * width;
    }
    who.at = position;
    return models.drawInstance(who.copy, position, axes[0], axes[1], axes[2], { distance, visible, bias });
  }

  /**
   * Where a hand is after draw(), in the world: the grip point, and the way the forearm points (wrist minus elbow).
   * For props such as a flag, a phone, an extinguisher or a bag.
   * @param {any} who @param {'left' | 'right'} side
   * @returns {{ origin: number[], along: number[] } | null}
   */
  function hold(who, side) {
    const model = who?.copy?.copies[0];
    if (!model || !who.at || !who.axes) return null;
    const b = bonesOf(model),
      hand = side === 'left' ? b.hand_l : b.hand_r,
      elbow = side === 'left' ? b.lowerarm_l : b.lowerarm_r;
    if (hand < 0 || elbow < 0) return null;
    const world = worldMatrices(model, (who.world ??= model.nodes.map(() => identity())));
    const [r, u, f] = who.axes;
    const place = (/** @type {Float32Array} */ m, /** @type {number[]} */ out) => {
      for (let c = 0; c < 3; c++) out[c] = who.at[c] - r[c] * m[12] + u[c] * m[13] + f[c] * m[14];
      return out;
    };
    const held = (who.held ??= { origin: [0, 0, 0], along: [0, 0, 0], elbow: [0, 0, 0] });
    place(world[hand], held.origin);
    place(world[elbow], held.elbow);
    const length = Math.hypot(held.origin[0] - held.elbow[0], held.origin[1] - held.elbow[1], held.origin[2] - held.elbow[2]) || 1;
    for (let c = 0; c < 3; c++) held.along[c] = (held.origin[c] - held.elbow[c]) / length;
    return held;
  }

  /** The clip and speed that keep someone's feet planted at a ground speed. @param {any} who @param {number} speed m/s */
  function gait(who, speed) {
    return gaitFor(gaits[modelOf(who.look)] ?? {}, speed / who.look.height);
  }

  return { ready, person, draw, hold, gait, gaits: () => gaits, lookFor, dispose: (/** @type {any} */ who) => models.dispose(who?.copy) };
}
