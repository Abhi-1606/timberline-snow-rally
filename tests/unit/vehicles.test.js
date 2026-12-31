import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Four drivetrains on seven surfaces with weather and assists, tyres, suspension, flight, landing and test-drive figures. Moved from tests/build11.cjs.
const modules = await gameModules('rally-tracks', 'rally-garage', 'rally-physics', 'rally-testing', 'rally-damage', 'rally-career');
function testDynamics() {
  const context = { window: {} };
  for (const module of ['rally-tracks', 'rally-garage', 'rally-physics', 'rally-testing', 'rally-damage', 'rally-career']) {
    Object.assign(context.window, modules(module + '.js'));
  }
  const { timberlinePhysics: p, rallyGarage: g, rallyTracks: tracks, rallyTesting: testing, rallyCareer: career } = context.window;
  const driver = (spec, tire = 0) => ({ ...p.makeMotion(), spec, tire: g.tires[tire] });
  function drive(car, time, input, surface, conditions = {}) {
    let distance = 0;
    for (let i = 0; i < Math.round(time / p.STEP); i++)
      distance += p.step(car, input, surface, p.STEP, 1, { ratio: 1, ...conditions }).travel;
    return distance;
  }
  const surfaces = ['snow', 'loose', 'offroad', 'ice', 'gravel', 'wood', 'asphalt'];
  const snowTimes = [];
  for (const spec of g.cars) {
    for (const surface of surfaces) {
      for (const grip of [1, 0.84]) {
        const automatic = driver(spec),
          manual = driver(spec, 1);
        manual.manualGear = 2;
        drive(automatic, 3, { gas: 1 }, surface, { grip, assists: { traction: true, abs: true } });
        drive(manual, 3, { gas: 0.72, right: true }, surface, { grip, assists: { manual: true } });
        assert(Math.abs(automatic.speed) > 8 && Number.isFinite(manual.speed), spec.name + ' · ' + surface);
        assert.equal(manual.gear, 2);
        assert(automatic.wheels.every(wheel => wheel.contact >= 0 && Number.isFinite(wheel.slip)));
        const before = automatic.speed;
        drive(automatic, 0.45, { brake: 0.8 }, surface, { grip, assists: { abs: true } });
        assert(automatic.speed < before);
      }
    }
    const onSnow = driver(spec);
    drive(onSnow, 3, { gas: 1 }, 'snow');
    snowTimes.push(Math.round(onSnow.speed * 100) / 100);
  }
  assert.equal(new Set(snowTimes).size, 4);
  assert.equal(tracks.courses[1].surface(tracks.courses[1].length * 0.085, 0), 'wood');
  const stop = (surface, tire) => {
    const car = { ...driver(g.cars[0], tire), speed: 100 };
    let m = 0;
    for (let i = 0; car.speed > 0.1 && i < 1200; i++) m += drive(car, p.STEP, { brake: 1 }, surface, { assists: { abs: true } });
    return m;
  };
  assert(stop('asphalt', 0) < stop('wood', 0));
  assert(stop('wood', 0) < stop('ice', 0));
  assert(stop('ice', 1) < stop('ice', 0));
  assert(stop('ice', 2) > stop('ice', 0));
  const neutral = { ...driver(g.cars[0]), speed: 90, manualGear: 0 };
  const inGear = { ...driver(g.cars[0]), speed: 90, manualGear: 3 };
  drive(neutral, 2, {}, 'snow', { assists: { manual: true } });
  drive(inGear, 2, {}, 'snow', { assists: { manual: true } });
  assert(inGear.speed < neutral.speed);
  const edge = tracks.courses[0],
    split = { ...driver(g.cars[0]), distance: edge.length * 0.175, x: 0, yaw: 0, speed: 62 };
  const samples = p.sampleRoad(split, edge).samples;
  assert.deepEqual(
    Array.from(samples, w => w.surface),
    ['ice', 'ice', 'snow', 'snow']
  );
  drive(split, 0.35, { gas: 0.7, right: true }, 'ice', { samples });
  assert(split.wheels[0].grip < split.wheels[2].grip && split.wheels[0].load !== split.wheels[1].load);
  const bump = driver(g.cars[3]);
  const uneven = Array.from({ length: 4 }, (_, i) => ({ height: i === 0 ? 0.16 : 0, surface: 'snow' }));
  drive(bump, 0.35, { gas: 0.45 }, 'snow', { samples: uneven });
  assert(bump.wheels[0].compression > bump.wheels[1].compression + 0.04);
  let flight = false,
    landed = false;
  for (let i = 0; i < 160; i++) {
    const height = i < 30 ? 0 : i < 52 ? (i - 30) * -0.032 : -0.704;
    for (const wheel of uneven) wheel.height = height;
    p.step(bump, { gas: 0.5 }, 'snow', p.STEP, 1, { samples: uneven });
    flight ||= bump.airborne;
    landed ||= bump.landing > 0;
    if (bump.airborne) assert(bump.wheels.some(wheel => wheel.contact < 0.5));
  }
  assert(flight && landed, 'crest loses contact and lands');
  const fixed = fps => {
    const car = driver(g.cars[2]);
    let remainder = 0,
      n = 0;
    for (let i = 0; i < fps * 5; i++) {
      remainder += 1 / fps;
      while (remainder + 1e-9 >= p.STEP) {
        p.step(car, { gas: 0.75, right: n++ > 280 }, 'snow', p.STEP);
        remainder -= p.STEP;
      }
    }
    return [car.speed, car.slip, car.yawRate];
  };
  assert.deepEqual(fixed(30), fixed(60));
  assert.deepEqual(fixed(60), fixed(144));
  const measure = driver(g.cars[0]),
    run = testing.create();
  for (let i = 1; i <= 2000 && run.stop === null; i++) {
    const input = { gas: run.acceleration === null ? 1 : 0, brake: run.acceleration === null ? 0 : 1 };
    const { travel } = p.step(measure, input, 'snow', p.STEP, 1, { ratio: 1 });
    testing.measure(run, measure, input, Math.abs(travel), i * p.STEP * 1000, p.STEP);
  }
  assert(run.acceleration > 2500 && run.stop > 25 && run.peak >= 100);
  const saved = career.validate(null);
  saved.bests['0:0'] = 70000;
  const result = {
    attempt: ++saved.attempt,
    finished: true,
    valid: true,
    eligibleBest: true,
    place: 1,
    round: 0,
    best: 75000,
    health: 100,
    recoveries: 0,
    drift: 0,
    physics: 11
  };
  assert(!career.settle(saved, 0, result).improved);
  assert.equal(saved.bests['0:0'], 70000);
  assert.equal(saved.bests['11:0:0'], 75000);
  assert.equal(career.validate(saved).bests['11:0:0'], 75000);
  // Checked: all four drivetrains, seven surfaces, weather and assists, split grip, tire trade-offs, suspension, flight and landing, matching fixed-step results, live test calculations and legacy career laps
}

test(
  'Four drivetrains on seven surfaces with weather and assists, tyres, suspension, flight, landing and test-drive figures',
  testDynamics
);
