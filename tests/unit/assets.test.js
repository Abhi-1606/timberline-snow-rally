import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { Document, NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import { budgets, buildModel, inspectModel, ktx2Size, overBudget, textureToKTX2 } from '../../tools/asset-pipeline.mjs';

// A picture with detail (one flat colour would be replaced by a plain material colour).
const noisy = (width, height) => {
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 2654435761) >>> 24;
  return sharp(pixels, { raw: { width, height, channels: 3 } });
};

// A UV sphere with about 2 × rings × segments triangles and a 1500 px texture, as an artist's original might be.
async function sphere(rings, segments) {
  const document = new Document();
  const buffer = document.createBuffer();
  const position = [],
    uv = [],
    index = [];
  for (let r = 0; r <= rings; r++)
    for (let s = 0; s <= segments; s++) {
      const a = (r / rings) * Math.PI,
        b = (s / segments) * Math.PI * 2;
      position.push(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b));
      uv.push(s / segments, r / rings);
    }
  for (let r = 0; r < rings; r++)
    for (let s = 0; s < segments; s++) {
      const i = r * (segments + 1) + s;
      index.push(i, i + segments + 1, i + 1, i + 1, i + segments + 1, i + segments + 2);
    }
  const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const image = await noisy(1500, 1500).png().toBuffer();
  const texture = document.createTexture('paint').setImage(new Uint8Array(image)).setMimeType('image/png');
  const material = document.createMaterial('paint').setBaseColorTexture(texture);
  const primitive = document
    .createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(position)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uv)))
    .setIndices(accessor('SCALAR', new Uint32Array(index)))
    .setMaterial(material);
  const mesh = document.createMesh('ball').addPrimitive(primitive);
  document.createScene().addChild(document.createNode('ball').setMesh(mesh));
  return new NodeIO().writeBinary(document);
}

describe('asset pipeline', () => {
  test('models get LODs within budget, compressed meshes and KTX2 textures', { timeout: 60000 }, async () => {
    const source = await sphere(70, 100);
    const { lods, triangles } = await buildModel(source, 'prop');
    assert.equal(lods.length, 3);
    assert(triangles[0] > 13000, 'LOD 0 keeps every triangle: ' + triangles[0]);
    assert(triangles[1] <= budgets.prop.triangles[1] && triangles[1] > budgets.prop.triangles[1] * 0.5, 'LOD 1: ' + triangles[1]);
    assert(triangles[2] <= budgets.prop.triangles[2] && triangles[2] > 100, 'LOD 2: ' + triangles[2]);
    for (const [level, bytes] of lods.entries()) {
      const json = JSON.parse(
        new TextDecoder().decode(bytes.slice(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)))
      );
      assert(json.extensionsRequired.includes('EXT_meshopt_compression'), 'meshes are compressed');
      assert(json.extensionsRequired.includes('KHR_texture_basisu'), 'textures are KTX2');
      assert(
        json.images.every(i => i.mimeType === 'image/ktx2'),
        'no PNG left'
      );
      const seen = await inspectModel(bytes);
      assert.equal(seen.triangles, triangles[level]);
      assert(seen.texture <= budgets.prop.texture >> level, 'texture shrinks with each LOD: ' + seen.texture);
    }
    assert(lods[2].length < lods[0].length / 2, 'the far LOD is much smaller');
    // LOD 0 here is over the prop budget, and the check says so.
    assert.equal(overBudget({ name: 'ball.glb', kind: 'prop', lod: 0, triangles: triangles[0], texture: 1024 }).length, 1);
    assert.deepEqual(overBudget({ name: 'ball-lod1.glb', kind: 'prop', lod: 1, triangles: triangles[1], texture: 512 }), []);
  });

  test('textures are no larger than their budget and keep their shape', { timeout: 60000 }, async () => {
    const wide = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#cde' } })
      .jpeg()
      .toBuffer();
    const { bytes, width, height } = await textureToKTX2(new Uint8Array(wide), { size: 2048 });
    assert.deepEqual([width, height], [2048, 1024]);
    assert.deepEqual(ktx2Size(bytes), [2048, 1024]);
    assert.equal(new TextDecoder().decode(bytes.slice(1, 7)), 'KTX 20');
    const small = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#808' } })
      .png()
      .toBuffer();
    assert.deepEqual(ktx2Size((await textureToKTX2(new Uint8Array(small), { size: 1024, normal: true })).bytes), [256, 256]);
  });

  test('budgets cover every kind and catch oversized textures', () => {
    for (const kind of Object.keys(budgets)) assert(budgets[kind].texture <= 2048);
    assert.equal(overBudget({ name: 'face.ktx2', kind: 'person', lod: 0, texture: 2048 }).length, 1);
    assert.equal(overBudget({ name: 'x', kind: 'spaceship', lod: 0, texture: 1 }).length, 1);
  });
});
