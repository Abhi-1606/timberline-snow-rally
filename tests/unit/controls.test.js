import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Analog control, remapping, save migration, corruption recovery, reward protection and service quotes. Moved from tests/build10.cjs.
const modules = await gameModules(
  'rally-tracks',
  'rally-damage',
  'rally-garage',
  'rally-physics',
  'rally-career',
  'rally-input',
  'rally-academy',
  'rally-storage'
);
function logic() {
  const context = { window: {} };
  for (const name of [
    'rally-tracks',
    'rally-damage',
    'rally-garage',
    'rally-physics',
    'rally-career',
    'rally-input',
    'rally-academy',
    'rally-storage'
  ])
    Object.assign(context.window, modules(name + '.js'));
  const {
    rallyInput: input,
    rallyStorage: storage,
    rallyCareer: career,
    rallyAcademy: academy,
    rallyTracks: tracks,
    timberlinePhysics: physics
  } = context.window;
  const controller = input.create(),
    bindings = input.validate(null);
  const buttons = Array.from({ length: 16 }, () => ({ value: 0 }));
  const pad = { index: 0, mapping: 'standard', connected: true, axes: [0], buttons };
  const poll = () => controller.poll([pad], { bindings, dead: 0.15, sensitivity: 1 });
  buttons[7].value = 0.4;
  assert.equal(poll().gas, undefined, 'joining while holding gas stays neutral');
  buttons[7].value = 0;
  poll();
  pad.axes[0] = 0.08;
  assert.equal(poll().steer, 0);
  pad.axes[0] = 0.55;
  buttons[7].value = 0.42;
  buttons[3].value = 1;
  const pressed = poll();
  assert(pressed.steer > 0.4 && pressed.steer < 0.55);
  assert.equal(pressed.gas, 0.42);
  assert(pressed.actions.includes('camera'));
  assert(!poll().actions.includes('camera'));
  assert(controller.poll([], { bindings, dead: 0.15, sensitivity: 1 }).disconnected);
  assert.equal(input.remap(bindings, 'camera', bindings.recover).recover, bindings.camera);
  const drive = value => {
    const car = physics.makeMotion();
    for (let i = 0; i < 240; i++) physics.step(car, { gas: value }, 'snow', physics.STEP);
    return car.speed;
  };
  assert(drive(0.55) > 0 && drive(0.55) < drive(1));
  const uphill = { ...physics.makeMotion(), speed: -0.12 };
  for (let i = 0; i < 120; i++) physics.step(uphill, { gas: 0.65 }, 'snow', physics.STEP, 1, { grade: 0.11 });
  assert(uphill.speed > 5, 'accelerator can launch from slight rollback');
  const built = career.validate(null);
  const legacy = { ...built, version: 1, tc: 2850, xp: 451 };
  const map = new Map([['timberline.career', JSON.stringify(legacy)]]);
  const browserStorage = {
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key)
  };
  const saved = storage.create(browserStorage);
  const migrated = career.validate(saved.read('career', null));
  assert.equal(migrated.version, 2);
  assert.equal(migrated.tc, 2850);
  assert.equal(migrated.xp, 451);
  saved.save('career', migrated);
  map.set('timberline.career', '{');
  const recovered = storage.create(browserStorage);
  assert.equal(recovered.read('career', null).tc, 2850);
  assert(recovered.status().includes('recovered'));
  map.set('timberline.career', JSON.stringify({ ...legacy, version: 80 }));
  const ahead = storage.create(browserStorage);
  assert.equal(ahead.read('career', null), null);
  assert(!ahead.save('career', built));
  const backup = saved.backup();
  backup.data.career = legacy;
  ahead.restore(backup, { career: career.validate });
  assert.equal(JSON.parse(map.get('timberline.career')).version, 2);
  assert.equal(JSON.parse(map.get('timberline.career.beforeImport')).version, 80);
  const before = map.get('timberline.career');
  assert.throws(() => saved.restore({ ...backup, data: { ...backup.data, career: { version: 80 } } }));
  assert.equal(map.get('timberline.career'), before);
  const settle = (i, place, best) => {
    const result = {
      attempt: ++migrated.attempt,
      finished: true,
      valid: true,
      eligibleBest: true,
      round: 0,
      best,
      place,
      health: 100,
      recoveries: 0,
      drift: 0
    };
    const reward = career.settle(migrated, i, result);
    assert.equal(career.settle(migrated, i, result), null);
    return reward;
  };
  const rookie = settle(0, 1, 53000);
  assert(rookie.met && rookie.breakdown.some(row => row.label === 'Pinecrest Instruments'));
  assert.equal(
    rookie.breakdown.reduce((sum, row) => sum + row.tc, 0),
    rookie.tc
  );
  assert.equal(settle(1, 4, 55000).met, false);
  migrated.service.cars[0].condition.engine = 0.6;
  const quote = career.repairQuote(migrated, 'engine');
  assert(quote.discount > 0 && quote.base - quote.discount === quote.cost);
  const cash = migrated.tc;
  assert(career.repair(migrated, 'engine'));
  assert.equal(migrated.tc, cash - quote.cost);
  const setups = academy.lessons.map((lesson, i) => {
    const track = tracks.courses[lesson.track];
    const run = academy.configure(i, track, track.length / 8);
    assert(Number.isFinite(run.start));
    const car = { x: 0, yaw: 0, slip: 0, steer: 0, handbrake: 0, speed: 0, distance: run.start, surface: track.surface(run.start, 0) };
    const observe = (values, control = {}, gate = run.firstGate, previous = car.distance) => {
      Object.assign(car, values);
      return academy.observe(run, car, control, gate, track, 0.3, previous).complete;
    };
    assert(!observe({}), 'opening the lesson alone does not complete it');
    return { track, run, observe };
  });
  const [first, braking, snow, ice, drift, manual, recovery, gates] = setups;
  assert(first.observe({ distance: 68 * first.track.ratio, speed: 31 }));
  for (const exercise of [braking, ice]) {
    assert(!exercise.observe({ speed: 52 }));
    assert(!exercise.observe({ speed: 10, brake: 0.6 }));
    assert(exercise.observe({ speed: 0 }));
  }
  assert(snow.observe({ distance: snow.run.exit, speed: 42 }));
  assert(!drift.observe({ speed: 48, handbrake: 0.7, slip: 0.22 }));
  assert(!drift.observe({ speed: 42, handbrake: 0.15, steer: 0.4, slip: 0.17 }));
  assert(drift.observe({ speed: 36, slip: 0.02 }));
  assert(!manual.observe({ gear: 2, speed: 24 }));
  assert(!manual.observe({ gear: 3, speed: 43 }));
  assert(manual.observe({ gear: 2, speed: 28, brake: 0.6 }));
  assert(recovery.observe({ recoveryStamp: 1, speed: 18 }));
  assert(gates.observe({}, {}, gates.run.firstGate + 3));
  // Checked: analog control, neutral rearming, remapping, save migration, corruption recovery, duplicate reward protection and service quotes
}

test('Analog control, remapping, save migration, corruption recovery, reward protection and service quotes', logic);
