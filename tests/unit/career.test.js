import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Workshop parts change acceleration, braking and grip; workshop prices and saves are checked. Moved from tests/build09.cjs.
const modules = await gameModules('rally-damage', 'rally-garage', 'rally-physics', 'rally-career');
function testWorkshop() {
  const context = { window: {} };
  for (const name of ['rally-damage', 'rally-garage', 'rally-physics', 'rally-career'])
    Object.assign(context.window, modules(name + '.js'));
  const { rallyCareer: career, rallyGarage: garage, timberlinePhysics: physics } = context.window;
  const save = career.validate(null);
  assert.deepEqual(Array.from(save.owned), [true, false, false, false]);
  assert(!career.open(save, 1));
  assert(!career.buyCar(save, 1));
  const run = (spec, initial, input, surface, done, max = 20) => {
    const car = { ...physics.makeMotion(), speed: initial, spec, tire: garage.tires[spec.tire] };
    let t = 0,
      d = 0;
    while (t < max && !done(car)) {
      physics.step(car, input, surface, physics.STEP);
      t += physics.STEP;
      d += (car.speed / 3.6) * physics.STEP;
    }
    return { time: t, distance: d, speed: car.speed, rate: car.yawRate };
  };
  const base = career.spec(save, 0, []);
  const ecu = career.spec(save, 0, ['engine']),
    brakes = career.spec(save, 0, ['brakes']),
    gearbox = career.spec(save, 0, ['transmission']);
  const accelerate = spec => run(spec, 0, { gas: true }, 'snow', car => car.speed >= 100);
  const stop = (spec, surface) => run(spec, 100, { brake: true }, surface, car => car.speed <= 0);
  assert(accelerate(ecu).time < accelerate(base).time);
  assert(accelerate(gearbox).time < accelerate(base).time && gearbox.cap < base.cap);
  assert(stop(brakes, 'snow').distance < stop(base, 'snow').distance);
  assert(stop(career.spec(save, 0, ['tires']), 'ice').distance < stop(base, 'ice').distance);
  assert(
    run(career.spec(save, 0, ['suspension', 'deep']), 0, { gas: true }, 'offroad', () => false, 5).speed >
      run(base, 0, { gas: true }, 'offroad', () => false, 5).speed
  );
  assert.equal(Math.round(stop(base, 'snow').distance) + ' m', garage.stats(0, 0, null, base)[2][1]);
  const before = save.tc;
  assert(career.install(save, 'engine'));
  assert.equal(save.tc, before - career.parts.engine.cost);
  assert(career.install(save, 'engine') && career.install(save, 'engine'));
  assert.equal(save.tc, before - career.parts.engine.cost);
  assert.equal(career.validate({ version: 1, tc: -25, parts: [{ includes: 1 }], tunes: [{ steer: 400 }] }).tunes[0].steer, 100);
  const outcome = {
    attempt: ++save.attempt,
    finished: true,
    valid: false,
    eligibleBest: true,
    round: 0,
    best: 55000,
    place: 1,
    health: 100,
    recoveries: 0,
    drift: 0
  };
  assert.equal(career.settle(save, 0, outcome), null);
  assert(career.settle(save, 0, { ...outcome, valid: true }).xp > 0);
  assert.equal(career.settle(save, 0, { ...outcome, valid: true }), null);
  // Checked: controlled acceleration, braking, ice tires, deep-snow suspension, gearing, workshop prices and save validation
}

test('Workshop parts change acceleration, braking and grip; workshop prices and saves are checked', testWorkshop);
