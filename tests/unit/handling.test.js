import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Normal steering, drift recovery, tyre surfaces, handling presets and identical fixed steps at 30, 60 and 144 Hz. Moved from tests/build16.cjs.
const modules = await gameModules('rally-physics');
test('Normal steering, drift recovery, tyre surfaces, handling presets and identical fixed steps at 30, 60 and 144 Hz', () => {
  const context = { window: {} };
  Object.assign(context.window, modules('rally-physics.js'));
  const physics = context.window.timberlinePhysics;
  function maneuver(surface, handling, hz) {
    const car = { ...physics.makeMotion(), speed: 90 };
    let carry = 0,
      ticks = 0,
      normal,
      drift;
    for (let frame = 0; frame < hz * 2; frame++) {
      carry += 1 / hz;
      while (carry + 1e-10 >= physics.STEP) {
        const input =
          ticks < 66 ? { steer: 0.38, gas: 0.36 } : ticks < 145 ? { steer: 0.9, handbrake: true } : ticks < 175 ? { steer: -0.5 } : {};
        physics.step(car, input, surface, physics.STEP, 1, { handling });
        carry -= physics.STEP;
        if (++ticks === 66) normal = Math.abs(car.slip);
        if (ticks === 145) drift = Math.abs(car.slip);
      }
    }
    return { normal, drift, end: Math.abs(car.slip), ticks };
  }
  const snow = maneuver('snow', 1, 60);
  assert(snow.normal < 0.06 && snow.drift > 0.3 && snow.end < 0.025);
  for (const hz of [30, 144]) assert.deepEqual(maneuver('snow', 1, hz), snow);
  assert(maneuver('loose', 1, 60).normal > snow.normal);
  assert(maneuver('ice', 1, 60).normal > maneuver('loose', 1, 60).normal);
  assert(maneuver('snow', 0, 60).normal < snow.normal && maneuver('snow', 2, 60).normal > snow.normal);
  // Checked: normal steering, drift recovery, tire surfaces, presets and identical fixed steps at 30/60/144 Hz.
});
