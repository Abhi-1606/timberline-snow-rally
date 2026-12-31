import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { Document, NodeIO } from '@gltf-transform/core';
import { bakePerson, retargetClips, rigifyName, PUFF } from '../../tools/people.mjs';
import {
  attachClips,
  breathe,
  dress,
  gaitFor,
  gaitSpeed,
  gesture,
  lookFor,
  lookToward,
  PERSON_IDS,
  PERSON_MODELS,
  PERSON_WEARS,
  REGION,
  REGION_SCALE,
  skinAverage,
  SKIN_TONES
} from '../../timberline-people.js';
import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
import { readGLB, worldMatrices } from '../../rally-gltf.js';
import { sampleClip } from '../../rally-animation.js';

const near = (a, b, tolerance = 1e-3) => assert(Math.abs(a - b) <= tolerance, `${a} is not near ${b}`);
const buffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const quat = (axis, degrees) => {
  const half = (degrees * Math.PI) / 360;
  return [axis[0] * Math.sin(half), axis[1] * Math.sin(half), axis[2] * Math.sin(half), Math.cos(half)];
};

// The bones the people kit reads, at a person's heights in a T-pose (metres; the left arm along +X).
const BONES = [
  ['root', null, [0, 0, 0]],
  ['pelvis', 'root', [0, 1, 0]],
  ['spine_01', 'pelvis', [0, 0.1, 0]],
  ['spine_03', 'spine_01', [0, 0.3, 0]],
  ['neck_01', 'spine_03', [0, 0.15, 0]],
  ['Head', 'neck_01', [0, 0.1, 0]],
  ['upperarm_l', 'spine_03', [0.2, 0.1, 0]],
  ['lowerarm_l', 'upperarm_l', [0.3, 0, 0]],
  ['hand_l', 'lowerarm_l', [0.25, 0, 0]],
  ['thigh_l', 'pelvis', [0.1, -0.05, 0]],
  ['calf_l', 'thigh_l', [0, -0.45, 0]],
  ['foot_l', 'calf_l', [0, -0.42, 0]]
];

/** A skinned figure: one vertex sits on each bone, weighted fully to it, plus a few placed to test the rules. */
function figure() {
  const d = new Document(),
    b = d.createBuffer();
  const nodes = new Map();
  const world = new Map();
  for (const [name, parent, offset] of BONES) {
    const node = d.createNode(name).setTranslation(offset);
    nodes.set(name, node);
    const base = parent ? world.get(parent) : [0, 0, 0];
    world.set(
      name,
      base.map((v, i) => v + offset[i])
    );
    if (parent) nodes.get(parent).addChild(node);
  }
  const names = BONES.map(([n]) => n);
  const points = [
    // [bone, position]
    ['foot_l', [0.1, 0.05, 0.05]],
    ['calf_l', [0.1, 0.2, 0]],
    ['calf_l', [0.1, 0.7, 0]],
    ['hand_l', [0.78, 1.4, 0]],
    ['upperarm_l', [0.3, 1.4, 0]],
    ['spine_03', [0, 1.4, 0.1]],
    ['spine_01', [0, 1.07, 0.1]],
    ['pelvis', [0, 1.0, 0.1]],
    ['Head', [0, 1.8, 0]],
    ['Head', [0, 1.7, 0.1]],
    ['neck_01', [0, 1.56, 0.05]]
  ];
  const position = new Float32Array(points.flatMap(([, p]) => p));
  const normal = new Float32Array(points.flatMap(() => [0, 0, 1]));
  const joints = new Uint16Array(points.flatMap(([bone]) => [names.indexOf(bone), 0, 0, 0]));
  const weights = new Float32Array(points.flatMap(() => [1, 0, 0, 0]));
  const indices = new Uint16Array([...points.keys(), 0]);
  const acc = (type, array) => d.createAccessor().setType(type).setArray(array).setBuffer(b);
  const primitive = d
    .createPrimitive()
    .setAttribute('POSITION', acc('VEC3', position))
    .setAttribute('NORMAL', acc('VEC3', normal))
    .setAttribute('JOINTS_0', acc('VEC4', joints))
    .setAttribute('WEIGHTS_0', acc('VEC4', weights))
    .setIndices(acc('SCALAR', indices))
    .setMaterial(d.createMaterial('MI_Human').setBaseColorFactor([0.8, 0.6, 0.5, 1]));
  const skin = d.createSkin();
  const inverse = [];
  for (const name of names) {
    skin.addJoint(nodes.get(name));
    const [x, y, z] = world.get(name);
    inverse.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1);
  }
  skin.setInverseBindMatrices(acc('MAT4', new Float32Array(inverse)));
  const body = d.createNode('Body').setMesh(d.createMesh('Human_Body').addPrimitive(primitive)).setSkin(skin);
  d.createScene().addChild(nodes.get('root')).addChild(body);
  return { document: d, points };
}

describe('people kit', () => {
  test('baking paints a clothing region on every vertex and puffs clothes out', async () => {
    const { document, points } = figure();
    const baked = await bakePerson(await new NodeIO().writeBinary(document));
    const model = await readGLB(buffer(baked));
    const p = model.meshes[0].primitives[0];
    const regions = Array.from(p.region, r => Math.round(r * REGION_SCALE));
    const expected = [REGION.boots, REGION.boots, REGION.trousers, REGION.gloves, REGION.sleeves, REGION.trim, REGION.trim, REGION.torso];
    assert.deepEqual(regions.slice(0, expected.length), expected);
    assert.equal(regions[8], REGION.hat, 'top of the head');
    assert.equal(regions[9], REGION.face, 'front of the head');
    assert.equal(regions[10], REGION.collar, 'bottom of the neck');
    // Clothes stand off the body along the normal; bare skin does not move.
    points.forEach(([, at], i) => near(p.position[i * 3 + 2], at[2] + (PUFF[regions[i]] ?? 0), 1e-5));
    assert(p.color, 'colours are baked into the vertices');
    assert.equal(model.materials[0].roughness, 1);
  });

  test('looks are repeatable, varied and dressed for the role', () => {
    assert.deepEqual(lookFor('spectator', 12), lookFor('spectator', 12));
    const crowd = Array.from({ length: 60 }, (_, i) => lookFor('spectator', i + 0.37));
    assert(new Set(crowd.map(l => l.key)).size >= 40, 'many different spectators');
    assert(new Set(crowd.map(l => String(l.skin))).size >= 5, 'skin tones vary');
    assert(new Set(crowd.map(l => l.base)).size === 2, 'men and women');
    const heights = crowd.map(l => l.height);
    assert(Math.min(...heights) < 0.97 && Math.max(...heights) > 1.03, 'heights vary');
    assert(crowd.some(l => !l.hat) && crowd.some(l => l.hat), 'some wear hats');
    const marshal = lookFor('marshal', 3);
    assert(marshal.torso[0] > 0.7 && marshal.trim[2] > 0.8, 'marshals wear hi-vis with silver trim');
    const driver = lookFor('driver', 1, { suit: [0.2, 0.3, 0.6], accent: [1, 0.8, 0] });
    assert.deepEqual(driver.torso, [0.2, 0.3, 0.6]);
    assert(driver.helmet?.visor, 'drivers wear a full-face helmet');
    const rescue = lookFor('rescue', 4);
    assert(rescue.torso[0] > 0.6 && rescue.torso[1] < 0.2 && rescue.trim[1] > 0.7, 'rescue crews wear red suits with reflective bands');
    for (const role of ['recovery', 'tow', 'codriver']) assert(lookFor(role, 2).key, role);
  });

  test('each role wears its own character, and every character ships', async () => {
    const { manifest } = await import('../../assets/manifest.js');
    for (const id of PERSON_IDS) assert(manifest.assets[id]?.kind === 'person', id + ' is built');
    const wearers = (/** @type {any} */ role) => new Set(Array.from({ length: 80 }, (_, i) => lookFor(role, i + 0.5).model));
    assert.deepEqual(
      [...wearers('spectator')].sort(),
      [...PERSON_MODELS.spectator.male, ...PERSON_MODELS.spectator.female].sort(),
      'four spectators'
    );
    for (const role of ['marshal', 'recovery', 'tow', 'rescue'])
      assert.deepEqual([...wearers(role)].sort(), ['person-crew-female', 'person-crew-male'], role + ' in hi-vis or a suit');
    for (const role of ['driver', 'codriver'])
      assert.deepEqual([...wearers(role)].sort(), ['person-driver-female', 'person-driver-male'], role);
    for (const role of ['spectator', 'marshal', 'driver'])
      for (let i = 0; i < 40; i++) {
        const look = lookFor(/** @type {any} */ (role), i);
        assert(look.model.includes(look.base), 'a ' + look.base + ' look wears a ' + look.base + ' character');
      }
    const crowd = Array.from({ length: 60 }, (_, i) => lookFor('spectator', i));
    assert(crowd.some(l => l.scarf) && crowd.some(l => !l.scarf), 'some spectators wear scarves');
    assert(!lookFor('marshal', 5).scarf && !lookFor('driver', 5).scarf, 'only spectators wear scarves');
    for (const look of [...crowd, lookFor('marshal', 3), lookFor('driver', 3)]) {
      const wears = PERSON_WEARS[look.model];
      assert.equal(Boolean(look.hat), wears.hat, look.model + ' hat');
      assert.equal(Boolean(look.scarf), wears.scarf, look.model + ' scarf');
    }
  });

  test('dressing colours each vertex by its region and keeps the surface class', () => {
    const position = new Float32Array(9);
    const color = new Float32Array([0.8, 0.6, 0.5, 1, 0.8, 0.6, 0.5, 1, 0.8, 0.6, 0.5, 1]);
    const region = new Float32Array([REGION.torso, REGION.skin, REGION.face].map(r => r / REGION_SCALE));
    const look = lookFor('marshal', 3);
    const out = dress({ position, color, region }, look, [0.8, 0.6, 0.5]);
    assert.equal(out.length, 9);
    near(out[0] - 4, look.torso[0], 0.02);
    near(out[1], look.torso[1], 0.02);
    near(out[3] - 4, look.skin[0], 1e-3);
    near(out[4], look.skin[1], 1e-3);
    assert(SKIN_TONES.some(t => t === look.skin));
    const helmeted = dress({ position, color, region }, lookFor('driver', 1), [0.8, 0.6, 0.5]);
    assert(helmeted[6] >= 2 && helmeted[6] < 3, 'a visor is glass (class 1)');
  });

  test('the average skin colour comes from bare skin only', () => {
    const model = {
      meshes: [
        {
          primitives: [
            {
              color: new Float32Array([1, 0, 0, 1, 0, 1, 0, 1]),
              region: new Float32Array([REGION.skin, REGION.torso].map(r => r / REGION_SCALE))
            }
          ]
        }
      ]
    };
    assert.deepEqual(skinAverage(model), [1, 0, 0]);
  });

  test('clips attach to a character by bone name', () => {
    const clips = {
      nodes: [{ name: 'pelvis' }, { name: 'tail' }],
      animations: [
        {
          name: 'idle',
          duration: 1,
          channels: [
            { node: 0, path: 'rotation' },
            { node: 1, path: 'rotation' }
          ]
        }
      ]
    };
    const character = { nodes: [{ name: 'root' }, { name: 'pelvis' }], animations: [] };
    attachClips(clips, character);
    assert.equal(character.animations[0].channels.length, 1, 'bones the character lacks are dropped');
    assert.equal(character.animations[0].channels[0].node, 1);
  });

  test('Rigify bone names map to the characters’ names', () => {
    assert.equal(rigifyName('DEF-hips'), 'pelvis');
    assert.equal(rigifyName('DEF-spine.003'), 'spine_03');
    assert.equal(rigifyName('DEF-upper_arm.L'), 'upperarm_l');
    assert.equal(rigifyName('DEF-shin.R'), 'calf_r');
    assert.equal(rigifyName('DEF-toe.L'), 'ball_l');
    assert.equal(rigifyName('DEF-f_index.02.R'), 'index_02_r');
    assert.equal(rigifyName('DEF-thumb.01.L'), 'thumb_01_l');
    assert.equal(rigifyName('DEF-head'), 'Head');
  });

  test('retargeting turns bones the same way in the world when their axes differ', async () => {
    // Target: the figure's skeleton. Source: the same bones with the arm's local axes turned 90° and the hips higher.
    const target = await new NodeIO().writeBinary(figure().document);
    const d = new Document(),
      b = d.createBuffer();
    const made = new Map();
    for (const [name, parent, offset] of BONES) {
      const node = d.createNode('DEF-' + name);
      if (name === 'upperarm_l') {
        // Its rest rotation spins the arm's own axes; the child is moved to stay at the same place in the world.
        node.setTranslation(offset).setRotation(quat([1, 0, 0], 90));
      } else if (name === 'lowerarm_l') node.setTranslation([0.3, 0, 0]);
      else node.setTranslation(name === 'pelvis' ? [0, 1.2, 0] : offset);
      made.set(name, node);
      if (parent) made.get(parent).addChild(node);
    }
    d.createScene().addChild(made.get('root'));
    // The clip lowers the arm 90° about the world's Z axis; in the arm's own turned axes that is a turn about −Y.
    const times = d
      .createAccessor()
      .setType('SCALAR')
      .setArray(new Float32Array([0, 1]))
      .setBuffer(b);
    const rest = quat([1, 0, 0], 90);
    const lowered = [quat([0, 0, 1], 0), quat([0, 0, 1], -90)].map(q => {
      // world change × rest
      const [ax, ay, az, aw] = q,
        [bx, by, bz, bw] = rest;
      return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz
      ];
    });
    const values = d.createAccessor().setType('VEC4').setArray(new Float32Array(lowered.flat())).setBuffer(b);
    const sampler = d.createAnimationSampler().setInput(times).setOutput(values).setInterpolation('LINEAR');
    d.createAnimation('Lower')
      .addSampler(sampler)
      .addChannel(d.createAnimationChannel().setTargetNode(made.get('upperarm_l')).setTargetPath('rotation').setSampler(sampler));
    const source = await new NodeIO().writeBinary(d);
    const out = await readGLB(
      buffer(await retargetClips(target, [{ bytes: source, rename: n => n.replace(/^DEF-/, ''), clips: { lower: 'Lower' } }], 10))
    );
    assert.equal(out.animations[0].name, 'lower');
    const pose = sampleClip(out, 0, 1);
    for (const [i, p] of pose) {
      if (p.rotation) out.nodes[i].rotation.set(p.rotation);
      if (p.translation) out.nodes[i].translation.set(p.translation);
    }
    const world = worldMatrices(out);
    const at = name => world[out.nodes.findIndex(n => n.name === name)].slice(12, 15);
    const [s, e] = [at('upperarm_l'), at('lowerarm_l')];
    // The arm hangs straight down from the shoulder in the target too.
    near(e[0] - s[0], 0, 1e-3);
    near(e[1] - s[1], -0.3, 1e-3);
    // The pelvis stays at the target's own height: the source's higher hips are scaled, not copied.
    near(at('pelvis')[1], 1, 1e-3);
  });

  // Task 29: the real people and clips, as shipped.
  const shipped = async () => {
    await MeshoptDecoder.ready;
    const load = name => readGLB(buffer(readFileSync('assets/models/' + name)), { meshopt: MeshoptDecoder });
    const [person, clips] = await Promise.all([load('person-male.glb'), load('people-clips.glb')]);
    attachClips(clips, person);
    return person;
  };
  const named = (model, name) => model.nodes.findIndex(n => n.name === name);
  const pose = (model, clip, time) => {
    const index = model.animations.findIndex(a => a.name === clip);
    sampleClip(model, index, time).forEach((p, n) => {
      if (p.translation) model.nodes[n].translation.set(p.translation);
      if (p.rotation) model.nodes[n].rotation.set(p.rotation);
    });
    return worldMatrices(model);
  };

  test('people breathe, turn their heads and gesture over the clip', async () => {
    const person = await shipped();
    const chest = named(person, 'spine_03'),
      head = named(person, 'Head'),
      hand = named(person, 'hand_r');
    const rest = pose(person, 'idle', 0.5);
    const chestAt = rest[chest].slice(),
      handAt = rest[hand].slice();
    // A breath moves the chest a little: visible, but never more than a few degrees.
    breathe(person, 1, 1);
    const breath = worldMatrices(person)[chest];
    const moved = Math.hypot(breath[4] - chestAt[4], breath[5] - chestAt[5], breath[6] - chestAt[6]);
    assert(moved > 0.002 && moved < 0.1, 'the chest moves with a breath: ' + moved);
    // Looking left turns the face towards +X (the person's left); a neck stops short of looking behind.
    pose(person, 'idle', 0.5);
    lookToward(person, 1, 0.2, 1);
    const turned = worldMatrices(person)[head];
    pose(person, 'idle', 0.5);
    lookToward(person, -1, -5, 1);
    const behind = worldMatrices(person)[head];
    const facing = m => Math.atan2(m[8], m[10]);
    assert(facing(turned) > 0.6, 'the head turns towards the left: ' + facing(turned));
    assert(Math.abs(facing(behind)) < 1.4, 'a neck stops short of looking behind: ' + facing(behind));
    // A marshal waving a flag lifts the right hand above the head; filming brings it up in front.
    pose(person, 'idle', 0.5);
    gesture(person, 'flag', 1, 0);
    const flag = worldMatrices(person);
    assert(flag[hand][13] > flag[head][13], 'the flag hand is above the head');
    pose(person, 'idle', 0.5);
    gesture(person, 'film', 1, 0);
    const film = worldMatrices(person);
    assert(film[hand][13] > handAt[13] + 0.4 && film[hand][14] > handAt[14] + 0.15, 'filming holds the phone up in front');
  });

  test('walking at the speed its clip is played for keeps planted feet still', async () => {
    const person = await shipped();
    const walk = person.animations.findIndex(a => a.name === 'walk');
    const speed = gaitSpeed(person, walk),
      duration = person.animations[walk].duration;
    assert(speed > 0.8 && speed < 1.7, 'a walking pace: ' + speed);
    const foot = named(person, 'foot_l');
    // The foot over two loops, moving forward at the ground speed.
    const steps = 96,
      track = [];
    for (let i = 0; i < steps; i++) {
      const t = (2 * duration * i) / steps;
      const m = pose(person, 'walk', t % duration);
      track.push({ t, y: m[foot][13], z: m[foot][14] });
    }
    const lowest = Math.min(...track.map(p => p.y));
    // The worst slip of the planted foot, at a ground speed.
    const slip = ground => {
      let worst = 0,
        start = null;
      for (const p of track) {
        if (p.y > lowest + 0.02) {
          start = null;
          continue;
        }
        const z = p.z + ground * p.t;
        start ??= z;
        worst = Math.max(worst, Math.abs(z - start));
      }
      return worst;
    };
    assert(slip(speed) < 0.08, 'the planted foot stays put at the clip’s own speed: ' + slip(speed));
    assert(slip(speed * 2) > slip(speed) * 2, 'and slides at twice that speed');
    // gaitFor picks the clip and playback rate from a ground speed.
    const gaits = { walk: 1.1, jog: 2.8, run: 3.6 };
    assert.deepEqual(gaitFor(gaits, 0), { clip: 'idle', rate: 1 });
    assert.equal(gaitFor(gaits, 1.1).clip, 'walk');
    near(gaitFor(gaits, 1.1).rate, 1);
    assert.equal(gaitFor(gaits, 3).clip, 'jog');
    assert.equal(gaitFor(gaits, 6).clip, 'run');
  });
});
