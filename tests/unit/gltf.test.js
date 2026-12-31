import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { meshopt, quantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readGLB, worldMatrices, findNode, jointMatrices, deform, splitGLB } from '../../rally-gltf.js';
import { createMixer, sampleChannel, slerp } from '../../rally-animation.js';

const near = (a, b, tolerance = 1e-4) => assert(Math.abs(a - b) <= tolerance, `${a} is not near ${b}`);
const quat = (axis, degrees) => {
  const half = (degrees * Math.PI) / 360;
  return [axis[0] * Math.sin(half), axis[1] * Math.sin(half), axis[2] * Math.sin(half), Math.cos(half)];
};
const bytesOf = async document => {
  const glb = await new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
    .writeBinary(document);
  return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
};

// A car body with four wheel nodes, as docs/ART.md asks.
function car() {
  const d = new Document(),
    buffer = d.createBuffer();
  const box = d
    .createPrimitive()
    .setAttribute(
      'POSITION',
      d
        .createAccessor()
        .setType('VEC3')
        .setBuffer(buffer)
        .setArray(new Float32Array([-1, 0, -2, 1, 0, -2, 1, 1, 2, -1, 1, 2]))
    )
    .setIndices(
      d
        .createAccessor()
        .setType('SCALAR')
        .setBuffer(buffer)
        .setArray(new Uint16Array([0, 1, 2, 0, 2, 3]))
    )
    .setMaterial(d.createMaterial('paint').setBaseColorFactor([0.8, 0.1, 0.1, 1]).setRoughnessFactor(0.3).setEmissiveFactor([0, 0, 0]));
  const mesh = d.createMesh('body').addPrimitive(box);
  const body = d.createNode('body').setMesh(mesh).setTranslation([0, 0.3, 0]);
  for (const [name, x, z] of [
    ['wheel-fl', -0.8, -1.3],
    ['wheel-fr', 0.8, -1.3],
    ['wheel-rl', -0.8, 1.3],
    ['wheel-rr', 0.8, 1.3]
  ])
    body.addChild(d.createNode(name).setTranslation([x, 0, z]).setMesh(mesh));
  d.createScene().addChild(d.createNode('car').setTranslation([10, 0, 0]).setScale([2, 2, 2]).addChild(body));
  return d;
}

// An arm: two bones along +Y, a strip of vertices bound to them, a morph target and two clips.
function arm() {
  const d = new Document(),
    buffer = d.createBuffer();
  const acc = (type, array) => d.createAccessor().setType(type).setBuffer(buffer).setArray(array);
  const position = new Float32Array([0, 0, 0, 0, 1, 0, 0, 2, 0]);
  const primitive = d
    .createPrimitive()
    .setAttribute('POSITION', acc('VEC3', position))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0])))
    .setAttribute('JOINTS_0', acc('VEC4', new Uint16Array([0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0])))
    .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array([1, 0, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0])))
    .setIndices(acc('SCALAR', new Uint16Array([0, 1, 2])))
    .addTarget(d.createPrimitiveTarget('dent').setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 0, 0, 0.5, 0, 0, 0]))));
  const mesh = d.createMesh('arm').addPrimitive(primitive).setWeights([0]);
  const upper = d.createNode('upper'),
    lower = d.createNode('lower').setTranslation([0, 1, 0]);
  upper.addChild(lower);
  const inverse = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1]);
  const skin = d.createSkin('arm').addJoint(upper).addJoint(lower).setInverseBindMatrices(acc('MAT4', inverse));
  const skinned = d.createNode('skinned').setMesh(mesh).setSkin(skin);
  d.createScene().addChild(upper).addChild(skinned);
  const clip = (name, keys, path = 'rotation', node = lower, interpolation = 'LINEAR') => {
    const sampler = d
      .createAnimationSampler()
      .setInput(acc('SCALAR', new Float32Array(keys.map(k => k[0]))))
      .setOutput(acc(path === 'rotation' ? 'VEC4' : path === 'weights' ? 'SCALAR' : 'VEC3', new Float32Array(keys.flatMap(k => k[1]))))
      .setInterpolation(interpolation);
    d.createAnimation(name)
      .addSampler(sampler)
      .addChannel(d.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  };
  clip('bend', [
    [0, quat([0, 0, 1], 0)],
    [1, quat([0, 0, 1], 90)]
  ]);
  clip(
    'lift',
    [
      [0, [0, 1, 0]],
      [1, [0, 3, 0]]
    ],
    'translation'
  );
  clip(
    'breathe',
    [
      [0, [0, 1, 0]],
      [0.5, [0, 1.2, 0]],
      [1, [0, 1, 0]]
    ],
    'translation'
  );
  clip(
    'dent',
    [
      [0, [0]],
      [1, [1]]
    ],
    'weights',
    skinned
  );
  return d;
}

describe('glTF models', () => {
  test('node hierarchies place parts such as wheels', async () => {
    const model = await readGLB(await bytesOf(car()));
    const world = worldMatrices(model);
    const fl = findNode(model, 'wheel-fl');
    // car at x 10, scaled 2; body raised 0.3; wheel at (−0.8, 0, −1.3) inside the body.
    near(world[fl][12], 10 - 1.6);
    near(world[fl][13], 0.6);
    near(world[fl][14], -2.6);
    assert.equal(model.nodes[fl].parent, findNode(model, 'body'));
    assert.deepEqual(
      model.materials[0].color.map(v => Math.round(v * 10) / 10),
      [0.8, 0.1, 0.1, 1]
    );
    near(model.materials[0].roughness, 0.3);
    assert.equal(model.meshes[0].primitives[0].indices.length, 6);
    near(model.meshes[0].primitives[0].bounds[3], Math.hypot(1, 0.5, 2));
  });

  test('meshoptimizer-compressed and quantised files read back the same shape', async () => {
    const plain = await readGLB(await bytesOf(car()));
    const document = car();
    await document.transform(quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const packed = await bytesOf(document);
    assert(splitGLB(packed).json.extensionsRequired.includes('EXT_meshopt_compression'));
    await assert.rejects(readGLB(packed), /meshoptimizer decoder/);
    const model = await readGLB(packed, { meshopt: MeshoptDecoder });
    const a = worldMatrices(plain),
      b = worldMatrices(model);
    // Quantisation moves the mesh into node transforms, so compare where vertices end up.
    const where = (m, w, node) => {
      const p = m.meshes[m.nodes[node].mesh].primitives[0].position;
      const x = w[node];
      return [0, 1, 2].map(c => x[c] * p[3] + x[4 + c] * p[4] + x[8 + c] * p[5] + x[12 + c]);
    };
    const node = findNode(plain, 'wheel-rr');
    const p = where(plain, a, node),
      q = where(model, b, findNode(model, 'wheel-rr'));
    p.forEach((v, i) => near(v, q[i], 0.01));
  });

  test('files that need an extension the game cannot read are refused', async () => {
    const document = car();
    document.createExtension(EXTMeshoptCompression).setRequired(true);
    const glb = new Uint8Array(await bytesOf(document));
    const { json, bin } = splitGLB(glb.buffer);
    json.extensionsRequired = ['KHR_draco_mesh_compression'];
    const text = new TextEncoder().encode(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4, ' '));
    const out = new Uint8Array(12 + 8 + text.length + 8 + bin.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, 0x46546c67, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, out.length, true);
    view.setUint32(12, text.length, true);
    view.setUint32(16, 0x4e4f534a, true);
    out.set(text, 20);
    view.setUint32(20 + text.length, bin.length, true);
    view.setUint32(24 + text.length, 0x004e4942, true);
    out.set(bin, 28 + text.length);
    await assert.rejects(readGLB(out.buffer), /Unsupported glTF extensions: KHR_draco_mesh_compression/);
    await assert.rejects(readGLB(new ArrayBuffer(24)), /Not a .glb/);
  });

  test('skins bend vertices with their bones, and morph targets add their shapes', async () => {
    const model = await readGLB(await bytesOf(arm()));
    const primitive = model.meshes[0].primitives[0];
    const lower = findNode(model, 'lower'),
      skin = model.nodes[findNode(model, 'skinned')].skin;
    // At rest the skin changes nothing.
    let out = deform(primitive, [0], jointMatrices(model, skin, worldMatrices(model)));
    [...out.position].forEach((v, i) => near(v, primitive.position[i]));
    // Bend the lower bone 90° about Z: its tip (0, 2, 0) swings to (−1, 1, 0); the middle vertex is half-way.
    model.nodes[lower].rotation.set(quat([0, 0, 1], 90));
    out = deform(primitive, [0], jointMatrices(model, skin, worldMatrices(model)));
    near(out.position[6], -1);
    near(out.position[7], 1);
    near(out.position[3], 0);
    near(out.position[4], 1);
    near(out.normal[6], 0);
    near(out.normal[7], 1);
    // A dent weight of 1 pushes the middle vertex out by 0.5 before skinning.
    model.nodes[lower].rotation.set([0, 0, 0, 1]);
    out = deform(primitive, [1], jointMatrices(model, skin, worldMatrices(model)));
    near(out.position[5], 0.5);
  });
});

describe('animation', () => {
  test('keys are sampled linearly, in steps, along cubic splines, and rotations take the short way', () => {
    const channel = {
      path: 'translation',
      times: new Float32Array([0, 1, 3]),
      values: new Float32Array([0, 0, 0, 2, 0, 0, 2, 4, 0]),
      interpolation: 'LINEAR'
    };
    const out = new Float32Array(3);
    assert.deepEqual([...sampleChannel(channel, 0.5, out)], [1, 0, 0]);
    assert.deepEqual([...sampleChannel(channel, 2, out)], [2, 2, 0]);
    assert.deepEqual([...sampleChannel(channel, 9, out)], [2, 4, 0]);
    assert.deepEqual([...sampleChannel({ ...channel, interpolation: 'STEP' }, 0.9, out)], [0, 0, 0]);
    // A cubic spline with zero tangents eases: slow at the ends, exactly half-way in the middle.
    const cubic = {
      path: 'translation',
      times: new Float32Array([0, 1]),
      values: new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0]),
      interpolation: 'CUBICSPLINE'
    };
    near(sampleChannel(cubic, 0.5, out)[0], 1);
    assert(sampleChannel(cubic, 0.1, out)[0] < 0.2 * 0.5);
    const q = slerp(new Float32Array(4), quat([0, 1, 0], 10), quat([0, 1, 0], 350), 0.5);
    near(Math.abs(q[3]), 1, 1e-6);
  });

  test('crossfades move smoothly from one clip to the next without dipping to the rest pose', async () => {
    const model = await readGLB(await bytesOf(arm()));
    const lower = findNode(model, 'lower');
    const mixer = createMixer(model);
    mixer.play('lift', { fade: 0, loop: false });
    mixer.update(0.5);
    near(model.nodes[lower].translation[1], 2);
    mixer.play('breathe', { fade: 1 });
    const heights = [];
    for (let i = 0; i < 12; i++) {
      mixer.update(0.1);
      heights.push(model.nodes[lower].translation[1]);
    }
    // Half-way through the fade: lift holds 3, breathing is at 1.2, each at half weight. A fade that leaked the rest
    // pose (y = 1) in would read 1.6.
    near(heights[4], 2.1, 1e-3);
    assert(
      heights.every((h, i) => !i || Math.abs(h - heights[i - 1]) < 0.35),
      'no jumps: ' + heights.map(h => h.toFixed(2))
    );
    assert.equal(mixer.layers.length, 1, 'the faded clip is removed');
  });

  test('additive layers add on top, masks keep a clip to its bones, and morph weights animate', async () => {
    const model = await readGLB(await bytesOf(arm()));
    const lower = findNode(model, 'lower'),
      upper = findNode(model, 'upper'),
      skinned = findNode(model, 'skinned');
    const mixer = createMixer(model);
    mixer.play('lift', { fade: 0, loop: false });
    mixer.play('breathe', { fade: 0, additive: true });
    mixer.update(0.5);
    // lift at 0.5 s gives y = 2; breathing at 0.5 s adds 0.2 over its own first frame.
    near(model.nodes[lower].translation[1], 2.2);
    const masked = createMixer(model);
    masked.play('bend', { fade: 0, bones: ['upper'], loop: false });
    masked.update(1);
    near(model.nodes[lower].rotation[3], Math.cos(Math.PI / 4), 1e-3);
    // A new mixer takes the model's current pose as its rest pose.
    model.nodes[upper].rotation.set([0, 0, 0, 1]);
    model.nodes[lower].rotation.set([0, 0, 0, 1]);
    const onlyOther = createMixer(model);
    onlyOther.play('bend', { fade: 0, bones: ['skinned'], loop: false });
    onlyOther.update(1);
    near(model.nodes[lower].rotation[3], 1);
    const dent = createMixer(model);
    dent.play('dent', { fade: 0, loop: false });
    dent.update(0.75);
    near(model.nodes[skinned].weights[0], 0.75);
  });
});
