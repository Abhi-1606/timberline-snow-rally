import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { createFleetMeshes, createTruckExtras, letters, textWidth } from '../../timberline-fleet.js';

// Collects quads as plain corner lists, the way the scene's mesh builder receives them.
const kit = () => {
  const built = [];
  return {
    built,
    quad: (out, a, b, c, d, color) => out.push({ points: [a, b, c, d], color }),
    mesh: quads => {
      built.push(quads);
      return { quads };
    },
    rgb: hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  };
};
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normal = ({ points: [a, b, , d] }) => cross(sub(b, a), sub(d, a));

describe('safety fleet', () => {
  test('block letters: one quad per lit pixel, centred, facing out of the side they are written on', () => {
    const { quad } = kit();
    const out = [];
    letters(quad, out, 'I', [1, 0, 0], [0, 0, 1], [0, 1, 0], 0.1, [1, 1, 1]);
    assert.equal(out.length, 9, 'an I has nine lit pixels');
    const xs = out.flatMap(q => q.points.map(p => p[2]));
    assert(Math.abs(Math.min(...xs) + Math.max(...xs)) < 1e-9, 'centred on the given point');
    // Written on the right flank (+x) running forward: every pixel faces +x, so it reads from outside.
    assert(out.every(q => normal(q)[0] > 0));
    const left = [];
    letters(quad, left, 'RESCUE', [-1, 0, 0], [0, 0, -1], [0, 1, 0], 0.1, [1, 1, 1]);
    assert(
      left.every(q => normal(q)[0] < 0),
      'the left flank faces -x'
    );
    assert.equal(textWidth('RESCUE'), 23);
  });

  test('every vehicle has wheels, flashing light-bar banks and lit lamps', () => {
    const k = kit();
    const fleet = createFleetMeshes(k);
    for (const [name, v] of Object.entries(fleet)) {
      assert.equal(v.wheels.length, 4, name + ' wheels');
      assert(v.radius > 0.3 && v.radius < 0.45, name + ' wheel size');
      assert(v.barA.quads.length > 0 && v.barB.quads.length > 0, name + ' light bar');
      assert(v.head.quads.length && v.tail.quads.length && v.brake.quads.length, name + ' lamps');
      // Lit lenses keep their hue: the brightest channel is 1, never more.
      for (const q of [...v.barA.quads, ...v.head.quads]) assert(Math.abs(Math.max(...q.color) - 1) < 1e-9);
      // Well inside the brief's 20–30k triangle budget for service vehicles.
      assert(v.body.quads.length * 2 < 30000, name + ' triangles');
    }
  });

  test('the recovery truck gets outriggers, work lamps and its lettering', () => {
    const extras = createTruckExtras(kit());
    for (const part of ['beam', 'leg', 'lampHead', 'lampLit', 'marks']) assert(extras[part].quads.length > 0, part);
    // "RESCUE" on both doors and "TIMBERLINE RALLY RESCUE" on both rails.
    const pixels = text => [...text].reduce((n, ch) => n + (ch === ' ' ? 0 : 1), 0);
    assert(extras.marks.quads.length > (pixels('RESCUE') + pixels('TIMBERLINE RALLY RESCUE')) * 2 * 5);
  });
});
