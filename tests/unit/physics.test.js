import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Physics, surfaces, effects, cars, courses, assists, AI pace, ghosts and snowfall. Moved from tests/physics.cjs.
const modules = await gameModules(
  'rally-physics',
  'rally-damage',
  'rally-effects',
  'rally-cars',
  'rally-garage',
  'rally-tracks',
  'rally-competition'
);

test('Physics, surfaces, effects, cars, courses, assists, AI pace, ghosts and snowfall', () => {
  const physicsContext = { window: {} };
  Object.assign(physicsContext.window, modules('rally-physics.js'));
  const P = physicsContext.window.timberlinePhysics;
  function step(car, seconds, keys, surface = 'snow') {
    for (let i = 0; i < Math.round(seconds / P.STEP); i++) P.step(car, keys, surface, P.STEP);
    return car;
  }
  const throttle = P.makeMotion();
  step(throttle, 3, { gas: true });
  assert.ok(throttle.speed > 70 && throttle.speed < 100 && throttle.gear >= 2);
  assert.ok(step({ ...throttle }, 0.65, { brake: true }).speed < step({ ...throttle }, 0.65, {}).speed - 12);
  assert.ok(step(P.makeMotion(), 0.85, { brake: true }).gear === -1);
  const low = step({ ...P.makeMotion(), speed: 32 }, 0.3, { right: true });
  const high = step({ ...P.makeMotion(), speed: 196 }, 0.3, { right: true });
  assert.ok(low.yawRate > high.yawRate && high.yawRate > 0.44);
  const ice = step({ ...P.makeMotion(), speed: 119 }, 0.65, { right: true }, 'ice');
  const snow = step({ ...P.makeMotion(), speed: 119 }, 0.65, { right: true }, 'snow');
  assert.ok(ice.yawRate < snow.yawRate && ice.grip < snow.grip);
  assert.ok(
    step({ ...P.makeMotion(), speed: 119 }, 0.65, {}, 'offroad').speed <
      step({ ...P.makeMotion(), speed: 119 }, 0.65, {}, 'snow').speed - 10
  );
  const slips = [];
  for (const side of ['left', 'right']) {
    const car = step({ ...P.makeMotion(), speed: 123 }, 0.63, { [side]: true, handbrake: true });
    const driftSpeed = car.speed;
    slips.push(car.slip);
    assert.ok(Math.abs(car.slip) > 0.31 && driftSpeed > 95 && Math.abs(car.yawRate) < 1.48);
    const brake = step({ ...P.makeMotion(), speed: 123 }, 0.63, { [side]: true, brake: true });
    assert.ok(driftSpeed > brake.speed + 4);
    step(car, 0.25, { [side === 'left' ? 'right' : 'left']: true });
    step(car, 0.72, {});
    assert.ok(Math.abs(car.slip) < 0.12 && Math.abs(car.yawRate) < 0.05);
  }
  assert.ok(Math.abs(slips[0] + slips[1]) < 1e-9);
  assert.deepEqual(
    [9, 30, 60, 90, 120, 600].map(v => P.damageForImpact(v)),
    [0, 5, 12, 18, 20, 20]
  );
  assert.ok(P.damageForImpact(47) < P.damageForImpact(85));

  const Ebox = { window: {} };
  for (const f of ['rally-damage.js', 'rally-effects.js']) Object.assign(Ebox.window, modules(f));
  const particles = Ebox.window.createTimberlineEffects(n => (((Math.sin(n) * 1000) % 1) + 1) % 1);
  const slipCar = { speed: 100, throttle: 1, brake: 0.65, slip: 0.26, recoveryStamp: 0, distance: 0, surface: 'snow' };
  function renderEffects(time) {
    const world = (x, y, z) => [x, y, z + slipCar.distance / 9];
    return particles.update(
      {
        player: slipCar,
        dt: 0.05,
        time,
        state: 'racing',
        motion: true,
        eye: [0, 2, 0],
        position: world(0, 0, 0),
        right: [1, 0, 0],
        forward: [0, 0, 1],
        ground: () => 0,
        unitsPerMeter: 9
      },
      world
    );
  }
  renderEffects(100);
  slipCar.distance = 12;
  const marks = renderEffects(200);
  assert.ok(marks.tracks.length > 0 && marks.plume.length > 0);
  assert.ok(Math.abs(marks.tracks[0] + 0.98) < 0.06);
  assert.ok(marks.tracks.some((v, i) => i % 6 === 2 && v > 0));
  const oldCoordinates = Array.from(marks.tracks).filter((_, i) => i % 6 < 3);
  slipCar.recoveryStamp = 1;
  slipCar.distance = 1000;
  const afterReset = renderEffects(400).tracks;
  assert.equal(afterReset.length, marks.tracks.length, 'reset cannot add a connecting streak');
  assert.deepEqual(
    Array.from(afterReset).filter((_, i) => i % 6 < 3),
    oldCoordinates
  );
  slipCar.distance = 12;
  slipCar.speed = 0;
  assert.equal(renderEffects(15000).tracks.length, 0, 'snow eventually covers old marks');
  // Checked: physics, drifting, surfaces, damage, snow spray; tire ribbons follow wheel coordinates, do not bridge resets, and expire.

  const meshContext = { window: {} };
  Object.assign(meshContext.window, modules('rally-cars.js'));
  for (const faces of meshContext.window.createRallyFleet(true)) {
    assert.ok(faces.filter(f => !f.wheelPart).every(f => f.wheelPivot === null));
    const wheels = new Set(faces.filter(f => f.wheelPart).map(f => f.wheelPivot));
    assert.equal(wheels.size, 4);
    for (const pivot of wheels) {
      assert.ok(faces.filter(f => f.wheelPivot === pivot).every(f => f.wheelPart && f.points.every(p => Math.abs(p[2] - pivot.z) < 0.37)));
    }
  }
  function steer(sensitivity) {
    const car = { ...P.makeMotion(), speed: 60 };
    for (let i = 0; i < 20; i++) P.step(car, { right: true }, 'snow', P.STEP, sensitivity);
    return car.yawRate;
  }
  assert(steer(0.5) < steer(1) && steer(1) < steer(1.5));
  assert(P.rpm({ speed: 32, gear: 1 }) > P.rpm({ speed: 32, gear: 2 }));

  Object.assign(physicsContext.window, modules('rally-garage.js'));
  Object.assign(physicsContext.window, modules('rally-cars.js'));
  const garage = physicsContext.window.rallyGarage;
  const defaultBuild = garage.defaults(0);
  const modelSignature = (index, build) => JSON.stringify(physicsContext.window.createRallyFleet(true, { index, build })[0]);
  assert.equal(new Set(garage.cars.map((_, i) => modelSignature(i, garage.defaults(i)))).size, 4);
  for (const [key, options] of Object.entries(garage.fields)) {
    assert.equal(new Set(options.map((_, i) => modelSignature(0, { ...defaultBuild, [key]: i }))).size, options.length, key);
  }
  for (const key of ['paint', 'accent', 'number']) {
    assert.notEqual(modelSignature(0, defaultBuild), modelSignature(0, { ...defaultBuild, [key]: key === 'number' ? '45' : '#889933' }));
  }
  const measureTire = (index, surface) => {
    const car = { ...P.makeMotion(), spec: garage.cars[0], tire: garage.tires[index], speed: 105 };
    for (let i = 0; i < 48; i++) P.step(car, { brake: true, right: true }, surface, P.STEP);
    return car;
  };
  assert(measureTire(1, 'ice').speed < measureTire(0, 'ice').speed);
  assert(measureTire(2, 'offroad').grip > measureTire(0, 'offroad').grip);
  assert(measureTire(2, 'ice').grip < measureTire(0, 'ice').grip);
  assert.equal(garage.validate({ version: 1, selected: 999, builds: [{ paint: '<bad>', number: 'abcd', roof: 77 }] }).builds[0].roof, 0);
  // Checked: unique vehicles and cosmetic meshes, tire trade-offs, and garage save validation

  Object.assign(physicsContext.window, modules('rally-tracks.js'));
  const tracks = physicsContext.window.rallyTracks;
  assert.equal(new Set(tracks.courses.map(c => c.mapPath)).size, 5);
  for (const course of tracks.courses) {
    assert.deepEqual(course.center(0), course.center(course.length));
    assert(course.meters > 900 && course.turns.length >= 5);
    assert.equal(course.surface(0, 4), 'offroad');
  }
  assert(tracks.courses[3].turns.some(turn => turn.severity === 'HAIRPIN'));
  for (const spec of garage.cars) {
    const brakingDistance = (surface, grip) => {
      const car = { ...P.makeMotion(), speed: 100, spec, tire: garage.tires[0] };
      let distance = 0;
      for (let i = 0; i < 1200 && car.speed > 0; i++) {
        const result = P.step(car, { brake: true }, surface, P.STEP, 1, { ratio: 1, grip });
        distance += result.travel;
      }
      return distance;
    };
    const dry = brakingDistance('snow', 1);
    assert(dry > 30 && dry < 70);
    assert(brakingDistance('ice', 1) > dry);
    assert(brakingDistance('snow', tracks.weather[3].grip) > dry);
    assert(Math.abs(brakingDistance('gravel', 1) - brakingDistance('loose', 1)) > 0.1);
    assert(P.rawGrip('gravel', garage.tires[0], spec) > P.rawGrip('loose', garage.tires[0], spec));
    assert(brakingDistance('asphalt', 1) < brakingDistance('ice', 1));
  }
  const early = tracks.conditions(5, 0),
    later = tracks.conditions(5, 11000);
  assert(later.snow > early.snow && later.grip < early.grip);
  assert(Math.abs(tracks.conditions(5, 21999).fog - tracks.conditions(5, 22001).fog) < 0.00001);
  // Checked: unique closed courses, surface differences for all cars, weather-dependent braking and continuous weather transitions

  Object.assign(physicsContext.window, modules('rally-competition.js'));
  const competition = physicsContext.window.rallyCompetition;
  const launch = (assist, gear) => {
    const car = { ...P.makeMotion(), manualGear: gear };
    for (let i = 0; i < 360; i++) P.step(car, { gas: true }, 'snow', P.STEP, 1, { assists: assist, targetSpeed: 18 });
    return car;
  };
  assert(launch({ manual: true }, 1).speed < launch({}, 1).speed);
  assert.equal(launch({ manual: true }, 3).gear, 3);
  assert(launch({ autoBrake: true }, 1).speed < 30);
  const onIce = (assists, bool) => {
    const car = { ...P.makeMotion(), speed: 72, slip: 0.4, grip: 0.35 };
    for (let i = 0; i < 40; i++) P.step(car, bool ? '' : { right: true, brake: true }, 'ice', P.STEP, 1, { assists });
    return car;
  };
  assert(onIce({ abs: true }).yawRate > onIce({}).yawRate);
  assert(Math.abs(onIce({ stability: true }, true).slip) < Math.abs(onIce({}, true).slip));
  const slippery = traction => {
    const car = { ...P.makeMotion(), speed: 48, slip: 0.62, grip: 0.32 };
    for (let i = 0; i < 24; i++) P.step(car, { gas: true, right: true }, 'ice', P.STEP, 1, { assists: { traction } });
    return car.speed;
  };
  assert(slippery(true) < slippery(false));
  const course = tracks.courses[3],
    pilot = { spec: garage.cars[0], tire: garage.tires[0] };
  const novice = competition.planning(course, pilot, 1, competition.levels[0]);
  const legend = competition.planning(course, pilot, 1, competition.levels[4]);
  assert(legend.every((speed, index) => speed <= pilot.spec.cap && speed >= novice[index]));
  assert.notEqual(competition.levels[0].react, competition.levels[4].react);
  assert(competition.line(course, course.turns[2].d) !== 0);
  assert.equal(
    competition.sampleAt(
      [
        [0, 0, 0, 0],
        [1000, 100, 1, 0]
      ],
      500
    )[1],
    50
  );
  assert.equal(
    competition.sampleAt(
      [
        [0, 0, 0, 0],
        [1000, 100, 1, 0]
      ],
      25,
      1
    )[0],
    250
  );
  assert.equal(competition.preferences({ version: 1, laps: 9, grid: -8 }).laps, 3);
  assert.equal(competition.ghosts({ version: 1, laps: [{ time: 1200, samples: [] }] }).laps.length, 0);
  // Checked: real assists, gear control, AI pace and speed caps, ghost interpolation and save validation
  for (const density of [0, 1, 2]) {
    const counts = [1, 2, 3].map(
      mode =>
        particles.update(
          {
            player: slipCar,
            time: 610,
            dt: 0,
            state: 'menu',
            motion: true,
            eye: [0, 2, 0],
            position: [0, 0, 0],
            right: [1, 0, 0],
            forward: [0, 0, 1],
            ground: () => 0,
            unitsPerMeter: 9,
            density,
            conditions: tracks.weather[mode]
          },
          (x, y, z) => [x, y, z]
        ).flakes.length
    );
    assert(counts[0] < counts[1] && counts[1] < counts[2]);
  }
  // Checked: distinct snowfall density on each graphics preset

  const parked = { ...P.makeMotion(), handbrake: 1 };
  for (let i = 0; i < 240; i++) P.step(parked, { handbrake: true }, 'snow', P.STEP, 1, { grade: 0.16 });
  assert.equal(parked.speed, 0);
  for (let i = 0; i < 120; i++) P.step(parked, {}, 'snow', P.STEP, 1, { grade: 0.16 });
  assert(Math.abs(parked.speed) > 0.1);
  const neutral = { ...P.makeMotion(), manualGear: 0 };
  for (let i = 0; i < 120; i++) P.step(neutral, { gas: true }, 'snow', P.STEP, 1, { assists: { manual: true } });
  assert.equal(neutral.gear, 0);
  assert.equal(neutral.speed, 0);
  assert(P.rpm(neutral) > 3000);
  // Checked: stationary handbrake on slope, release, and manual neutral revving without drive
  const inGear = { ...P.makeMotion(), manualGear: 2 };
  P.step(inGear, {}, 'snow', P.STEP, 1, { assists: { manual: true } });
  assert.equal(inGear.gear, 2, 'manual selector retains the selected gear while stationary');
});
