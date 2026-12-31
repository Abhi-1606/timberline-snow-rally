import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Wheel trails sit under the hubs, stop in the air, and spray grows with speed and wheel slip. Moved from tests/build19.cjs.
const modules = await gameModules('rally-damage', 'rally-effects');
test('Wheel trails sit under the hubs, stop in the air, and spray grows with speed and wheel slip', () => {
  const box = { window: {} };
  for (const f of ['rally-damage.js', 'rally-effects.js']) Object.assign(box.window, modules(f));
  const hash = n => (((Math.sin(n) * 1000) % 1) + 1) % 1;
  function effects(car, steps = 12) {
    const system = box.window.createTimberlineEffects(hash);
    let out;
    const pivots = [
      [-0.9, 1.2],
      [0.9, 1.2],
      [-0.9, -1.2],
      [0.9, -1.2]
    ].map(([x, z], i) => ({ x, z, front: i < 2 }));
    const player = { throttle: 1, brake: 0, slip: 0, recoveryStamp: 0, distance: 0, surface: 'snow', ...car };
    for (let i = 0; i < steps; i++) {
      player.distance = i * 9;
      out = system.update(
        {
          player,
          pivots,
          dt: 0.05,
          time: i * 200,
          state: 'racing',
          motion: true,
          eye: [0, 2, 0],
          position: [0, 0, i],
          right: [1, 0, 0],
          forward: [0, 0, 1],
          ground: () => 0,
          unitsPerMeter: 9
        },
        (x, y, z) => [x, y, z + i]
      );
    }
    return { tracks: Array.from(out.tracks), spray: out.plume.length / 6 };
  }
  const wheels = (slip = 0, contact = 1) => Array.from({ length: 4 }, () => ({ surface: 'snow', grip: 0.79, contact, load: 0.25, slip }));
  const roll = effects({ speed: 90, wheels: wheels() });
  const sides = roll.tracks.filter((_, i) => i % 6 === 0);
  assert(
    sides.every(x => Math.abs(Math.abs(x) - 0.9) < 0.13),
    'trails stay under the hubs'
  );
  assert.equal(roll.tracks.length / 36, 44, 'four wheels each leave a ribbon');
  assert.equal(effects({ speed: 90, wheels: wheels(0, 0) }).tracks.length, 0, 'airborne wheels leave no trail');
  assert(effects({ speed: 90, wheels: wheels(0.6) }).spray > roll.spray * 1.4, 'wheelspin throws more snow');
  assert(effects({ speed: 25, wheels: wheels() }).spray < roll.spray * 0.6, 'slow wheels throw less snow');
  assert(
    effects({ speed: 90, surface: 'asphalt', wheels: wheels().map(w => ({ ...w, surface: 'asphalt' })) }).spray < roll.spray * 0.4,
    'asphalt throws little snow'
  );
});
