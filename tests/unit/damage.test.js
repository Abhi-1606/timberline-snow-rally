import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Damage zones, dents, the four damage modes, physical penalties, swept barriers and service saves. Moved from tests/damage.cjs.
const modules = await gameModules('rally-physics', 'rally-garage', 'rally-damage', 'rally-cars');

test('Damage zones, dents, the four damage modes, physical penalties, swept barriers and service saves', () => {
  const box = { window: {} };
  for (const source of ['rally-physics.js', 'rally-garage.js', 'rally-damage.js', 'rally-cars.js'])
    Object.assign(box.window, modules(source));
  const { rallyDamage: D, timberlinePhysics: P, rallyGarage: G } = box.window;
  const impacts = [
    ['front', { nx: 0, nz: -1, type: 'tree', offset: -1 }, 'engine', 'transmission'],
    ['rear', { nx: 0, nz: 1, type: 'building' }, 'transmission', 'glass'],
    ['right', { nx: -1, nz: 0, type: 'vehicle' }, 'tires', 'engine']
  ];
  for (const [zone, contact, affected, unaffected] of impacts) {
    const damage = D.clean();
    assert.equal(D.impact(damage, 0.45, contact), zone);
    assert(damage[affected] > 0 && damage[unaffected] === 0);
    const look = D.appearance(damage),
      place = { front: 0, rear: 1, left: 2, right: 3 }[zone];
    assert(look.dent[place] > 0.3, 'the hit side is dented');
    assert(
      look.dent.every((d, i) => i === place || d === 0),
      'the other sides stay whole'
    );
  }
  // Damage builds up: dents deepen, the bumper hangs and then falls, lamps die, steam comes before smoke.
  {
    const condition = D.clean();
    let last = 0,
      seen = [],
      vapour = [];
    assert.equal(D.appearance(condition).dent.join(), '0,0,0,0');
    assert.equal(D.appearance(null).front, 'on');
    for (let i = 0; i < 9; i++) {
      D.impact(condition, 0.14, { nx: 0, nz: -1, type: 'tree', offset: -1 });
      const look = D.appearance(condition);
      assert(look.dent[0] >= last);
      last = look.dent[0];
      seen.push(look.front);
      vapour.push(look.smoke > 0.05 ? 'smoke' : look.steam > 0.05 ? 'steam' : 'none');
    }
    assert.deepEqual([...new Set(seen)], ['on', 'hanging', 'gone']);
    assert(vapour.indexOf('steam') >= 0 && vapour.indexOf('steam') < vapour.indexOf('smoke'));
    assert.equal(D.appearance(condition).lamps.join(), '0,1', 'only the lamp that was hit goes out');
    assert(D.appearance(condition).glass > 0.5);
  }
  const run = (input, condition, mode, speed = 0) => {
    const car = { ...P.makeMotion(), speed, spec: G.cars[0], damageFactors: D.factors(condition, mode) };
    for (let i = 0; i < 204; i++) P.step(car, input, 'snow', P.STEP);
    return car;
  };
  const faults = D.validate({ engine: 0.8, brakes: 0.8, steering: 0.8, tires: 0.8, suspension: 0.8, transmission: 0.8 });
  assert.equal(run({ gas: true }, faults, 0).speed, run({ gas: true }, faults, 1).speed);
  assert(run({ gas: true }, faults, 2).speed < run({ gas: true }, faults, 1).speed);
  assert(run({ gas: true }, faults, 3).speed < run({ gas: true }, faults, 2).speed);
  assert(run({ brake: true }, faults, 3, 100).speed > run({ brake: true }, D.clean(), 3, 100).speed);
  assert(run({ right: true }, faults, 3, 64).yawRate < run({ right: true }, D.clean(), 3, 64).yawRate);
  const wall = { x: 0, z: 0, wide: 3, long: 1, yaw: 0, type: 'building', id: 'wall' };
  const front = P.sweepObstacle([0, -5], [0, 3], [wall], 0.55);
  assert(front && front.nz === -1 && front.t < 0.5);
  const side = P.sweepObstacle([5, 0], [0, 0], [wall], 0.55);
  assert(side && side.nx === 1);
  assert.equal(P.sweepObstacle([4, -5], [4, 3], [wall], 0.55), null);
  const a = P.impactResponse(100, 0, 0, -1, 'building', 1.25),
    b = P.impactResponse(100, 0, 0, -1, 'snowbank', 0.85);
  assert(a.impact > b.impact);
  assert(Number.isFinite(a.speed));
  assert.equal(D.service({ version: 1, cars: [{ health: -200, condition: { engine: 5 } }] }).cars[0].health, 0);
  assert.equal(D.service({ version: 1, cars: [{ health: 70, condition: { engine: 5 } }] }).cars[0].condition.engine, 1);
  // Checked: front/rear/side damage, visual deformation, four damage modes, physical penalties, swept barriers and service validation
});
