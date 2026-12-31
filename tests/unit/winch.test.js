import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// The winch stops for anything in the cable path, the route replans around blockers, and the truck drives smoothly. Moved from tests/winch.cjs.
const modules = await gameModules('rally-winch');

test('The winch stops for anything in the cable path, the route replans around blockers, and the truck drives smoothly', () => {
  const context = { window: {} };
  Object.assign(context.window, modules('rally-winch.js'));
  const winch = context.window.rallyWinch;
  const wreck = { x: 0, z: 0, yaw: 0 },
    size = { wide: 0.92, long: 2 };
  const circle = (x, z, radius) => ({ x, z, radius });
  const world = {
    inside: p => Math.abs(p.x) < 10 && Math.abs(p.z) < 49,
    starts: () => [27, -27, 34, -34].flatMap(z => [0, -2, 2].map(x => ({ x, z, yaw: z > 0 ? 0 : Math.PI }))),
    height: () => 0,
    friction: () => 0.58,
    mass: 1250,
    safeStop: () => true
  };
  function recover(name, objects, expected, terrain = world) {
    const job = winch.create(wreck, size, terrain, objects);
    if (expected === null) {
      assert.equal(job.phase, 'blocked');
      assert.equal(job.truck, null);
      assert.equal(job.wreck.z, wreck.z);
      console.log('PASS', name, 'reports blocked access without moving the car');
      return;
    }
    assert.equal(job.plan.end, expected, name + ' towing point');
    const phases = new Set();
    let peak = 0;
    for (let i = 0; i < 9000 && !['blocked', 'complete'].includes(job.phase); i++) {
      phases.add(job.phase);
      const previous = job.wreck;
      winch.step(job, 1 / 120, objects);
      for (const actor of [job.worker, job.worker2, job.driverActor]) {
        if (actor) assert(winch.clear(actor, winch.workerSize, terrain, objects), name + ' crew clearance');
      }
      if (job.truck)
        assert(winch.clear(job.truck, winch.truckSize, terrain, [...objects, { ...job.wreck, ...size }]), name + ' truck clearance');
      if (job.worker)
        assert(
          winch.clear({ ...job.worker, yaw: 0 }, winch.workerSize, terrain, [
            ...objects,
            { ...job.wreck, ...size },
            { ...job.truck, ...winch.truckSize }
          ]),
          name + ' crew clearance'
        );
      if (job.phase === 'winch') assert.equal(job.worker, null);
      assert(Math.hypot(job.wreck.x - previous.x, job.wreck.z - previous.z) < 0.014, name + ' maximum per-step car motion');
      peak = Math.max(peak, job.tension);
    }
    assert.equal(job.phase, 'complete', name);
    for (const phase of ['walk', 'attach', 'return', 'winch', 'secure', 'depart']) assert(phases.has(phase));
    assert(peak > 0 && peak <= 13500);
    assert(job.travel > 1.6);
    console.log('PASS', name, `tow travel ${job.travel.toFixed(2)} m`);
    return job;
  }
  recover('head-on tree', [circle(0, 2.4, 0.35)], -1);
  recover('large rock', [circle(0.8, 3.4, 1.3)], -1);
  recover('obstruction at driver-side door', [circle(-1.55, 0.15, 0.32)], -1);
  recover('reversed into wall', [{ x: 0, z: -3.2, wide: 8, long: 1, yaw: 0 }], 1);
  recover('boxed in', [circle(0, 2.55, 0.48), circle(0, -2.55, 0.48), circle(1.25, 0, 0.29), circle(-1.25, 0, 0.29)], null);
  recover('narrow road', [], -1, { ...world, inside: p => Math.abs(p.x) < 2.5 && Math.abs(p.z) < 49 });
  recover('uneven slope', [], -1, { ...world, height: p => p.z * 0.18 + p.x * 0.035, friction: () => 0.75, mass: 1520 });
  const diverted = recover('blocked initial path', [circle(0, -17, 1.38)], -1);
  assert(
    diverted.plan.route.some(p => Math.abs(p.x) > 1.6),
    'route moves around the blocker'
  );
  const angled = recover('both direct cable paths blocked', [circle(0, 4.8, 0.62), circle(0, -4.8, 0.62)], -1);
  assert(Math.abs(angled.plan.park.x) > 2, 'selects an alternate recovery angle');

  const cableJob = winch.create(wreck, size, world, []);
  for (let i = 0; i < 6000 && !cableJob.cable; i++) winch.step(cableJob, 1 / 120, []);
  assert(cableJob.cable);
  const hook = winch.offset(cableJob.wreck, 0, cableJob.plan.end * size.long);
  const anchor = cableJob.plan.pull.anchor;
  const trafficAtCable = circle((anchor.x + hook.x) / 2, (anchor.z + hook.z) / 2, 0.5);
  const stationaryWreck = cableJob.wreck;
  winch.step(cableJob, 1 / 120, [trafficAtCable]);
  assert.equal(cableJob.phase, 'blocked');
  assert(!cableJob.cable && cableJob.wreck === stationaryWreck);
  // Checked: a vehicle entering the cable path stops the tow before the wreck moves

  const interrupted = winch.create(wreck, size, world, []);
  for (let i = 0; i < 80; i++) winch.step(interrupted, 1 / 120, []);
  assert.equal(interrupted.phase, 'approach');
  const middle = interrupted.plan.route[Math.floor(interrupted.plan.route.length / 2)];
  const traffic = [circle(middle.x, middle.z, 1.15)];
  assert(winch.clear(interrupted.truck, winch.truckSize, world, traffic));
  for (let i = 0; i < 9000 && !['blocked', 'complete'].includes(interrupted.phase); i++) {
    winch.step(interrupted, 1 / 120, traffic);
    assert(winch.clear(interrupted.truck, winch.truckSize, world, traffic), 'truck stops before entering an occupied route');
  }
  assert(interrupted.replans > 0, 'tries another approach when a vehicle blocks the original route');
  assert.equal(interrupted.phase, 'complete');
  // Checked: a blocker entering the approach triggers a collision-free replan

  const rolled = recover('overturned with enough clearance', [], -1, { ...world, overturned: true });
  assert.equal(rolled.righting, 1);

  // The truck drives like a loaded truck: no sudden speed changes, no spinning on the spot, no needless corners.
  for (const [name, start] of [
    ['straight', wreck],
    ['across the road', { x: 2, z: 0, yaw: 1.2 }],
    ['backwards', { x: -3, z: 0, yaw: 2.4 }]
  ]) {
    const terrain = { ...world, inside: p => Math.abs(p.x) < 6 && Math.abs(p.z) < 49 };
    const job = winch.create(start, size, terrain, []);
    let reversed = false,
      seconds = 0;
    for (let i = 0; i < 9000 && !['blocked', 'complete'].includes(job.phase); i++) {
      const before = job.truck,
        speed = job.speed,
        phase = job.phase;
      winch.step(job, 1 / 120, []);
      if (!['approach', 'depart'].includes(phase) || job.phase !== phase) continue;
      seconds += 1 / 120;
      reversed ||= job.reversing;
      const moved = Math.hypot(job.truck.x - before.x, job.truck.z - before.z),
        turn = job.truck.yaw - before.yaw;
      assert(job.speed <= 6.6 && Math.abs(job.speed - speed) <= 4 / 120 + 1e-9, name + ' gentle speed');
      assert(moved <= 6.7 / 120, name + ' no jumps');
      if (moved > 0.004) assert(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / moved < 0.3, name + ' turning circle');
    }
    assert.equal(job.phase, 'complete', name);
    assert(reversed, name + ' reverses to the car');
    assert(!job.reversing || job.phase === 'complete');
    assert(seconds < 16, name + ' takes ' + seconds.toFixed(1) + ' s of driving');
  }
  // Checked: the truck drives a smooth, gentle path
});
