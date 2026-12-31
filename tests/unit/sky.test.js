import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { decodeHDR, evalSH, irradianceSH, rawKTX2, texelDirection } from '../../tools/sky.mjs';
import { overcastAmount, readRawKTX2, skyLighting, skyYaw, SKY_FOR_DAY } from '../../timberline-sky.js';
import { manifest } from '../../assets/manifest.js';

const near = (a, b, tolerance, what) => assert(Math.abs(a - b) <= tolerance, `${what}: ${a} is not near ${b}`);

describe('sky pictures (task 33)', () => {
  test('raw KTX2 files are read back exactly', () => {
    const data = Uint8Array.from({ length: 4 * 8 * 4 }, (_, i) => (i * 37) % 256);
    const file = rawKTX2(4, 8, data);
    const read = readRawKTX2(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
    assert.equal(read.width, 4);
    assert.equal(read.height, 8);
    assert.deepEqual([...read.data], [...data]);
    assert.throws(() => readRawKTX2(new Uint8Array(200).buffer), /not a KTX2/);
  });

  test('Radiance files decode, flat and run-length encoded', () => {
    const header = '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 8\n';
    // 0.5, 1 and 2 in each channel: mantissa 128 with exponents 128, 129 and 130.
    const flat = [...Array(8)].flatMap((_, i) => [128, 128, 128, 128 + (i % 3)]);
    const a = decodeHDR(Uint8Array.from([...Buffer.from(header), ...flat]));
    assert.deepEqual([...a.rgb.slice(0, 9)], [0.5, 0.5, 0.5, 1, 1, 1, 2, 2, 2]);
    // The same scanline, run-length encoded: one run per channel.
    const rle = [2, 2, 0, 8, 136, 128, 136, 128, 136, 128, 136, 129];
    const b = decodeHDR(Uint8Array.from([...Buffer.from(header), ...rle]));
    assert.deepEqual([...b.rgb.slice(0, 3)], [1, 1, 1]);
  });

  test('a white sky lights every direction with 1; a sky lit from above lights tops more', () => {
    const w = 32,
      h = 16,
      white = new Float32Array(w * h * 3).fill(1);
    const sh = irradianceSH(white, w, h);
    for (const n of [
      [0, 1, 0],
      [1, 0, 0],
      [0, -1, 0]
    ])
      evalSH(sh, n).forEach(v => near(v, 1, 0.03, 'white sky ' + n));
    const top = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) if (texelDirection(x, y, w, h)[1] > 0) top.fill(1, (y * w + x) * 3, (y * w + x) * 3 + 3);
    const lit = irradianceSH(top, w, h);
    assert(evalSH(lit, [0, 1, 0])[0] > 0.9 && evalSH(lit, [0, -1, 0])[0] < 0.1);
  });

  test('the picture is turned so its sun sits under the game sun', () => {
    const picture = [Math.sin(1), 0.3, Math.cos(1)],
      game = [Math.sin(-0.5), 0.8, Math.cos(-0.5)];
    const yaw = skyYaw(picture, game);
    // The shader looks the picture up at the game direction turned by yaw.
    const turned = [game[0] * Math.cos(yaw) + game[2] * Math.sin(yaw), game[2] * Math.cos(yaw) - game[0] * Math.sin(yaw)];
    near(Math.atan2(turned[0], turned[1]), 1, 1e-9, 'sun azimuth');
    assert.equal(skyYaw(null, game), 0);
  });

  test('weather moves towards the overcast sky; Low, night and tunnels keep the procedural sky', () => {
    assert.equal(overcastAmount({ cover: 0.05, fog: 0.0031 }), 0);
    assert.equal(overcastAmount({ cover: 0.45, fog: 0.0118 }), 1);
    assert.equal(overcastAmount({ cover: 0.13, fog: 0.026 }), 1, 'mountain fog');
    const skies = new Map(
      Object.entries(manifest.assets)
        .filter(([, e]) => e.type === 'sky')
        .map(([id, e]) => [id, { sky: e.outputs[0].sky }])
    );
    assert.equal(skies.size, 5, 'five skies are built');
    for (const name of Object.keys(SKY_FOR_DAY)) if (SKY_FOR_DAY[name]) assert(skies.has(SKY_FOR_DAY[name]), name);
    const air = {
      top: [0.5, 0.6, 0.8],
      mid: [0.7, 0.8, 0.9],
      low: [0.8, 0.85, 0.9],
      ambient: [0.3, 0.35, 0.45],
      bounce: [0.4, 0.42, 0.45],
      fog: [0.7, 0.75, 0.8],
      sun: [1, 1, 1]
    };
    const sun = [-0.38, 0.83, -0.39];
    const lit = skyLighting({ name: 'Midday' }, { cover: 0.05 }, skies, air, sun, { detail: 2, night: 0 });
    assert.equal(lit.strength, 1);
    assert.equal(lit.a, 'sky-midday');
    assert(lit.reflect > 0 && lit.diffuse[0] > 0 && lit.sh.length === 27);
    for (const [day, options] of [
      [{ name: 'Midday' }, { detail: 0, night: 0 }],
      [{ name: 'Night' }, { detail: 2, night: 1 }],
      [{ name: 'Midday' }, { detail: 2, night: 0, tunnel: true }]
    ])
      assert.equal(skyLighting(day, {}, skies, air, sun, options).strength, 0, JSON.stringify([day, options]));
    assert.equal(skyLighting({ name: 'Midday' }, {}, new Map(), air, sun, { detail: 2, night: 0 }).strength, 0, 'no files');
  });
});
