import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Replay timing, angles, cuts, recovery data and telemetry units. Moved from tests/build14.cjs.
const modules = await gameModules('rally-damage', 'rally-garage', 'rally-replay');
function logic() {
  const context = { window: {} };
  for (const name of ['rally-damage', 'rally-garage', 'rally-replay']) {
    Object.assign(context.window, modules(name + '.js'));
  }
  const { rallyReplay: replay, rallyGarage: garage } = context.window;
  const car = {
    id: 0,
    distance: 18,
    x: 0,
    yaw: 170,
    speed: 100,
    gear: 3,
    health: 100,
    throttle: 0.75,
    wheels: Array.from({ length: 4 }, () => ({ compression: 0.12 }))
  };
  const weather = { snow: 0.1, wind: 2, fog: 0.004, grip: 0.99, cover: 0.4, name: 'Clear winter' };
  const road = { cover: 0.2, pixels: new Uint8Array(4096) };
  const start = replay.recorder({ track: 'whiteout', cars: [{ vehicle: { index: 0, build: garage.defaults(0) }, tire: 0 }] });
  const snap = (t, recovery = null) => start.sample({ t, day: 1, penalty: 0, checkpoint: 1, weather, road, cars: [car], recovery }, true);
  snap(0);
  start.integrate([car], 0.1, 100 / 36, 'snow');
  car.distance = 98;
  car.yaw = -170;
  car.health = 65;
  car.damage = { engine: 0.34 };
  car.gear = 2;
  car.wheels[0].compression = 0.18;
  const job = {
    target: car,
    phase: 'winch',
    clock: 4,
    truck: { x: 10, z: 20, yaw: 2 },
    wreck: { x: 20, z: 23, yaw: 2 },
    world: { overturned: false },
    plan: { end: 1 },
    size: { long: 2 },
    cable: true
  };
  start.mark(100, 'collision', 'Player hit tree');
  start.mark(100, 'recovery', 'Winching');
  snap(100, job);
  car.recoveryStamp = 1;
  car.distance = 30;
  car.speed = 0;
  snap(200);
  const record = start.end({ status: 'Abandoned' });
  assert(replay.valid(record));
  const read = replay.player(record);
  let frame = read.seek(50);
  assert.equal(frame.cars[0].distance, 58);
  assert.equal(Math.abs(frame.cars[0].yaw), 180);
  assert.equal(frame.cars[0].gear, 3);
  assert(Math.abs(frame.cars[0].wheels[0].compression - 0.15) < 0.00001);
  frame = read.seek(140);
  assert.equal(frame.cars[0].distance, 98, 'Do not interpolate resets across the track');
  assert.equal(frame.recovery.truck.x, 10);
  assert.equal(frame.recovery.cable, true);
  assert(Math.abs(frame.cars[0].damage.engine - 0.34) < 0.00001);
  assert.equal(read.seek(200).recovery, null);
  assert.equal(read.step(80, 1), 100);
  assert.equal(read.step(100, -1), 0);
  assert.equal(record.meta.metrics.average, 100);
  assert.equal(record.meta.metrics.meters, 100 / 36);
  assert.equal(record.events.length, 2);
  // Checked: timestamp interpolation, circular angles, cut-safe reset, exact recovery data and telemetry units
}

test('Replay timing, angles, cuts, recovery data and telemetry units', logic);
