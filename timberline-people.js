// @ts-check
// People in the world (task 28): spectators, marshals, recovery and rescue crews, tow-truck drivers, drivers and
// co-drivers. Two CC0 base characters (Quaternius Universal Base Characters) carry a clothing region on every vertex
// (tools/people.mjs paints them), so one mesh dresses many ways: each copy gets a look from its role and a seed —
// skin tone, hair, jacket, trousers, boots, gloves, hat or helmet, hi-vis trim, height and build. Clips come from
// one shared, retargeted file (people-clips) and are matched to each character's bones by name.
// Without the models the game keeps its procedural figures.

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
 * @property {RGB} skin @property {RGB} hair @property {RGB} torso @property {RGB} sleeves @property {RGB} trousers
 * @property {RGB} boots @property {RGB} gloves @property {RGB} trim @property {RGB} collar
 * @property {RGB | null} hat a beanie or cap; null shows the hair
 * @property {{ colour: RGB, visor: boolean } | null} helmet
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
      hat: null,
      helmet: { colour: WHITE, visor: false }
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
  const { base, skin, hair, torso, sleeves, trousers, boots, gloves, trim, collar, hat, helmet } = look;
  look.key = JSON.stringify([base, skin, hair, torso, sleeves, trousers, boots, gloves, trim, collar, hat, helmet]);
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
/** Marshals stand and watch the road. */
export const MARSHAL_IDLE = ['idle', 'folded'];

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

/** Rotation of a node in its model's space, from its own and its parents' rotations. @param {any} model @param {number} i */
function worldRotation(model, i) {
  let q = [0, 0, 0, 1];
  for (let n = i; n >= 0; n = model.nodes[n].parent) q = multiply(model.nodes[n].rotation, q);
  return q;
}
/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b @returns {number[]} */
function multiply(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
}
const bones = new WeakMap();
/**
 * Raises one or both arms and waves them, over whatever clip is playing: a cheer, which the free clips lack.
 * Turns each upper arm about the body's front-to-back axis in model space (+Z faces forward, the left arm is +X).
 * @param {any} model LOD 0 of a person @param {number} amount 0–1 @param {number} time seconds @param {boolean} both
 */
export function raiseArms(model, amount, time, both) {
  let found = bones.get(model);
  if (!found)
    bones.set(model, (found = ['upperarm_l', 'upperarm_r'].map(name => model.nodes.findIndex((/** @type {any} */ n) => n.name === name))));
  found.forEach((/** @type {number} */ i, /** @type {number} */ side) => {
    if (i < 0 || (!both && side === 0)) return;
    const sign = side === 0 ? 1 : -1;
    const angle = sign * amount * (2.5 + 0.3 * Math.sin(time * 9 + side * 1.7));
    const turn = [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];
    const parent = model.nodes[i].parent;
    const parentWorld = parent >= 0 ? worldRotation(model, parent) : [0, 0, 0, 1];
    const wanted = multiply(turn, multiply(parentWorld, model.nodes[i].rotation));
    const local = multiply([-parentWorld[0], -parentWorld[1], -parentWorld[2], parentWorld[3]], wanted);
    model.nodes[i].rotation.set(local);
  });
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
  const ids = { male: 'person-male', female: 'person-female' };

  function ready() {
    if (attached) return true;
    const clips = models.ready('people-clips'),
      male = models.ready(ids.male),
      female = models.ready(ids.female);
    if (!clips || !male || !female) return false;
    for (const [base, entry] of /** @type {[string, any][]} */ ([
      ['male', male],
      ['female', female]
    ])) {
      for (const lod of entry.lods) attachClips(clips.lods[0].model, lod.model);
      averages[base] = skinAverage(entry.lods[0].model);
      models.warm(ids[base]);
    }
    attached = true;
    return true;
  }

  /**
   * One person: a look and a posed copy of its base character.
   * @param {Role} role @param {number} seed @param {{ suit?: RGB, accent?: RGB }} [team]
   */
  function person(role, seed, team) {
    if (!ready()) return null;
    const look = lookFor(role, seed, team);
    /** @type {Map<string, Float32Array>} */
    const mine = new Map();
    const copy = models.instance(ids[look.base], {
      shared: true,
      hidden: look.hat || look.helmet ? /^Hair/i : null,
      recolour: (/** @type {any} */ primitive, /** @type {string} */ part) => {
        // Each part is dressed once per look, and shared by everyone who wears that look.
        let colours = mine.get(part);
        if (colours) return colours;
        const key = look.key + '|' + part;
        colours = dressed.get(key) ?? dress(primitive, look, averages[look.base]);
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
   * @param {{ distance?: number, visible?: (centre: number[], radius: number) => boolean, speed?: number, fade?: number, bias?: number, wave?: number }} [options]
   *   wave 0–1 raises the arms in a cheer over the clip
   */
  function draw(who, clip, dt, position, right, up, forward, { distance = 0, visible, speed = 1, fade = 0.3, bias = 1, wave = 0 } = {}) {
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
    if (who.wave > 0.01) raiseArms(who.copy.copies[0], who.wave, who.time, pick(who.seed, 31) < 0.5);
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
    return models.drawInstance(who.copy, position, axes[0], axes[1], axes[2], { distance, visible, bias });
  }

  return { ready, person, draw, lookFor, dispose: (/** @type {any} */ who) => models.dispose(who?.copy) };
}
