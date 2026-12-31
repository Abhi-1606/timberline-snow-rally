// Build-time half of the people kit (task 28). Turns the CC0 base characters into game-ready people:
//  - bakes each material's colour texture into vertex colours (the renderer draws vertex colours),
//  - marks every vertex with a clothing region from its bone weights and height, so the game can dress copies
//    differently (jacket, sleeves, trousers, boots, gloves, hat, hi-vis trim, collar, face, hair),
//  - puffs clothing out along the normals, so a body in underwear reads as a person in winter clothes,
// and retargets animation clips from other skeletons onto the characters' skeleton.
import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { joinPrimitives, prune, resample } from '@gltf-transform/functions';
import sharp from 'sharp';
import { readGLB, worldMatrices } from '../rally-gltf.js';
import { sampleClip } from '../rally-animation.js';
import { REGION, REGION_SCALE } from '../timberline-people.js';

/** How far each clothing region stands off the skin, in metres. */
export const PUFF = {
  [REGION.torso]: 0.03,
  [REGION.trim]: 0.032,
  [REGION.collar]: 0.034,
  [REGION.sleeves]: 0.022,
  [REGION.trousers]: 0.015,
  [REGION.boots]: 0.018,
  [REGION.gloves]: 0.008,
  [REGION.hat]: 0.014
};

const io = () => new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** Which body part a bone belongs to. */
function group(name) {
  if (/^Head$/i.test(name)) return 'head';
  if (/^neck/i.test(name)) return 'neck';
  if (/^(spine|pelvis|clavicle)/i.test(name)) return 'torso';
  if (/^(upperarm|lowerarm)/i.test(name)) return 'sleeve';
  if (/^(hand|index|middle|pinky|ring|thumb)/i.test(name)) return 'glove';
  if (/^(thigh|calf)/i.test(name)) return 'leg';
  if (/^(foot|ball)/i.test(name)) return 'foot';
  return 'torso';
}

/** Bilinear sample of an RGBA image at a glTF texture coordinate (origin top left), as 0–1 sRGB. */
function sampler({ data, width, height }) {
  return (u, v, out) => {
    const x = (((u % 1) + 1) % 1) * width - 0.5,
      y = (((v % 1) + 1) % 1) * height - 0.5;
    const x0 = Math.max(0, Math.floor(x)),
      y0 = Math.max(0, Math.floor(y)),
      x1 = Math.min(width - 1, x0 + 1),
      y1 = Math.min(height - 1, y0 + 1),
      fx = Math.min(1, Math.max(0, x - x0)),
      fy = Math.min(1, Math.max(0, y - y0));
    for (let c = 0; c < 3; c++) {
      const a = data[(y0 * width + x0) * 4 + c] * (1 - fx) + data[(y0 * width + x1) * 4 + c] * fx;
      const b = data[(y1 * width + x0) * 4 + c] * (1 - fx) + data[(y1 * width + x1) * 4 + c] * fx;
      out[c] = (a * (1 - fy) + b * fy) / 255;
    }
    return out;
  };
}

/**
 * Makes one game-ready person from a base character .glb.
 * @param {Uint8Array} source
 * @returns {Promise<Uint8Array>}
 */
export async function bakePerson(source) {
  const document = await io().readBinary(source);
  document.setLogger(new Logger(Logger.Verbosity.WARN));
  const root = document.getRoot();
  const skin = root.listSkins()[0];
  if (!skin) throw new Error('a person needs a skinned mesh');
  const joints = skin.listJoints();
  const at = name => {
    const node = joints.find(j => j.getName() === name);
    if (!node) throw new Error('missing bone ' + name);
    const m = node.getWorldMatrix();
    return [m[12], m[13], m[14]];
  };
  const pelvis = at('pelvis'),
    chest = at('spine_03'),
    belly = at('spine_01'),
    neck = at('neck_01'),
    head = at('Head'),
    ankle = at('foot_l'),
    shoulder = at('upperarm_l'),
    elbow = at('lowerarm_l');
  // Eyes give the face's height and depth.
  const eyesMesh = root.listMeshes().find(m => /eyes/i.test(m.getName()));
  const eyeMax = eyesMesh?.listPrimitives()[0].getAttribute('POSITION').getMax([]) ?? [0, head[1] + 0.1, head[2] + 0.08];
  const brow = eyeMax[1] + 0.022,
    front = head[2] + 0.025;
  const hem = pelvis[1] - 0.05,
    bootTop = ankle[1] + 0.17,
    collarTop = neck[1] + 0.045;
  const armBand = Math.abs(shoulder[0] + (elbow[0] - shoulder[0]) * 0.55);

  function regionOf(groupName, x, y, z) {
    const ax = Math.abs(x);
    switch (groupName) {
      case 'head':
        if (y > brow || (z < head[2] - 0.02 && y > brow - 0.04)) return REGION.hat;
        if (z > front && ax < 0.07 && y > brow - 0.17) return REGION.face;
        return REGION.head;
      case 'neck':
        return y < collarTop ? REGION.collar : REGION.head;
      case 'sleeve':
        return Math.abs(ax - armBand) < 0.035 ? REGION.trim : REGION.sleeves;
      case 'glove':
        return REGION.gloves;
      case 'foot':
        return REGION.boots;
      case 'leg':
        if (y < bootTop) return REGION.boots;
        return y > hem ? REGION.torso : REGION.trousers;
      default:
        if (y < hem) return REGION.trousers;
        if (Math.abs(y - chest[1]) < 0.035 || Math.abs(y - belly[1] + 0.03) < 0.032) return REGION.trim;
        return REGION.torso;
    }
  }

  const images = new Map();
  for (const mesh of root.listMeshes()) {
    const name = mesh.getName();
    const kind = /eyelash/i.test(name) ? 'drop' : /eyes/i.test(name) ? 'eyes' : /hair|eyebrow/i.test(name) ? 'hair' : 'body';
    if (kind === 'drop') {
      for (const node of root.listNodes()) if (node.getMesh() === mesh) node.setMesh(null);
      mesh.dispose();
      continue;
    }
    for (const primitive of mesh.listPrimitives()) {
      const material = primitive.getMaterial();
      const texture = material?.getBaseColorTexture();
      let sample = null;
      if (texture) {
        if (!images.has(texture)) {
          const { data, info } = await sharp(Buffer.from(texture.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
          images.set(texture, sampler({ data, width: info.width, height: info.height }));
        }
        sample = images.get(texture);
      }
      const factor = material?.getBaseColorFactor() ?? [1, 1, 1, 1];
      const position = primitive.getAttribute('POSITION'),
        normal = primitive.getAttribute('NORMAL'),
        uv = primitive.getAttribute('TEXCOORD_0'),
        jointsAttr = primitive.getAttribute('JOINTS_0'),
        weightsAttr = primitive.getAttribute('WEIGHTS_0');
      const count = position.getCount();
      const colours = new Float32Array(count * 3),
        regions = new Float32Array(count),
        moved = new Float32Array(count * 3);
      const p = [],
        n = [],
        t = [],
        j = [],
        w = [],
        rgb = [1, 1, 1];
      for (let i = 0; i < count; i++) {
        position.getElement(i, p);
        if (sample && uv) sample(...uv.getElement(i, t), rgb);
        else rgb.fill(1);
        for (let c = 0; c < 3; c++) colours[i * 3 + c] = rgb[c] * factor[c];
        let region = kind === 'eyes' ? REGION.eyes : kind === 'hair' ? REGION.hair : REGION.skin;
        if (kind === 'body' && jointsAttr && weightsAttr) {
          jointsAttr.getElement(i, j);
          weightsAttr.getElement(i, w);
          const sums = {};
          for (let k = 0; k < 4; k++) if (w[k] > 0) sums[group(joints[j[k]].getName())] = (sums[group(joints[j[k]].getName())] ?? 0) + w[k];
          const main = Object.entries(sums).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'torso';
          region = regionOf(main, p[0], p[1], p[2]);
        }
        regions[i] = region / REGION_SCALE;
        const puff = PUFF[region] ?? 0;
        if (normal) normal.getElement(i, n);
        else n.splice(0, 3, 0, 0, 0);
        for (let c = 0; c < 3; c++) moved[i * 3 + c] = p[c] + n[c] * puff;
      }
      position.setArray(moved);
      primitive.setAttribute('COLOR_0', document.createAccessor().setType('VEC3').setArray(colours));
      primitive.setAttribute('_REGION', document.createAccessor().setType('SCALAR').setArray(regions));
      for (const semantic of ['COLOR_1', 'TEXCOORD_0', 'TEXCOORD_1']) primitive.setAttribute(semantic, null);
      primitive.setMaterial(material);
    }
  }
  mergeFace(root);
  // The colour now lives in the vertices; the textures are not shipped.
  for (const material of root.listMaterials())
    material
      .setBaseColorTexture(null)
      .setNormalTexture(null)
      .setMetallicRoughnessTexture(null)
      .setOcclusionTexture(null)
      .setEmissiveTexture(null)
      .setBaseColorFactor([1, 1, 1, 1])
      .setMetallicFactor(0)
      .setRoughnessFactor(1);
  for (const texture of root.listTextures()) texture.dispose();
  await document.transform(prune());
  return io().writeBinary(document);
}

/**
 * Joins the eyes and eyebrows into the body, so a person takes two draws (one under a hat) instead of four. Hair stays
 * apart so headwear can hide it. Their joints are renumbered into the body's skin, which binds the same skeleton.
 * @param {import('@gltf-transform/core').Root} root
 */
function mergeFace(root) {
  const nodes = root.listNodes();
  const holder = mesh => nodes.find(n => n.getMesh() === mesh);
  const body = root.listMeshes().find(m => /body/i.test(m.getName()));
  if (!body) return;
  const bodyNode = holder(body),
    bodySkin = bodyNode?.getSkin();
  if (!bodySkin) return;
  const bodyJoints = bodySkin.listJoints(),
    bodyBind = bodySkin.getInverseBindMatrices();
  const parts = [body.listPrimitives()[0]];
  for (const mesh of root.listMeshes().filter(m => /eyes|eyebrow/i.test(m.getName()))) {
    const node = holder(mesh),
      skin = node?.getSkin();
    if (!node || !skin) continue;
    const joints = skin.listJoints(),
      bind = skin.getInverseBindMatrices();
    const map = joints.map((joint, i) => {
      const to = bodyJoints.indexOf(joint);
      if (to < 0) throw new Error(mesh.getName() + ' uses a bone the body does not: ' + joint.getName());
      // The same bone must be bound in the same pose, or the merged face would sit in the wrong place.
      if (bind && bodyBind)
        for (let c = 0; c < 16; c++)
          if (Math.abs(bind.getElement(i, [])[c] - bodyBind.getElement(to, [])[c]) > 1e-4)
            throw new Error(mesh.getName() + ' binds ' + joint.getName() + ' differently from the body');
      return to;
    });
    for (const primitive of mesh.listPrimitives()) {
      const accessor = primitive.getAttribute('JOINTS_0');
      const array = accessor.getArray();
      const out = new Uint16Array(array.length);
      for (let i = 0; i < array.length; i++) out[i] = map[array[i]];
      accessor.setArray(out);
      parts.push(primitive);
    }
    node.setMesh(null);
  }
  if (parts.length < 2) return;
  // One material and one joint format, which joining needs.
  const material = parts[0].getMaterial();
  for (const primitive of parts) {
    primitive.setMaterial(material);
    const accessor = primitive.getAttribute('JOINTS_0');
    if (!(accessor.getArray() instanceof Uint16Array)) accessor.setArray(Uint16Array.from(accessor.getArray()));
  }
  const joined = joinPrimitives(parts);
  for (const primitive of body.listPrimitives()) body.removePrimitive(primitive);
  body.addPrimitive(joined);
}

// --- Retargeting --------------------------------------------------------------------------------------

const quatOf = m => {
  // Rotation of a matrix whose columns may carry a uniform scale.
  const sx = Math.hypot(m[0], m[1], m[2]),
    sy = Math.hypot(m[4], m[5], m[6]),
    sz = Math.hypot(m[8], m[9], m[10]);
  const a = m[0] / sx,
    b = m[1] / sx,
    c = m[2] / sx,
    d = m[4] / sy,
    e = m[5] / sy,
    f = m[6] / sy,
    g = m[8] / sz,
    h = m[9] / sz,
    k = m[10] / sz;
  const trace = a + e + k;
  let q;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    q = [(f - h) * s, (g - c) * s, (b - d) * s, 0.25 / s];
  } else if (a > e && a > k) {
    const s = 2 * Math.sqrt(1 + a - e - k);
    q = [0.25 * s, (d + b) / s, (g + c) / s, (f - h) / s];
  } else if (e > k) {
    const s = 2 * Math.sqrt(1 + e - a - k);
    q = [(d + b) / s, 0.25 * s, (h + f) / s, (g - c) / s];
  } else {
    const s = 2 * Math.sqrt(1 + k - a - e);
    q = [(g + c) / s, (h + f) / s, 0.25 * s, (b - d) / s];
  }
  const l = Math.hypot(...q);
  return q.map(v => v / l);
};
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];
const inv = q => [-q[0], -q[1], -q[2], q[3]];
/** Point through the inverse of an affine matrix with uniform scale. */
function inversePoint(m, p) {
  const d = [p[0] - m[12], p[1] - m[13], p[2] - m[14]];
  const s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2];
  return [0, 1, 2].map(c => (m[c * 4] * d[0] + m[c * 4 + 1] * d[1] + m[c * 4 + 2] * d[2]) / s2);
}

/** Rigify (UAL 1) bone names to the characters' Unreal-style names. */
export function rigifyName(name) {
  const side = /\.L$/.test(name) ? '_l' : /\.R$/.test(name) ? '_r' : '';
  const base = name.replace(/^DEF-/, '').replace(/\.[LR]$/, '');
  const fixed = {
    hips: 'pelvis',
    'spine.001': 'spine_01',
    'spine.002': 'spine_02',
    'spine.003': 'spine_03',
    neck: 'neck_01',
    head: 'Head'
  };
  if (fixed[base]) return fixed[base];
  const limbs = {
    shoulder: 'clavicle',
    upper_arm: 'upperarm',
    forearm: 'lowerarm',
    hand: 'hand',
    thigh: 'thigh',
    shin: 'calf',
    foot: 'foot',
    toe: 'ball'
  };
  if (limbs[base]) return limbs[base] + side;
  const finger = base.match(/^(?:f_)?(index|middle|pinky|ring|thumb)\.0(\d)$/);
  if (finger) return finger[1] + '_0' + finger[2] + side;
  return name;
}

/** A model's world matrices with a pose (Map node → {rotation, translation}) applied over its rest pose. */
function posed(model, rest, pose) {
  model.nodes.forEach((node, i) => {
    node.rotation.set(rest[i].rotation);
    node.translation.set(rest[i].translation);
    node.scale.set(rest[i].scale);
    const p = pose?.get(i);
    if (p?.rotation) node.rotation.set(p.rotation);
    if (p?.translation) node.translation.set(p.translation);
  });
  return worldMatrices(model);
}

const toArrayBuffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

/**
 * Retargets clips onto a character's skeleton and writes them, with that skeleton and no mesh, into one .glb.
 * Each source skeleton is matched to the target by bone name (after `rename`), and every bone's rotation is moved
 * as a change from a reference pose in world space, so bones whose axes differ between rigs still turn the same way.
 * Only the pelvis keeps a translation, scaled by the ratio of hip heights.
 * @param {Uint8Array} target a character .glb (its skeleton is the one written)
 * @param {{ bytes: Uint8Array, rename?: (name: string) => string, reference?: string, clips: Record<string, string> }[]} libraries
 *   clips maps the game's clip name to the library's clip name; reference names a clip whose first frame is the pose
 *   that matches the target's rest pose (the library's rest pose if not given)
 * @param {number} [fps]
 */
export async function retargetClips(target, libraries, fps = 30) {
  const dst = await readGLB(toArrayBuffer(target));
  const skin = dst.skins[0];
  const jointSet = new Set(skin.joints);
  const dstRest = dst.nodes.map(n => ({ rotation: n.rotation.slice(), translation: n.translation.slice(), scale: n.scale.slice() }));
  const dstWorld = posed(dst, dstRest, null);
  const dstWorldRot = dstWorld.map(quatOf);
  const order = [...skin.joints].sort((a, b) => depth(dst, a) - depth(dst, b));
  const pelvis = dst.nodes.findIndex(n => n.name === 'pelvis');
  const pelvisHeight = dstWorld[pelvis][13];

  const document = new Document().setLogger(new Logger(Logger.Verbosity.WARN));
  const buffer = document.createBuffer();
  const scene = document.createScene('skeleton');
  const made = [];
  // Copy the skeleton (joints and their ancestors).
  const keep = new Set();
  for (const j of skin.joints) for (let i = j; i >= 0; i = dst.nodes[i].parent) keep.add(i);
  dst.nodes.forEach((n, i) => {
    if (!keep.has(i)) return;
    made[i] = document
      .createNode(n.name)
      .setTranslation([...dstRest[i].translation])
      .setRotation([...dstRest[i].rotation])
      .setScale([...dstRest[i].scale]);
  });
  dst.nodes.forEach((n, i) => {
    if (!keep.has(i)) return;
    if (n.parent >= 0 && keep.has(n.parent)) made[n.parent].addChild(made[i]);
    else scene.addChild(made[i]);
  });

  for (const library of libraries) {
    const src = await readGLB(toArrayBuffer(library.bytes));
    const rename = library.rename ?? (name => name);
    const srcRest = src.nodes.map(n => ({ rotation: n.rotation.slice(), translation: n.translation.slice(), scale: n.scale.slice() }));
    const refClip = library.reference ? src.animations.findIndex(a => a.name === library.reference) : -1;
    const refWorld = posed(src, srcRest, refClip >= 0 ? sampleClip(src, refClip, 0) : null);
    const refRot = refWorld.map(quatOf);
    const bySource = new Map();
    src.nodes.forEach((n, i) => {
      const d = dst.nodes.findIndex(x => x.name === rename(n.name));
      if (d >= 0 && jointSet.has(d)) bySource.set(d, i);
    });
    const hips = bySource.get(pelvis);
    const hipHeight = refWorld[hips][13];
    for (const [name, from] of Object.entries(library.clips)) {
      const clip = src.animations.findIndex(a => a.name === from);
      if (clip < 0) throw new Error('no clip ' + from);
      const duration = src.animations[clip].duration;
      const frames = Math.max(2, Math.round(duration * fps) + 1);
      const times = new Float32Array(frames);
      const rotations = new Map(order.map(j => [j, new Float32Array(frames * 4)]));
      const pelvisMoves = new Float32Array(frames * 3);
      for (let f = 0; f < frames; f++) {
        const time = (f / (frames - 1)) * duration;
        times[f] = time;
        const world = posed(src, srcRest, sampleClip(src, clip, time));
        const out = new Map();
        for (const j of order) {
          const parent = dst.nodes[j].parent;
          const parentRot = out.get(parent) ?? dstWorldRot[parent] ?? [0, 0, 0, 1];
          const s = bySource.get(j);
          const worldRot =
            s === undefined ? mul(parentRot, [...dstRest[j].rotation]) : mul(mul(quatOf(world[s]), inv(refRot[s])), dstWorldRot[j]);
          out.set(j, worldRot);
          const local = mul(inv(parentRot), worldRot);
          // Keep neighbouring keys on the same side of the sphere, so interpolation takes the short way.
          if (f > 0) {
            const prev = rotations.get(j).subarray((f - 1) * 4, f * 4);
            if (prev[0] * local[0] + prev[1] * local[1] + prev[2] * local[2] + prev[3] * local[3] < 0)
              local.forEach((v, c) => (local[c] = -v));
          }
          rotations.get(j).set(local, f * 4);
        }
        const hipsAt = [world[hips][12], world[hips][13], world[hips][14]];
        const k = pelvisHeight / hipHeight;
        const wanted = [0, 1, 2].map(c => dstWorld[pelvis][12 + c] + (hipsAt[c] - refWorld[hips][12 + c]) * k);
        const parent = dst.nodes[pelvis].parent;
        pelvisMoves.set(parent >= 0 ? inversePoint(dstWorld[parent], wanted) : wanted, f * 3);
      }
      const animation = document.createAnimation(name);
      const input = document.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer);
      const channel = (node, path, array, type) => {
        const sampler = document
          .createAnimationSampler()
          .setInput(input)
          .setOutput(document.createAccessor().setType(type).setArray(array).setBuffer(buffer))
          .setInterpolation('LINEAR');
        animation
          .addSampler(sampler)
          .addChannel(document.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
      };
      for (const j of order) channel(made[j], 'rotation', rotations.get(j), 'VEC4');
      channel(made[pelvis], 'translation', pelvisMoves, 'VEC3');
    }
  }
  await document.transform(resample({ tolerance: 2e-4 }), prune({ keepLeaves: true }));
  return io().writeBinary(document);
}

function depth(model, i) {
  let d = 0;
  for (let n = model.nodes[i].parent; n >= 0; n = model.nodes[n].parent) d++;
  return d;
}
